-- =====================================================================================================================
-- SQL aplicado direto no banco de produção (Lovable Cloud, projeto "gateway lovable teste") em 2026-12-20.
-- Origem: review/sql-pendente-servidor.md (10 itens + 11 opcional) e review/sql-pendente-admin.md, conferidos contra o
-- banco real antes de rodar (tabelas, colunas, CHECKs, corpo atual de cada função com pg_get_functiondef).
-- Cada bloco foi rodado como está, numa transação (BEGIN ... COMMIT), e conferido depois com SELECT; as funções
-- trocadas mantiveram assinatura, SECURITY DEFINER, search_path, grants e mensagens.
--
-- NÃO é migration e não deve ser copiado para supabase/migrations nem drizzle/migrations: o Lovable reaplicaria e a
-- migration dele falharia. Serve de registro e para reaplicar num banco restaurado (todo bloco pode rodar de novo).
--
-- Não aplicado (motivo):
--  * Item 10 (agendar abandoned-cart): pelo usuário do banco usado aqui cron.job aparece vazio (a tabela só mostra as
--    tarefas do próprio dono), então não há formato de autenticação para copiar. Não agendado.
--  * Item 11 (teto real da impersonação no servidor): opcional e depende de tabela nova, de a aba receptora gravar a
--    sessão e de tarefa agendada. Não aplicado.
--  * Admin, "mesma leva" das comissões (criar pagamento, exceções por seller) e o registro da exportação CSV: o
--    arquivo só descreve a ideia, sem SQL. Não aplicado.
--  * Retirar as políticas de escrita direta do admin (custom_user_fees, financial_role_permissions, profiles,
--    staff_commission_payouts): outras telas ainda usam. Não aplicado.
-- =====================================================================================================================

-- Item 1 (servidor): assert_recent_auth só aceita entrada por SENHA no amr do JWT.
-- Link mágico/código (sessão de impersonação do admin) e recuperação de senha não contam mais como "senha recente".
-- Mesma regra de supabase/functions/_shared/recent-auth.ts: até 600 s atrás e no máximo 60 s "no futuro".
-- Assinatura, SECURITY DEFINER, search_path, grants e mensagem mantidos.
BEGIN;
CREATE OR REPLACE FUNCTION app_private.assert_recent_auth()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _ts bigint;
BEGIN
  SELECT max((e->>'timestamp')::bigint) INTO _ts
    FROM jsonb_array_elements(COALESCE(auth.jwt()->'amr','[]'::jsonb)) e
   WHERE e->>'method' = 'password';
  IF _ts IS NULL OR _ts < extract(epoch FROM now())::bigint - 600 OR _ts > extract(epoch FROM now())::bigint + 60 THEN
    RAISE EXCEPTION 'reautenticação necessária: confirme sua senha';
  END IF;
END $function$;
COMMIT;


-- Item 2 (servidor): idempotência do saque garantida na tabela.
-- Coluna idempotency_key (mesmo formato aceito pela função: 8 a 128 caracteres A-Z a-z 0-9 _ -),
-- índice único por seller + chave, e saque só em centavos inteiros. A tabela estava vazia (0 saques),
-- então a regra dos centavos já entra validada (sem NOT VALID).
-- A função sensitive-financial-action passou a gravar a chave no insert e, se o banco recusar por chave repetida
-- (erro 23505), devolve o saque que já existe.
BEGIN;
ALTER TABLE public.withdrawals ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE public.withdrawals DROP CONSTRAINT IF EXISTS withdrawals_idempotency_key_format;
ALTER TABLE public.withdrawals ADD CONSTRAINT withdrawals_idempotency_key_format
  CHECK (idempotency_key IS NULL OR idempotency_key ~ '^[A-Za-z0-9_-]{8,128}$');
