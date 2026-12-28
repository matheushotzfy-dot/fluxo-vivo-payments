-- Sub, banco 2, item 6: webhooks do cliente com os eventos da Sub.
-- Reaproveita o que já existe: webhook_configs (endpoints), webhook_deliveries (fila) e a função webhook-dispatcher
-- (assinatura X-CoinPag-Signature, 5 tentativas, proteção contra SSRF). Nada é apagado.
--
-- Quem recebe: endpoints ativos de pessoas ativas da empresa com a permissão 'dev' (Desenvolvedor/Admin/Dono),
-- que escolheram o evento (lista vazia = todos) e o ambiente (padrão só produção; teste é opcional).
-- Cada evento de sub_events vira no máximo uma entrega por endpoint (índice único).

ALTER TABLE public.webhook_configs ADD COLUMN IF NOT EXISTS sub_environments text[] NOT NULL DEFAULT ARRAY['producao']::text[];
DO $$ BEGIN
  ALTER TABLE public.webhook_configs ADD CONSTRAINT webhook_configs_sub_env_check
    CHECK (cardinality(sub_environments) BETWEEN 1 AND 2 AND sub_environments <@ ARRAY['producao','teste']::text[]);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
COMMENT ON COLUMN public.webhook_configs.sub_environments IS 'Ambientes da Sub cujos eventos o endpoint recebe (producao, teste).';

ALTER TABLE public.webhook_deliveries ADD COLUMN IF NOT EXISTS sub_event_id uuid REFERENCES public.sub_events(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS webhook_deliveries_sub_event_uq ON public.webhook_deliveries (webhook_config_id, sub_event_id) WHERE sub_event_id IS NOT NULL;

ALTER TABLE public.sub_events ADD COLUMN IF NOT EXISTS fanned_at timestamptz;
CREATE INDEX IF NOT EXISTS sub_events_unfanned_idx ON public.sub_events (created_at) WHERE fanned_at IS NULL;

-- A view segura passa a mostrar os ambientes (coluna nova no fim; o resto igual).
CREATE OR REPLACE VIEW public.webhook_configs_safe WITH (security_barrier = true, security_invoker = false) AS
 SELECT id, user_id, url, events, is_active, created_at, updated_at,
        CASE WHEN secret IS NULL OR secret = ''::text THEN NULL::text ELSE 'whsec_••••'::text || "right"(secret, 4) END AS secret_masked,
        sub_environments
   FROM public.webhook_configs wc
  WHERE user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role);

-- Corpo do webhook da Sub (formato de docs/sub/api.md §6.1).
CREATE OR REPLACE FUNCTION app_private.sub_webhook_payload(_e public.sub_events)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', _e.public_id,
    'evento', _e.type,
    'criado_em', to_char(_e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'ambiente', _e.environment,
    'conta', (SELECT c.account_number FROM public.sub_companies c WHERE c.id = _e.company_id),
    'dados', _e.data);
$$;