CREATE UNIQUE INDEX IF NOT EXISTS withdrawals_user_idempotency_uidx
  ON public.withdrawals (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE public.withdrawals DROP CONSTRAINT IF EXISTS withdrawals_amount_cents;
ALTER TABLE public.withdrawals ADD CONSTRAINT withdrawals_amount_cents CHECK (amount = round(amount, 2));
COMMIT;


-- Item 3 (servidor): um alerta por MED. Fecha a corrida entre dois reenvios simultâneos do adquirente.
-- admin_alerts não tem CHECK em kind/severity, então 'med_notice' e 'critical' já passam.
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS admin_alerts_med_idempotency_uidx
  ON public.admin_alerts ((metadata->>'idempotency_key'))
  WHERE kind = 'med_notice' AND metadata ? 'idempotency_key';
-- (Rodado no mesmo bloco do item 3.)
-- Item 4 (servidor): apps "Em breve" barrados também no banco. Só zapi, utmify, notazz e spedy
-- (mesma lista LIVE_APPS do apps-dispatcher). Não havia nenhuma integração gravada (0 linhas).
CREATE OR REPLACE FUNCTION public.guard_app_integration_live()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.app_name IS NULL OR NEW.app_name NOT IN ('zapi', 'utmify', 'notazz', 'spedy') THEN
    RAISE EXCEPTION 'App ainda não disponível';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.guard_app_integration_live() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_app_integration_live() TO service_role;
DROP TRIGGER IF EXISTS guard_app_integration_live ON public.app_integrations;
CREATE TRIGGER guard_app_integration_live BEFORE INSERT OR UPDATE OF app_name ON public.app_integrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_app_integration_live();
COMMIT;


-- Item 5 (servidor) + marca: o payload dos webhooks e os textos públicos deixam de sair como "hotzfy".
--  * enqueue_webhook_on_tx_change: data.processor 'hotzfy' -> 'coinpag' (só essa linha mudou).
--  * app_private.enqueue_test_webhook (botão "testar webhook"): data.processor 'hotzfy' -> 'coinpag'.
--  * mask_acquirer_on_public_events: o nome do adquirente nos eventos públicos virava 'HOTZFY'; agora vira 'CoinPag'.
-- enqueue_webhook_on_withdrawal_change não tinha processor: não mudou.
-- Procurado também em tabelas (todas as colunas de texto/json de public e app_private), padrões de coluna,
-- CHECKs, views, políticas e tarefas agendadas: nenhum 'hotzfy', 'venxpay', 'vemprapay' ou 'admin-matheus'.
BEGIN;
CREATE OR REPLACE FUNCTION public.enqueue_webhook_on_tx_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _event text;
  _wc record;
  _payload jsonb;
  _safe_meta jsonb;
  _paid constant text[] := ARRAY['approved', 'paid', 'completed'];
  _cb constant text[] := ARRAY['chargeback', 'chargedback', 'charged_back'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      _event := 'payment.created';
    ELSE
      RETURN NEW;
    END IF;
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    _event := CASE
      WHEN NEW.status = ANY(_paid) AND NOT (COALESCE(OLD.status, '') = ANY(_paid)) THEN 'payment.approved'
      WHEN NEW.status = 'refunded'   THEN 'payment.refunded'
      WHEN NEW.status = ANY(_cb) AND NOT (COALESCE(OLD.status, '') = ANY(_cb)) THEN 'chargeback.received'
      WHEN NEW.status = 'failed'     THEN 'payment.failed'
      WHEN NEW.status = 'expired'    THEN 'payment.expired'
      ELSE NULL
    END;
  ELSE
    RETURN NEW;
  END IF;

  IF _event IS NULL THEN RETURN NEW; END IF;

  _safe_meta := COALESCE(NEW.metadata, '{}'::jsonb)
    - 'acquirer' - 'acquirer_slug' - 'acquirer_id' - 'last_veopag_status' - 'last_veopag_event_at' - 'last_podpay_status'
    - 'last_podpay_event_at' - 'superseded_by_acquirer' - 'superseded_at' - 'veopag_transaction_id' - 'podpay_transaction_id'
    - 'gateway' - 'gateway_name' - 'provider';

  _payload := jsonb_build_object(
    'event', _event,
    'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'data', jsonb_build_object(
      'id', NEW.id,
      'external_id', NEW.external_id,
      'status', NEW.status,
      'amount_cents', (NEW.amount * 100)::int,
      'net_amount_cents', (NEW.net_amount * 100)::int,
      'payment_method', NEW.payment_method,
      'processor', 'coinpag',
      'customer', jsonb_build_object('name', NEW.customer_name, 'email', NEW.customer_email, 'document', NEW.customer_document),
      'metadata', _safe_meta,
      'created_at', NEW.created_at
    )
  );

  FOR _wc IN
    SELECT id, user_id, events FROM public.webhook_configs WHERE user_id = NEW.user_id AND is_active = true
  LOOP
    IF _wc.events IS NULL OR array_length(_wc.events, 1) IS NULL OR _event = ANY(_wc.events) THEN
      INSERT INTO public.webhook_deliveries (webhook_config_id, user_id, transaction_id, event, payload, status, next_retry_at)
      VALUES (_wc.id, _wc.user_id, NEW.id, _event, _payload, 'pending', now());
    END IF;
  END LOOP;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION app_private.enqueue_test_webhook(_config_id uuid, _event text DEFAULT 'payment.approved'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cfg record;
  _id uuid;
  _data jsonb;
  _status text;
  _recent integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;

  SELECT id, user_id, is_active INTO _cfg
    FROM public.webhook_configs
   WHERE id = _config_id AND user_id = auth.uid();
  IF _cfg IS NULL THEN
    RAISE EXCEPTION 'Endpoint não encontrado';
  END IF;
  IF NOT _cfg.is_active THEN
    RAISE EXCEPTION 'Endpoint pausado';
  END IF;

  IF _event IS NULL OR _event NOT IN (
    'payment.created', 'payment.approved', 'payment.failed', 'payment.expired', 'payment.refunded',
    'chargeback.received', 'payout.approved', 'payout.rejected'
  ) THEN
    RAISE EXCEPTION 'Evento inválido';
  END IF;

  SELECT count(*) INTO _recent
    FROM public.webhook_deliveries
   WHERE user_id = _cfg.user_id
     AND created_at > now() - interval '1 minute'
     AND payload->>'test' = 'true';
  IF _recent >= 10 THEN
    RAISE EXCEPTION 'Muitos testes seguidos. Aguarde um minuto.';
  END IF;
  PERFORM app_private.webhook_queue_room(_cfg.user_id);

  IF _event LIKE 'payout.%' THEN
    _data := jsonb_build_object(
      'id', gen_random_uuid(),
      'status', CASE _event WHEN 'payout.approved' THEN 'approved' ELSE 'rejected' END,
      'amount_cents', 15000,
      'net_amount_cents', 14500,
      'fee_cents', 500,
      'withdrawal_type', 'pix',
      'created_at', now()
    );
  ELSE
    _status := CASE _event
      WHEN 'payment.created' THEN 'pending'
      WHEN 'payment.approved' THEN 'completed'
      WHEN 'payment.failed' THEN 'failed'
      WHEN 'payment.expired' THEN 'expired'
      WHEN 'payment.refunded' THEN 'refunded'
      ELSE 'chargeback'
    END;
    _data := jsonb_build_object(
      'id', gen_random_uuid(),
      'external_id', 'teste_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
      'status', _status,
      'amount_cents', 4990,
      'net_amount_cents', 4690,
      'payment_method', 'pix',
      'processor', 'coinpag',
      'customer', jsonb_build_object('name', 'Cliente Teste', 'email', 'cliente.teste@exemplo.com', 'document', '00000000000'),
      'metadata', jsonb_build_object('test', true),
      'created_at', now()
    );
  END IF;

  INSERT INTO public.webhook_deliveries (webhook_config_id, user_id, event, payload, status, next_retry_at)
  VALUES (
    _cfg.id,
    _cfg.user_id,
    _event,
    jsonb_build_object(
      'event', _event,
      'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'test', true,
      'data', _data
    ),
    'pending',
    now()
  )
  RETURNING id INTO _id;

  RETURN _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mask_acquirer_on_public_events()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(NEW.visibility, 'public') = 'public' THEN
    NEW.acquirer_slug := NULL;
    IF NEW.description IS NOT NULL THEN
      NEW.description := regexp_replace(NEW.description, '(veopag|podpay(_app)?)', 'CoinPag', 'gi');
    END IF;
    IF NEW.metadata IS NOT NULL THEN
      NEW.metadata := NEW.metadata - 'acquirer' - 'from' - 'to' - 'gateway' - 'acquirer_slug';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Painel admin: o endereço mudou de /admin-matheus para /central.
-- app_private.error_area classifica a página de cada erro registrado; /admin-matheus virou /central
-- (gerentes e sócio continuam). Era a única função com 'admin-matheus'. admin_send_notification só exige que o link
-- comece com "/" e tenha caracteres seguros: não barra /central, não precisou mudar.
-- (Rodado no mesmo bloco das trocas de marca acima.)
CREATE OR REPLACE FUNCTION app_private.error_area(_route text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN _route IS NULL OR _route = '' THEN 'unknown'
    WHEN _route ~ '^/(pay|checkout|pl|obrigado)(/|$)' THEN 'checkout'
    WHEN _route ~ '^/(membros-area|membros|certificado)(/|$)' THEN 'member'
    WHEN _route ~ '^/(central|gerentes|socio)(/|$)' THEN 'staff'
    WHEN _route ~ '^/(auth|impersonate-receiver)(/|$)' THEN 'auth'
    WHEN _route ~ '^/(termos-de-uso|politica-de-privacidade|status|documentacao|docs)?/?$' THEN 'site'
    ELSE 'seller'
  END;
$function$;
COMMIT;


-- Item 6 (servidor): entrega de webhook presa em 'processing' (o worker caiu no meio) conta como tentativa.
-- Antes voltava para 'pending' sem somar nada: um endpoint que derruba o worker repetia para sempre.
-- Agora attempt + 1 e, na 5ª (MAX_ATTEMPTS do webhook-dispatcher), vira 'exhausted' com o motivo.
BEGIN;
CREATE OR REPLACE FUNCTION public.reap_stuck_webhook_deliveries()
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Entrega presa em 'processing' (o worker caiu no meio) conta como uma tentativa: volta para 'pending' com
  -- attempt + 1, ou vira 'exhausted' ao chegar no máximo de 5 (o mesmo MAX_ATTEMPTS do webhook-dispatcher).
  WITH reaped AS (
    UPDATE public.webhook_deliveries
       SET attempt = attempt + 1,
           status = CASE WHEN attempt + 1 >= 5 THEN 'exhausted' ELSE 'pending' END,
           next_retry_at = CASE WHEN attempt + 1 >= 5 THEN NULL ELSE now() END,
           error = CASE WHEN attempt + 1 >= 5 THEN COALESCE(error, 'A entrega foi interrompida antes de terminar.') ELSE error END
     WHERE status = 'processing'
       AND updated_at < now() - interval '5 minutes'
    RETURNING 1
  )
  SELECT COALESCE(COUNT(*), 0)::int FROM reaped;
$function$;
COMMIT;


-- Item 7 (servidor): compra paga não é entregue a conta cujo e-mail foi "confirmado" pelo atalho do cadastro
-- (secure-signup com verificação desligada marca raw_app_meta_data.email_confirm_source = 'signup_without_verification').
-- Decisão do dono: a confirmação feita pela equipe ('admin') continua liberando a entrega.
-- Mudou só o filtro da conta do comprador nas três funções.
BEGIN;
CREATE OR REPLACE FUNCTION app_private.process_checkout_delivery(_transaction_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _tx public.transactions%ROWTYPE;
  _buyer_id uuid;
  _granted integer;
  _delivery_id uuid;
  _email text;
  _alert_key text;
BEGIN
  SELECT * INTO _tx FROM public.transactions WHERE id = _transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'transaction not found'; END IF;
  IF _tx.status NOT IN ('approved','paid','completed') THEN
    RAISE EXCEPTION 'payment is not confirmed';
  END IF;
  IF _tx.product_id IS NULL OR _tx.user_id IS NULL THEN
    RAISE EXCEPTION 'transaction product or seller is missing';
  END IF;

  _email := lower(btrim(COALESCE(_tx.customer_email, '')));
  IF _email = '' OR length(_email) > 255 THEN
    RAISE EXCEPTION 'customer email is invalid';
  END IF;

  INSERT INTO public.checkout_delivery_attempts(
    transaction_id, product_id, seller_user_id, customer_email, status, attempt_count, last_attempt_at
  ) VALUES (
    _tx.id, _tx.product_id, _tx.user_id, _email, 'pending', 1, now()
  )
  ON CONFLICT (transaction_id, product_id) DO UPDATE SET
    attempt_count = public.checkout_delivery_attempts.attempt_count + 1,
    last_attempt_at = now(),
    updated_at = now()
  RETURNING id INTO _delivery_id;

  -- Só conta com e-mail confirmado recebe acesso: quem digitou o e-mail de outra pessoa não prova que é dela.
  -- A confirmação automática do cadastro (verificação desligada) não prova posse do e-mail e não libera entrega;
  -- a confirmação feita pela equipe ('admin') continua liberando.
  SELECT id INTO _buyer_id
  FROM auth.users
  WHERE lower(email) = _email
    AND email_confirmed_at IS NOT NULL
    AND COALESCE(raw_app_meta_data->>'email_confirm_source', '') <> 'signup_without_verification'
  ORDER BY created_at ASC
  LIMIT 1;

  IF _buyer_id IS NULL THEN
    UPDATE public.checkout_delivery_attempts
    SET status='pending', last_error='Aguardando conta do comprador com e-mail confirmado', updated_at=now()
    WHERE id=_delivery_id;

    _alert_key := 'delivery_pending:' || _tx.id::text;
    IF NOT EXISTS (
      SELECT 1 FROM public.admin_alerts
      WHERE kind='checkout_delivery_pending'
        AND metadata->>'dedupe_key'=_alert_key
    ) THEN
      INSERT INTO public.admin_alerts(kind,severity,message,metadata)
      VALUES ('checkout_delivery_pending','warning','Pagamento confirmado aguardando conta do comprador',
        jsonb_build_object('dedupe_key',_alert_key,'transaction_id',_tx.id,'product_id',_tx.product_id,'seller_user_id',_tx.user_id));
    END IF;
    RETURN jsonb_build_object('status','pending','delivery_id',_delivery_id);
  END IF;

  -- Todos os cursos do produto (inclusive rascunhos: quando forem publicados o aluno já tem acesso).
  INSERT INTO public.user_access(user_id,course_id,transaction_id,status,granted_at)
  SELECT _buyer_id, c.id, _tx.id, 'active', now()
  FROM public.courses c
  WHERE c.product_id = _tx.product_id
  ON CONFLICT (user_id,course_id) DO UPDATE SET
    transaction_id=EXCLUDED.transaction_id,status='active',granted_at=now(),revoked_at=NULL;
  GET DIAGNOSTICS _granted = ROW_COUNT;

  IF _granted = 0 THEN
    UPDATE public.checkout_delivery_attempts
    SET buyer_user_id=_buyer_id, status='failed', last_error='Produto sem curso vinculado', updated_at=now()
    WHERE id=_delivery_id;
    RETURN jsonb_build_object('status','failed','delivery_id',_delivery_id,'reason','course_not_linked');
  END IF;

  UPDATE public.checkout_delivery_attempts
  SET buyer_user_id=_buyer_id,status='delivered',last_error=NULL,delivered_at=now(),updated_at=now()
  WHERE id=_delivery_id;

  RETURN jsonb_build_object('status','delivered','delivery_id',_delivery_id,'buyer_user_id',_buyer_id,'courses',_granted);
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.claim_my_pending_deliveries()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _row record;
  _res jsonb;
  _delivered integer := 0;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT lower(btrim(u.email)) INTO _email
  FROM auth.users u
  WHERE u.id = _uid AND u.email_confirmed_at IS NOT NULL
    AND COALESCE(u.raw_app_meta_data->>'email_confirm_source', '') <> 'signup_without_verification';

  IF _email IS NULL OR _email = '' THEN RETURN 0; END IF;

  FOR _row IN
    SELECT transaction_id
    FROM public.checkout_delivery_attempts
    WHERE lower(customer_email) = _email
      AND status IN ('pending','failed')
    ORDER BY created_at
    LIMIT 50
  LOOP
    BEGIN
      _res := app_private.process_checkout_delivery(_row.transaction_id);
      IF _res->>'status' = 'delivered' THEN _delivered := _delivered + 1; END IF;
    EXCEPTION WHEN OTHERS THEN
      NULL; -- pagamento não confirmado/estornado: continua pendente
    END;
  END LOOP;

  RETURN _delivered;
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.deliver_pending_on_email_confirmed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _email text;
  _row record;
BEGIN
  BEGIN
    _email := lower(btrim(COALESCE(NEW.email, '')));
    -- Confirmação automática do cadastro não libera entrega (ver process_checkout_delivery).
    IF _email <> '' AND COALESCE(NEW.raw_app_meta_data->>'email_confirm_source', '') <> 'signup_without_verification' THEN
      FOR _row IN
        SELECT transaction_id
        FROM public.checkout_delivery_attempts
        WHERE lower(customer_email) = _email
          AND status IN ('pending','failed')
        ORDER BY created_at
        LIMIT 50
      LOOP
        BEGIN
          PERFORM app_private.process_checkout_delivery(_row.transaction_id);
        EXCEPTION WHEN OTHERS THEN
          NULL; -- pagamento estornado/inválido: segue pendente para a revisão do admin
        END;
      END LOOP;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'deliver_pending_on_email_confirmed: %', SQLERRM;
  END;
  RETURN NEW;
END;
$function$;
COMMIT;


-- Item 8 (servidor): login com reserva atômica da tentativa.
-- reserve_rate_limit conta e responde na mesma operação (INSERT ... ON CONFLICT trava a linha do balde) e devolve a
-- janela; release_rate_limit devolve a unidade daquela janela. Só a chave de serviço (as funções de borda) chama.
-- Usadas por supabase/functions/_shared/login-rate.ts em gated-login, admin-login e manager-login: reserva antes de
-- conferir a senha; devolve se a senha estiver certa ou se o pedido foi barrado antes de testar a senha.
-- (O esboço falava em "token"; a janela devolvida faz o mesmo papel.)
BEGIN;
CREATE OR REPLACE FUNCTION public.reserve_rate_limit(_bucket_key text, _window_seconds integer, _max_count integer)
 RETURNS TABLE(allowed boolean, current_count integer, reserved_window timestamp with time zone, reset_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _ws timestamptz;
  _n int;
BEGIN
  -- Reserva atômica de uma tentativa (o INSERT ... ON CONFLICT trava a linha do balde): rajada em paralelo não passa
  -- toda, como passava no peek_rate_limit -> senha -> bump_rate_limit. A unidade é devolvida com release_rate_limit
  -- (mesma janela) quando a tentativa não deve contar: senha certa, ou pedido barrado antes de testar a senha.
  IF _bucket_key IS NULL OR _bucket_key = '' THEN RAISE EXCEPTION 'bucket obrigatório'; END IF;
  IF _window_seconds IS NULL OR _window_seconds < 1 THEN
    _window_seconds := 60;
  END IF;
  _ws := to_timestamp(floor(extract(epoch FROM now()) / _window_seconds) * _window_seconds);

  INSERT INTO public.api_rate_limit_buckets(bucket_key, window_start, count)
  VALUES (_bucket_key, _ws, 1)
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET count = api_rate_limit_buckets.count + 1
  RETURNING count INTO _n;

  RETURN QUERY SELECT (_n <= _max_count), _n, _ws, (_ws + make_interval(secs => _window_seconds));
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_rate_limit(_bucket_key text, _window_start timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH r AS (
    UPDATE public.api_rate_limit_buckets
       SET count = count - 1
     WHERE bucket_key = _bucket_key AND window_start = _window_start AND count > 0
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM r);
$function$;

REVOKE ALL ON FUNCTION public.reserve_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_rate_limit(text, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_rate_limit(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_rate_limit(text, timestamp with time zone) TO service_role;
COMMIT;


-- Item 9 (servidor): baldes novos do login (gated-login).
-- (a) peek_rate_limit e bump_rate_limit já comparam com o _max_count passado na chamada: nada a mudar.
-- (b) Aba Abuso: a lista de logins travados passa a mostrar a trava do par e-mail + IP (5 erros) e a do e-mail com
--     o teto novo (30, antes 5); "liberar login travado" apaga também os pares desse e-mail.
BEGIN;
CREATE OR REPLACE FUNCTION app_private._login_lockouts()
 RETURNS TABLE(kind text, scope text, email text, ip_hash text, fails integer, resets_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Trava por e-mail: o balde do e-mail somando todos os IPs (30 erros) ou o par e-mail + IP (5 erros).
  SELECT 'email'::text, l.scope, l.email, NULL::text, max(l.fails)::int, max(l.resets_at)
    FROM (
      SELECT (regexp_match(b.bucket_key, '^gated_login_email:([^:]+):(.+)$'))[1] AS scope,
             (regexp_match(b.bucket_key, '^gated_login_email:([^:]+):(.+)$'))[2] AS email,
             b.count AS fails, b.window_start + interval '15 minutes' AS resets_at
        FROM public.api_rate_limit_buckets b
       WHERE b.bucket_key ~ '^gated_login_email:[^:]+:.+$'
         AND b.window_start + interval '15 minutes' > now() AND b.count >= 30
      UNION ALL
      SELECT (regexp_match(b.bucket_key, '^gated_login_pair:([^:]+):(.+):[0-9a-f]{32}$'))[1],
             (regexp_match(b.bucket_key, '^gated_login_pair:([^:]+):(.+):[0-9a-f]{32}$'))[2],
             b.count, b.window_start + interval '15 minutes'
        FROM public.api_rate_limit_buckets b
       WHERE b.bucket_key ~ '^gated_login_pair:[^:]+:.+:[0-9a-f]{32}$'
         AND b.window_start + interval '15 minutes' > now() AND b.count >= 5
    ) l
   GROUP BY l.scope, l.email
  UNION ALL
  SELECT 'ip'::text, NULL::text, NULL::text,
         left(encode(sha256(convert_to(substr(b.bucket_key, 16), 'UTF8')), 'hex'), 32), b.count, b.window_start + interval '15 minutes'
    FROM public.api_rate_limit_buckets b
   WHERE b.bucket_key LIKE 'gated\_login\_ip:%'
     AND b.window_start + interval '15 minutes' > now() AND b.count >= 20;
$function$;

CREATE OR REPLACE FUNCTION app_private.admin_release_login_lockout(_kind text, _scope text, _email text, _ip_hash text, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _admin uuid;
  v_reason text := left(btrim(regexp_replace(COALESCE(_reason, ''), '[<>]', '', 'g')), 300);
  v_email text := lower(btrim(COALESCE(_email, '')));
  v_hash text := lower(btrim(COALESCE(_ip_hash, '')));
  v_n int := 0;
BEGIN
  _admin := app_private.assert_admin();
  PERFORM app_private.assert_recent_auth();
  IF length(v_reason) < 3 THEN RAISE EXCEPTION 'Explique o motivo (mínimo 3 caracteres).'; END IF;
  IF _kind = 'email' THEN
    IF _scope NOT IN ('seller', 'member') OR v_email = '' THEN RAISE EXCEPTION 'Login inválido.'; END IF;
    -- Libera o balde do e-mail e também os pares e-mail + IP (gated_login_pair:<scope>:<email>:<hash do IP>).
    DELETE FROM public.api_rate_limit_buckets
     WHERE (bucket_key = 'gated_login_email:' || _scope || ':' || v_email
            OR (starts_with(bucket_key, 'gated_login_pair:' || _scope || ':' || v_email || ':')
                AND length(bucket_key) = length('gated_login_pair:' || _scope || ':' || v_email || ':') + 32))
       AND window_start + interval '15 minutes' > now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF _kind = 'ip' THEN
    IF v_hash !~ '^[0-9a-f]{32}$' THEN RAISE EXCEPTION 'Identificação do IP inválida.'; END IF;
    DELETE FROM public.api_rate_limit_buckets
     WHERE bucket_key LIKE 'gated\_login\_ip:%' AND window_start + interval '15 minutes' > now()
       AND left(encode(sha256(convert_to(substr(bucket_key, 16), 'UTF8')), 'hex'), 32) = v_hash;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSE
    RAISE EXCEPTION 'Tipo de trava inválido.';
  END IF;
  IF v_n = 0 THEN RAISE EXCEPTION 'Esse login já não está travado.'; END IF;
  PERFORM app_private.admin_audit(_admin, 'release_login_lockout', 'login_lockout', CASE WHEN _kind = 'email' THEN v_email ELSE v_hash END,
    jsonb_build_object('kind', _kind, 'scope', _scope, 'reason', v_reason));
  RETURN jsonb_build_object('released', v_n);
END;
$function$;
COMMIT;


-- Admin (ficha do seller e permissões): três escritas que iam direto na tabela agora têm função no servidor,
-- com senha recente conferida no banco (assert_recent_auth) e auditoria que não falha calada.
-- Adaptado ao banco real: audit_logs não tem old_data/new_data (usa details) -> grava por app_private.admin_audit;
-- role de financial_role_permissions é do tipo app_role; as faixas são as de validate_custom_fees / sellerSheetModel.
-- Mesmo padrão de admin_set_platform_fee: implementação SECURITY DEFINER em app_private + função de mesma
-- assinatura em public (SECURITY INVOKER). Os nomes de ação na auditoria são os mesmos que a tela já gravava.
-- As políticas de escrita direta do admin NÃO foram retiradas (outras telas ainda leem/escrevem por elas).
BEGIN;
CREATE OR REPLACE FUNCTION app_private.admin_set_seller_fees(_user_id uuid, _fees jsonb, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _admin uuid := app_private.assert_admin();
  v_reason text := left(btrim(regexp_replace(COALESCE(_reason, ''), '[<>]', '', 'g')), 300);
  _keys constant text[] := ARRAY['pix_percentage','pix_fixed','card_percentage','card_fixed','boleto_percentage','boleto_fixed','withdrawal_fee','max_ticket'];
  _k text;
  _v numeric;
  _new jsonb := '{}'::jsonb;
  _old jsonb;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF length(v_reason) < 5 THEN RAISE EXCEPTION 'Explique o motivo (mínimo 5 caracteres).'; END IF;
  IF _user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _user_id) THEN RAISE EXCEPTION 'Seller não encontrado.'; END IF;
  IF _fees IS NULL OR jsonb_typeof(_fees) <> 'object' THEN RAISE EXCEPTION 'Informe as taxas.'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_fees) k WHERE k <> ALL (_keys)) THEN RAISE EXCEPTION 'Campo de taxa desconhecido.'; END IF;

  FOREACH _k IN ARRAY _keys LOOP
    IF _fees ? _k AND jsonb_typeof(_fees -> _k) <> 'null' THEN
      IF jsonb_typeof(_fees -> _k) <> 'number' THEN RAISE EXCEPTION 'Valor inválido em %.', _k; END IF;
      _v := (_fees ->> _k)::numeric;
      IF _v <> round(_v, 2) THEN RAISE EXCEPTION 'Use no máximo 2 casas decimais em %.', _k; END IF;
      IF _k LIKE '%\_percentage' AND (_v < 0 OR _v > 50) THEN RAISE EXCEPTION 'Percentual fora da faixa (0 a 50%%).'; END IF;
      IF _k LIKE '%\_fixed' AND (_v < 0 OR _v > 100) THEN RAISE EXCEPTION 'Valor fixo fora da faixa (R$ 0 a R$ 100).'; END IF;
      IF _k = 'withdrawal_fee' AND (_v < 0 OR _v > 500) THEN RAISE EXCEPTION 'Taxa de saque fora da faixa (R$ 0 a R$ 500).'; END IF;
      IF _k = 'max_ticket' AND (_v <= 0 OR _v > 1000000) THEN RAISE EXCEPTION 'O limite por venda precisa ser maior que zero e até R$ 1.000.000.'; END IF;
      _new := _new || jsonb_build_object(_k, _v);
    ELSE
      _new := _new || jsonb_build_object(_k, NULL);
    END IF;
  END LOOP;

  SELECT jsonb_build_object('pix_percentage', c.pix_percentage, 'pix_fixed', c.pix_fixed, 'card_percentage', c.card_percentage,
           'card_fixed', c.card_fixed, 'boleto_percentage', c.boleto_percentage, 'boleto_fixed', c.boleto_fixed,
           'withdrawal_fee', c.withdrawal_fee, 'max_ticket', c.max_ticket)
    INTO _old FROM public.custom_user_fees c WHERE c.user_id = _user_id FOR UPDATE;

  INSERT INTO public.custom_user_fees AS c (user_id, admin_user_id, pix_percentage, pix_fixed, card_percentage, card_fixed,
                                            boleto_percentage, boleto_fixed, withdrawal_fee, max_ticket, updated_at)
  VALUES (_user_id, _admin, (_new->>'pix_percentage')::numeric, (_new->>'pix_fixed')::numeric, (_new->>'card_percentage')::numeric,
          (_new->>'card_fixed')::numeric, (_new->>'boleto_percentage')::numeric, (_new->>'boleto_fixed')::numeric,
          (_new->>'withdrawal_fee')::numeric, (_new->>'max_ticket')::numeric, now())
  ON CONFLICT (user_id) DO UPDATE SET
    admin_user_id = EXCLUDED.admin_user_id, pix_percentage = EXCLUDED.pix_percentage, pix_fixed = EXCLUDED.pix_fixed,
    card_percentage = EXCLUDED.card_percentage, card_fixed = EXCLUDED.card_fixed, boleto_percentage = EXCLUDED.boleto_percentage,
    boleto_fixed = EXCLUDED.boleto_fixed, withdrawal_fee = EXCLUDED.withdrawal_fee, max_ticket = EXCLUDED.max_ticket, updated_at = now();

  PERFORM app_private.admin_audit(_admin, 'update_custom_fees', 'custom_user_fees', _user_id::text,
    jsonb_build_object('before', _old, 'after', _new, 'reason', v_reason));
  RETURN _new;
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_seller_fees(_user_id uuid, _fees jsonb, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'app_private'
AS $function$ BEGIN PERFORM app_private.assert_recent_auth(); RETURN app_private.admin_set_seller_fees(_user_id, _fees, _reason); END $function$;

CREATE OR REPLACE FUNCTION app_private.admin_set_seller_payment_methods(_user_id uuid, _pix boolean, _card boolean, _boleto boolean, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _admin uuid := app_private.assert_admin();
  v_reason text := left(btrim(regexp_replace(COALESCE(_reason, ''), '[<>]', '', 'g')), 300);
  _old record;
  _new record;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF length(v_reason) < 5 THEN RAISE EXCEPTION 'Explique o motivo (mínimo 5 caracteres).'; END IF;
  IF _pix IS NULL AND _card IS NULL AND _boleto IS NULL THEN RAISE EXCEPTION 'Escolha a forma de pagamento.'; END IF;
  SELECT p.pix_enabled, p.credit_card_enabled, p.boleto_enabled INTO _old FROM public.profiles p WHERE p.user_id = _user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seller não encontrado.'; END IF;

  UPDATE public.profiles
     SET pix_enabled = COALESCE(_pix, pix_enabled),
         credit_card_enabled = COALESCE(_card, credit_card_enabled),
         boleto_enabled = COALESCE(_boleto, boleto_enabled)
   WHERE user_id = _user_id
  RETURNING pix_enabled, credit_card_enabled, boleto_enabled INTO _new;

  IF _pix IS NOT NULL AND _pix IS DISTINCT FROM _old.pix_enabled THEN
    PERFORM app_private.admin_audit(_admin, CASE WHEN _pix THEN 'payment_method_enable' ELSE 'payment_method_disable' END, 'profile', _user_id::text,
      jsonb_build_object('method', 'pix_enabled', 'enabled', _pix, 'reason', v_reason));
  END IF;
  IF _card IS NOT NULL AND _card IS DISTINCT FROM _old.credit_card_enabled THEN
    PERFORM app_private.admin_audit(_admin, CASE WHEN _card THEN 'payment_method_enable' ELSE 'payment_method_disable' END, 'profile', _user_id::text,
      jsonb_build_object('method', 'credit_card_enabled', 'enabled', _card, 'reason', v_reason));
  END IF;
  IF _boleto IS NOT NULL AND _boleto IS DISTINCT FROM _old.boleto_enabled THEN
    PERFORM app_private.admin_audit(_admin, CASE WHEN _boleto THEN 'payment_method_enable' ELSE 'payment_method_disable' END, 'profile', _user_id::text,
      jsonb_build_object('method', 'boleto_enabled', 'enabled', _boleto, 'reason', v_reason));
  END IF;

  RETURN jsonb_build_object('pix_enabled', _new.pix_enabled, 'credit_card_enabled', _new.credit_card_enabled, 'boleto_enabled', _new.boleto_enabled);
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_seller_payment_methods(_user_id uuid, _pix boolean, _card boolean, _boleto boolean, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'app_private'
AS $function$ BEGIN PERFORM app_private.assert_recent_auth(); RETURN app_private.admin_set_seller_payment_methods(_user_id, _pix, _card, _boleto, _reason); END $function$;

CREATE OR REPLACE FUNCTION app_private.admin_set_financial_permission(_role text, _permission text, _allowed boolean, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _admin uuid := app_private.assert_admin();
  v_reason text := left(btrim(regexp_replace(COALESCE(_reason, ''), '[<>]', '', 'g')), 300);
  _before boolean;
BEGIN
  IF _role IS NULL OR _role NOT IN ('manager', 'employee') THEN RAISE EXCEPTION 'Cargo inválido.'; END IF;
  IF _permission IS NULL OR _permission NOT IN ('balance_adjust_request', 'dispute_review', 'metrics_view', 'request_actions') THEN RAISE EXCEPTION 'Permissão inválida.'; END IF;
  IF _allowed IS NULL THEN RAISE EXCEPTION 'Diga se libera ou retira.'; END IF;
  -- Liberar dá mais poder ao cargo: pede senha recente e motivo. Retirar é o caminho seguro e vale na hora.
  IF _allowed THEN
    PERFORM app_private.assert_recent_auth();
    IF length(v_reason) < 5 THEN RAISE EXCEPTION 'Explique o motivo (mínimo 5 caracteres).'; END IF;
  END IF;

  SELECT f.allowed INTO _before FROM public.financial_role_permissions f
   WHERE f.role = _role::public.app_role AND f.permission = _permission FOR UPDATE;

  INSERT INTO public.financial_role_permissions (role, permission, allowed, updated_at, updated_by)
  VALUES (_role::public.app_role, _permission, _allowed, now(), _admin)
  ON CONFLICT (role, permission) DO UPDATE SET allowed = EXCLUDED.allowed, updated_at = now(), updated_by = EXCLUDED.updated_by;

  PERFORM app_private.admin_audit(_admin, CASE WHEN _allowed THEN 'financial_permission_grant' ELSE 'financial_permission_revoke' END,
    'financial_role_permissions', _role || ':' || _permission,
    jsonb_build_object('role', _role, 'permission', _permission, 'allowed', _allowed, 'before', _before, 'reason', NULLIF(v_reason, '')));
  RETURN jsonb_build_object('role', _role, 'permission', _permission, 'allowed', _allowed);
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_financial_permission(_role text, _permission text, _allowed boolean, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'app_private'
AS $function$ BEGIN RETURN app_private.admin_set_financial_permission(_role, _permission, _allowed, _reason); END $function$;

-- Comissões: marcar pagamento da equipe como pago pelo servidor (senha recente + trava + auditoria).
-- Adaptado: saldo por public.get_staff_commission_balance e a mesma trava (pg_advisory_xact_lock) do gatilho
-- apply_commission_payout, que continua lançando o débito no extrato. admin_audit tem 5 argumentos.
CREATE OR REPLACE FUNCTION app_private.admin_mark_commission_paid(_payout_id uuid, _reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _admin uuid := app_private.assert_admin();
  v_reason text := NULLIF(left(btrim(regexp_replace(COALESCE(_reason, ''), '[<>]', '', 'g')), 300), '');
  _p public.staff_commission_payouts%ROWTYPE;
  _balance numeric;
BEGIN
  PERFORM app_private.assert_recent_auth();
  SELECT * INTO _p FROM public.staff_commission_payouts WHERE id = _payout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado.'; END IF;
  IF _p.status <> 'pending' THEN RAISE EXCEPTION 'Este pagamento já foi processado (%).', _p.status; END IF;

  PERFORM pg_advisory_xact_lock(hashtext(_p.staff_user_id::text));
  _balance := public.get_staff_commission_balance(_p.staff_user_id);
  IF _p.amount > _balance THEN
    RAISE EXCEPTION 'Valor maior que o saldo de comissão (R$ %).', to_char(_balance, 'FM999999990.00');
  END IF;

  UPDATE public.staff_commission_payouts SET status = 'paid' WHERE id = _payout_id;

  PERFORM app_private.admin_audit(_admin, 'commission_payout_paid', 'staff_commission_payout', _payout_id::text,
    jsonb_build_object('staff_user_id', _p.staff_user_id, 'amount', _p.amount, 'balance_before', _balance, 'reason', v_reason));
  RETURN jsonb_build_object('id', _payout_id, 'amount', _p.amount, 'balance_after', _balance - _p.amount);
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_mark_commission_paid(_payout_id uuid, _reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'app_private'
AS $function$ BEGIN PERFORM app_private.assert_recent_auth(); RETURN app_private.admin_mark_commission_paid(_payout_id, _reason); END $function$;

-- Permissões: só usuário logado (o admin é conferido dentro). Nada para anon nem PUBLIC.
REVOKE ALL ON FUNCTION app_private.admin_set_seller_fees(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.admin_set_seller_payment_methods(uuid, boolean, boolean, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.admin_set_financial_permission(text, text, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.admin_mark_commission_paid(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_seller_fees(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_seller_payment_methods(uuid, boolean, boolean, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_financial_permission(text, text, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_mark_commission_paid(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.admin_set_seller_fees(uuid, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.admin_set_seller_payment_methods(uuid, boolean, boolean, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.admin_set_financial_permission(text, text, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.admin_mark_commission_paid(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_seller_fees(uuid, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_seller_payment_methods(uuid, boolean, boolean, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_financial_permission(text, text, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_mark_commission_paid(uuid, text) TO authenticated, service_role;
COMMIT;