CREATE OR REPLACE FUNCTION app_private.sub_webhook_fanout(_event_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e public.sub_events; _payload jsonb; _n integer := 0;
BEGIN
  SELECT * INTO _e FROM public.sub_events WHERE id = _event_id FOR UPDATE;
  IF NOT FOUND OR _e.fanned_at IS NOT NULL THEN RETURN 0; END IF;
  _payload := app_private.sub_webhook_payload(_e);
  INSERT INTO public.webhook_deliveries (webhook_config_id, user_id, event, payload, status, next_retry_at, sub_event_id)
  SELECT wc.id, wc.user_id, _e.type, _payload, 'pending', now(), _e.id
    FROM public.webhook_configs wc
   WHERE wc.is_active
     AND _e.environment = ANY (wc.sub_environments)
     AND (wc.events IS NULL OR cardinality(wc.events) = 0 OR _e.type = ANY (wc.events))
     AND EXISTS (SELECT 1 FROM public.sub_company_members m
                  WHERE m.company_id = _e.company_id AND m.user_id = wc.user_id AND m.status = 'ativo'
                    AND 'dev' = ANY (app_private.sub_role_permissions(m.role)))
  ON CONFLICT (webhook_config_id, sub_event_id) WHERE sub_event_id IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  UPDATE public.sub_events SET fanned_at = now() WHERE id = _e.id;
  RETURN _n;
END $$;

-- Na hora em que o evento nasce (mesma transação do lançamento). Nunca derruba o lançamento:
-- se falhar, o evento fica sem fanned_at e a varredura tenta de novo.
CREATE OR REPLACE FUNCTION app_private.sub_events_fanout_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    PERFORM app_private.sub_webhook_fanout(NEW.id);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'sub_webhook_fanout % falhou: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sub_events_fanout ON public.sub_events;
CREATE TRIGGER sub_events_fanout AFTER INSERT ON public.sub_events FOR EACH ROW EXECUTE FUNCTION app_private.sub_events_fanout_trg();

-- Varredura (sub-pix-sweeper): eventos das últimas 24 h que ficaram sem distribuir.
CREATE OR REPLACE FUNCTION app_private.sub_webhook_fanout_pending(_limit integer DEFAULT 200)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _n integer := 0;
BEGIN
  FOR _id IN SELECT id FROM public.sub_events
              WHERE fanned_at IS NULL AND created_at > now() - interval '24 hours' AND created_at < now() - interval '20 seconds'
              ORDER BY created_at LIMIT least(greatest(coalesce(_limit, 200), 1), 1000)
  LOOP
    BEGIN
      _n := _n + app_private.sub_webhook_fanout(_id);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'sub_webhook_fanout % falhou: %', _id, SQLERRM;
    END;
  END LOOP;
  RETURN _n;
END $$;

CREATE OR REPLACE FUNCTION public.sub_svc_webhook_fanout_pending(_limit integer DEFAULT 200)
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT app_private.sub_webhook_fanout_pending(_limit) $$;

-- Teste pelo painel: mesma função de antes (assinatura, dono, pausa, limite de 10 por minuto e fila de 50),
-- agora aceitando também os eventos da Sub, no formato da Sub, com "test": true e ambiente teste.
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
  _payload jsonb;
  _sub constant text[] := ARRAY[
    'cobranca.criada', 'cobranca.paga', 'cobranca.expirada', 'cobranca.cancelada', 'pix.recebido',
    'devolucao.solicitada', 'devolucao.concluida', 'devolucao.falhou',
    'envio.aguardando_aprovacao', 'envio.aprovado', 'envio.recusado', 'envio.concluido', 'envio.falhou',
    'lote.validado', 'lote.processado',
    'med.aberta', 'med.defesa_enviada', 'med.decidida',
    'subconta.criada', 'subconta.ativada', 'subconta.bloqueada', 'subconta.desbloqueada'];
  _hex text := replace(gen_random_uuid()::text, '-', '');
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

  IF _event IS NULL OR NOT (_event = ANY (_sub) OR _event IN (
    'payment.created', 'payment.approved', 'payment.failed', 'payment.expired', 'payment.refunded',
    'chargeback.received', 'payout.approved', 'payout.rejected'
  )) THEN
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

  IF _event = ANY (_sub) THEN
    _status := split_part(_event, '.', 2);
    _data := CASE split_part(_event, '.', 1)
      WHEN 'cobranca' THEN jsonb_build_object('id', 'cob_' || _hex, 'txid', 'teste' || substr(_hex, 1, 26), 'tipo', 'imediata',
        'status', CASE _status WHEN 'criada' THEN 'ativa' ELSE _status END, 'valor', 4990,
        'valor_pago', CASE WHEN _status = 'paga' THEN 4990 END, 'id_externo', 'pedido-teste', 'criado_em', now())
      WHEN 'pix' THEN jsonb_build_object('id', 'pix_' || _hex, 'e2e_id', 'E00000000' || substr(_hex, 1, 23), 'valor', 4990,
        'pagador', jsonb_build_object('nome', 'Cliente Teste', 'documento', '***.000.000-**'), 'recebido_em', now())
      WHEN 'devolucao' THEN jsonb_build_object('id', 'dev_' || _hex, 'e2e_id', 'E00000000' || substr(_hex, 1, 23), 'valor', 1000,
        'status', CASE _status WHEN 'solicitada' THEN 'em_processamento' WHEN 'concluida' THEN 'devolvida' ELSE 'nao_realizada' END, 'motivo', 'pedido_do_cliente')
      WHEN 'envio' THEN jsonb_build_object('id', 'env_' || _hex, 'valor', 15000, 'id_externo', 'pagamento-teste',
        'status', CASE _status WHEN 'concluido' THEN 'concluido' WHEN 'falhou' THEN 'falhou' WHEN 'recusado' THEN 'recusado' WHEN 'aprovado' THEN 'pronto' ELSE 'aguardando_aprovacao' END,
        'destino', jsonb_build_object('chave', 'cl****@exemplo.com', 'tipo_chave', 'email', 'nome', 'Fornecedor Teste'))
      WHEN 'lote' THEN jsonb_build_object('id', 'lot_' || _hex, 'status', CASE _status WHEN 'validado' THEN 'aguardando_confirmacao' ELSE 'concluido' END,
        'quantidade', 3, 'valor_total', 45000)
      WHEN 'med' THEN jsonb_build_object('id', 'med_' || _hex, 'e2e_id', 'E00000000' || substr(_hex, 1, 23), 'valor', 4990,
        'status', CASE _status WHEN 'aberta' THEN 'aberta' WHEN 'defesa_enviada' THEN 'em_defesa' ELSE 'aceita' END)
      ELSE jsonb_build_object('id', 'sub_' || _hex, 'id_externo', 'loja-teste',
        'status', CASE _status WHEN 'criada' THEN 'analise' WHEN 'bloqueada' THEN 'bloqueada' ELSE 'ativa' END)
    END;
    _payload := jsonb_build_object(
      'id', 'evt_teste_' || substr(_hex, 1, 20),
      'evento', _event,
      'criado_em', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'ambiente', 'teste',
      'test', true,
      'dados', jsonb_strip_nulls(_data));
  ELSIF _event LIKE 'payout.%' THEN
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
    coalesce(_payload, jsonb_build_object(
      'event', _event,
      'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'test', true,
      'data', _data
    )),
    'pending',
    now()
  )
  RETURNING id INTO _id;

  RETURN _id;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sub_webhook_payload(public.sub_events), app_private.sub_webhook_fanout(uuid),
  app_private.sub_events_fanout_trg(), app_private.sub_webhook_fanout_pending(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sub_svc_webhook_fanout_pending(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sub_svc_webhook_fanout_pending(integer) TO service_role;
GRANT EXECUTE ON FUNCTION app_private.sub_webhook_fanout_pending(integer) TO service_role;
