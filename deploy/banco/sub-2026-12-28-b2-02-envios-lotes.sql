-- CoinPag Sub, banco 2 (dinheiro e API) — 28/12/2026 — item 3 (envios Pix e lotes)
--
-- Por quê: envio a terceiros por chave ou QR Code, com aprovação dupla por alçada (regras da empresa do banco 1:
-- sub_companies.approval_one_cents/approval_two_cents e sub_company_members.approval_limit_cents), limites por
-- transação, diário e noturno (empresa e subconta), idempotência e dinheiro reservado ANTES de chamar a Efí:
--   criar  → disponivel −(valor+tarifa), reservado_envio +(valor+tarifa)      [envio_reservado]
--   concluir → reservado_envio −valor [pix_enviado], −tarifa [tarifa]
--   falhar / recusar / cancelar / aprovação vencida → reservado_envio → disponivel  [envio_estornado]
-- O `idEnvio` mandado à Efí é o UUID da linha sem hífens: a mesma linha sempre manda o mesmo idEnvio, então uma
-- nova tentativa depois de queda nunca paga duas vezes.
-- Lote: validado no servidor, uma aprovação para o lote todo (pelo total), depois vira um envio por linha
-- ('pronto'), enviados aos poucos pela varredura (controle de vazão).

BEGIN;

CREATE TABLE IF NOT EXISTS public.sub_pix_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('lot_' || replace(gen_random_uuid()::text, '-', '')),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  file_name text CHECK (file_name IS NULL OR char_length(file_name) <= 160),
  file_hash text CHECK (file_hash IS NULL OR file_hash ~ '^[0-9a-f]{64}$'),
  total_items int NOT NULL DEFAULT 0 CHECK (total_items BETWEEN 0 AND 1000),
  valid_count int NOT NULL DEFAULT 0,
  invalid_count int NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  status text NOT NULL DEFAULT 'validado' CHECK (status IN ('validado','aguardando_aprovacao','processando','concluido','concluido_falhas','cancelado','recusado','expirado')),
  required_approvals smallint NOT NULL DEFAULT 0 CHECK (required_approvals BETWEEN 0 AND 2),
  approvals_count smallint NOT NULL DEFAULT 0,
  approval_expires_at timestamptz,
  origin text NOT NULL CHECK (origin IN ('painel','api')),
  idempotency_key text,
  created_by_user uuid,
  created_by_credential uuid,
  confirmed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sub_pix_batches_actor_chk CHECK (created_by_user IS NOT NULL OR created_by_credential IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_batches_idem_uq ON public.sub_pix_batches (company_id, environment, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS sub_pix_batches_company_idx ON public.sub_pix_batches (company_id, environment, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sub_pix_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('env_' || replace(gen_random_uuid()::text, '-', '')),
  provider_id text NOT NULL UNIQUE CHECK (provider_id ~ '^[0-9a-f]{32}$'),   -- idEnvio na Efí
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  subaccount_id uuid REFERENCES public.sub_subaccounts(id),
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  partner_account_id uuid REFERENCES public.sub_partner_accounts(id),
  batch_id uuid REFERENCES public.sub_pix_batches(id),
  batch_line int,
  external_id text CHECK (external_id IS NULL OR external_id ~ '^[A-Za-z0-9._:-]{1,64}$'),
  idempotency_key text,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000000),
  fee_cents bigint NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  description text CHECK (description IS NULL OR char_length(description) <= 140),
  dest_type text NOT NULL CHECK (dest_type IN ('chave','qrcode')),
  dest_key_type text CHECK (dest_key_type IS NULL OR dest_key_type IN ('cpf','cnpj','email','telefone','aleatoria')),
  dest_key_masked text,
  dest_enc bytea NOT NULL,                  -- chave ou copia e cola, cifrado
  required_doc_masked text,
  required_doc_enc bytea,
  status text NOT NULL CHECK (status IN ('aguardando_aprovacao','pronto','enviando','em_processamento','concluido','falhou','cancelado','recusado','expirado')),
  required_approvals smallint NOT NULL DEFAULT 0 CHECK (required_approvals BETWEEN 0 AND 2),
  approvals_count smallint NOT NULL DEFAULT 0,
  approval_expires_at timestamptz,
  failure_reason text CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 300),
  e2e_id text,
  recipient_name text,
  recipient_doc_masked text,
  origin text NOT NULL CHECK (origin IN ('painel','api','lote')),
  created_by_user uuid,
  created_by_credential uuid,
  ip_origin text,
  attempts int NOT NULL DEFAULT 0,
  sent_at timestamptz,
  completed_at timestamptz,
  ledger_group_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sub_pix_transfers_actor_chk CHECK (created_by_user IS NOT NULL OR created_by_credential IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_transfers_idem_uq ON public.sub_pix_transfers (company_id, environment, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_transfers_ext_uq ON public.sub_pix_transfers (company_id, environment, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_transfers_e2e_uq ON public.sub_pix_transfers (environment, e2e_id) WHERE e2e_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sub_pix_transfers_company_idx ON public.sub_pix_transfers (company_id, environment, created_at DESC);
CREATE INDEX IF NOT EXISTS sub_pix_transfers_queue_idx ON public.sub_pix_transfers (environment, status, created_at) WHERE status IN ('pronto','enviando','em_processamento','aguardando_aprovacao');
CREATE INDEX IF NOT EXISTS sub_pix_transfers_batch_idx ON public.sub_pix_transfers (batch_id) WHERE batch_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sub_pix_batch_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.sub_pix_batches(id),
  line int NOT NULL CHECK (line BETWEEN 1 AND 1000),
  amount_cents bigint CHECK (amount_cents IS NULL OR amount_cents > 0),
  dest_key_type text,
  dest_key_masked text,
  dest_enc bytea,
  description text CHECK (description IS NULL OR char_length(description) <= 140),
  external_id text,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('valido','invalido','criado','cancelado')),
  transfer_id uuid REFERENCES public.sub_pix_transfers(id),
  UNIQUE (batch_id, line)
);

CREATE TABLE IF NOT EXISTS public.sub_pix_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_type text NOT NULL CHECK (object_type IN ('envio','lote')),
  object_id uuid NOT NULL,
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  user_id uuid NOT NULL,
  member_id uuid,
  decision text NOT NULL CHECK (decision IN ('aprovado','recusado')),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (object_type, object_id, user_id)
);

ALTER TABLE public.sub_pix_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_pix_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_pix_batch_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_pix_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_pix_batches, public.sub_pix_transfers, public.sub_pix_batch_items, public.sub_pix_approvals FROM anon, authenticated;
GRANT SELECT ON public.sub_pix_batches, public.sub_pix_approvals TO authenticated;
GRANT SELECT (id, public_id, company_id, subaccount_id, environment, batch_id, batch_line, external_id, amount_cents, fee_cents, description, dest_type,
              dest_key_type, dest_key_masked, required_doc_masked, status, required_approvals, approvals_count, approval_expires_at, failure_reason, e2e_id,
              recipient_name, recipient_doc_masked, origin, created_by_user, created_by_credential, sent_at, completed_at, created_at, updated_at)
  ON public.sub_pix_transfers TO authenticated;
GRANT SELECT (id, batch_id, line, amount_cents, dest_key_type, dest_key_masked, description, external_id, errors, status, transfer_id)
  ON public.sub_pix_batch_items TO authenticated;
DROP POLICY IF EXISTS sub_pix_transfers_read ON public.sub_pix_transfers;
CREATE POLICY sub_pix_transfers_read ON public.sub_pix_transfers FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
DROP POLICY IF EXISTS sub_pix_batches_read ON public.sub_pix_batches;
CREATE POLICY sub_pix_batches_read ON public.sub_pix_batches FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
DROP POLICY IF EXISTS sub_pix_batch_items_read ON public.sub_pix_batch_items;
CREATE POLICY sub_pix_batch_items_read ON public.sub_pix_batch_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sub_pix_batches b WHERE b.id = batch_id AND app_private.sub_can(b.company_id, 'ver')));
DROP POLICY IF EXISTS sub_pix_approvals_read ON public.sub_pix_approvals;
CREATE POLICY sub_pix_approvals_read ON public.sub_pix_approvals FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
GRANT SELECT ON public.sub_pix_batches, public.sub_pix_transfers, public.sub_pix_batch_items, public.sub_pix_approvals TO service_role;

DROP TRIGGER IF EXISTS trg_sub_pix_transfers_touch ON public.sub_pix_transfers;
CREATE TRIGGER trg_sub_pix_transfers_touch BEFORE UPDATE ON public.sub_pix_transfers FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
DROP TRIGGER IF EXISTS trg_sub_pix_batches_touch ON public.sub_pix_batches;
CREATE TRIGGER trg_sub_pix_batches_touch BEFORE UPDATE ON public.sub_pix_batches FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();

-- Valor, destino, dono e ambiente do envio não mudam; situação final não volta.
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfers_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.amount_cents <> OLD.amount_cents OR NEW.fee_cents <> OLD.fee_cents OR NEW.dest_enc <> OLD.dest_enc OR NEW.company_id <> OLD.company_id
     OR NEW.environment <> OLD.environment OR NEW.provider_id <> OLD.provider_id OR NEW.subaccount_id IS DISTINCT FROM OLD.subaccount_id THEN
    RAISE EXCEPTION 'envio não pode mudar valor, destino, dono ou ambiente' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('concluido','falhou','cancelado','recusado','expirado') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'situação final do envio não muda' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_pix_transfers_guard ON public.sub_pix_transfers;
CREATE TRIGGER trg_sub_pix_transfers_guard BEFORE UPDATE ON public.sub_pix_transfers FOR EACH ROW EXECUTE FUNCTION app_private.sub_pix_transfers_guard();

/* ── Regras ─────────────────────────────────────────────────────────── */

/* Quantas aprovações o valor pede (0, 1 ou 2), pela alçada da empresa. Sem alçada configurada = 0. */
CREATE OR REPLACE FUNCTION app_private.sub_required_approvals(_company uuid, _amount bigint) RETURNS smallint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN c.approval_two_cents IS NOT NULL AND _amount > c.approval_two_cents THEN 2
    WHEN c.approval_one_cents IS NOT NULL AND _amount > c.approval_one_cents THEN 1
    ELSE 0 END::smallint
  FROM public.sub_companies c WHERE c.id = _company
$$;

/*
 * Confere se a empresa/subconta pode enviar este valor agora: situação, bloqueio de envios e limites por transação,
 * do dia (São Paulo) e do período noturno (20h às 6h). Soma o que já foi pedido e não falhou/cancelou.
 */
CREATE OR REPLACE FUNCTION app_private.sub_transfer_check(_company uuid, _sub uuid, _env text, _amount bigint) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _co record; _s record; _now_sp timestamp := (now() AT TIME ZONE 'America/Sao_Paulo'); _day_start timestamptz; _night_start timestamptz;
  _night boolean; _day_sum bigint; _night_sum bigint; _per_tx bigint; _daily bigint; _nightly bigint;
BEGIN
  SELECT status, limit_per_tx_cents, limit_daily_cents, limit_nightly_cents INTO _co FROM public.sub_companies WHERE id = _company;
  IF _co.status IS NULL THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _co.status IN ('bloqueada','encerrada') THEN RAISE EXCEPTION 'conta_bloqueada' USING ERRCODE = '42501'; END IF;
  IF _env = 'producao' AND _co.status <> 'ativa' THEN RAISE EXCEPTION 'empresa_nao_aprovada' USING ERRCODE = '42501'; END IF;
  _per_tx := _co.limit_per_tx_cents; _daily := _co.limit_daily_cents; _nightly := _co.limit_nightly_cents;
  IF _sub IS NOT NULL THEN
    SELECT status, block_scope, limit_per_tx_cents, limit_daily_cents, limit_nightly_cents INTO _s
      FROM public.sub_subaccounts WHERE id = _sub AND company_id = _company AND environment = _env;
    IF NOT FOUND THEN RAISE EXCEPTION 'subconta_invalida' USING ERRCODE = '22023'; END IF;
    IF _s.status = 'bloqueada' AND _s.block_scope IN ('envios','tudo') THEN RAISE EXCEPTION 'subconta_bloqueada' USING ERRCODE = '42501'; END IF;
    IF _s.status <> 'ativa' AND _s.status <> 'bloqueada' THEN RAISE EXCEPTION 'subconta_invalida' USING ERRCODE = '22023'; END IF;
    _per_tx := least(coalesce(_s.limit_per_tx_cents, _per_tx), coalesce(_per_tx, _s.limit_per_tx_cents));
    _daily := least(coalesce(_s.limit_daily_cents, _daily), coalesce(_daily, _s.limit_daily_cents));
    _nightly := least(coalesce(_s.limit_nightly_cents, _nightly), coalesce(_nightly, _s.limit_nightly_cents));
  END IF;
  IF _per_tx IS NOT NULL AND _amount > _per_tx THEN RAISE EXCEPTION 'limite_transacao_excedido' USING ERRCODE = 'P0001'; END IF;
  _day_start := date_trunc('day', _now_sp) AT TIME ZONE 'America/Sao_Paulo';
  IF _daily IS NOT NULL THEN
    SELECT coalesce(sum(amount_cents), 0) INTO _day_sum FROM public.sub_pix_transfers
     WHERE company_id = _company AND environment = _env AND subaccount_id IS NOT DISTINCT FROM _sub AND created_at >= _day_start
       AND status NOT IN ('falhou','cancelado','recusado','expirado');
    IF _day_sum + _amount > _daily THEN RAISE EXCEPTION 'limite_diario_excedido' USING ERRCODE = 'P0001', DETAIL = (_daily - _day_sum)::text; END IF;
  END IF;
  _night := extract(hour FROM _now_sp) >= 20 OR extract(hour FROM _now_sp) < 6;
  IF _night AND _nightly IS NOT NULL THEN
    _night_start := (CASE WHEN extract(hour FROM _now_sp) >= 20 THEN date_trunc('day', _now_sp) ELSE date_trunc('day', _now_sp) - interval '1 day' END + interval '20 hours') AT TIME ZONE 'America/Sao_Paulo';
    SELECT coalesce(sum(amount_cents), 0) INTO _night_sum FROM public.sub_pix_transfers
     WHERE company_id = _company AND environment = _env AND subaccount_id IS NOT DISTINCT FROM _sub AND created_at >= _night_start
       AND status NOT IN ('falhou','cancelado','recusado','expirado');
    IF _night_sum + _amount > _nightly THEN RAISE EXCEPTION 'limite_noturno_excedido' USING ERRCODE = 'P0001', DETAIL = (_nightly - _night_sum)::text; END IF;
  END IF;
END $$;

/* Devolve o dinheiro reservado ao disponível (falha, recusa, cancelamento, aprovação vencida). */
CREATE OR REPLACE FUNCTION app_private.sub_transfer_release(_t public.sub_pix_transfers, _why text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM app_private.sub_ledger_move(_t.company_id, _t.subaccount_id, _t.environment, 'reservado_envio', 'disponivel', _t.amount_cents + _t.fee_cents,
    'envio_estornado', 'envio', _t.id, _t.ledger_group_id, 'transfer_release:' || _t.id, left('Envio não realizado: ' || coalesce(_why, ''), 300));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_pix_transfer_json(_t public.sub_pix_transfers) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'id', _t.public_id, 'status', CASE _t.status WHEN 'pronto' THEN 'em_processamento' WHEN 'enviando' THEN 'em_processamento' WHEN 'recusado' THEN 'cancelado' WHEN 'expirado' THEN 'cancelado' ELSE _t.status END,
    'valor', _t.amount_cents, 'tarifa', NULLIF(_t.fee_cents, 0), 'subconta_id', _t.subaccount_id, 'id_externo', _t.external_id, 'descricao', _t.description,
    'destino', jsonb_build_object('tipo', _t.dest_type, 'chave', _t.dest_key_masked, 'tipo_chave', _t.dest_key_type),
    'favorecido', CASE WHEN _t.recipient_name IS NOT NULL OR _t.recipient_doc_masked IS NOT NULL THEN jsonb_build_object('nome', _t.recipient_name, 'documento', _t.recipient_doc_masked) END,
    'e2e_id', _t.e2e_id, 'motivo_falha', _t.failure_reason, 'aprovacoes', jsonb_build_object('necessarias', _t.required_approvals, 'recebidas', _t.approvals_count),
    'aprovacao_expira_em', CASE WHEN _t.status = 'aguardando_aprovacao' THEN _t.approval_expires_at END,
    'lote_id', (SELECT public_id FROM public.sub_pix_batches WHERE id = _t.batch_id), 'criado_em', _t.created_at, 'concluido_em', _t.completed_at, 'ambiente', _t.environment))
$$;

/*
 * Cria o envio e RESERVA o dinheiro (valor + tarifa). _in: amount_cents, subaccount_id, description, external_id,
 * dest_type, dest_value (chave normalizada ou copia e cola), dest_key_type, required_doc. _ready = já aprovado (lote).
 * Idempotente por _idem (mesma chave devolve o mesmo envio).
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfer_open(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _in jsonb,
  _idem text, _ip text, _ready boolean DEFAULT false, _batch uuid DEFAULT NULL, _line int DEFAULT NULL) RETURNS public.sub_pix_transfers
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.sub_pix_transfers; _id uuid := gen_random_uuid(); _g uuid := gen_random_uuid(); _amount bigint := (_in->>'amount_cents')::bigint;
  _sub uuid := nullif(_in->>'subaccount_id','')::uuid; _fee bigint; _req smallint; _doc text := nullif(regexp_replace(coalesce(_in->>'required_doc',''), '\D', '', 'g'), '');
  _pa uuid; _kt text := nullif(_in->>'dest_key_type',''); _val text := _in->>'dest_value';
BEGIN
  IF _idem IS NOT NULL THEN
    SELECT * INTO _t FROM public.sub_pix_transfers WHERE company_id = _company AND environment = _env AND idempotency_key = _idem;
    IF FOUND THEN RETURN _t; END IF;
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'valor inválido' USING ERRCODE = '22023'; END IF;
  IF _val IS NULL OR _val = '' OR _in->>'dest_type' NOT IN ('chave','qrcode') THEN RAISE EXCEPTION 'destino inválido' USING ERRCODE = '22023'; END IF;
  IF _in->>'external_id' IS NOT NULL AND EXISTS (SELECT 1 FROM public.sub_pix_transfers WHERE company_id = _company AND environment = _env AND external_id = _in->>'external_id') THEN
    RAISE EXCEPTION 'id_externo_repetido' USING ERRCODE = '23505';
  END IF;
  PERFORM app_private.sub_transfer_check(_company, _sub, _env, _amount);
  _fee := least(greatest(coalesce(app_private.sub_fee_cents(_company, 'pix_out', _amount), 0), 0), 100000000);
  _req := CASE WHEN _ready THEN 0 ELSE app_private.sub_required_approvals(_company, _amount) END;
  SELECT id INTO _pa FROM public.sub_partner_accounts WHERE provider = 'efi' AND environment = _env AND status = 'ativa'
     AND (company_id = _company OR company_id IS NULL) ORDER BY (company_id IS NULL) LIMIT 1;
  INSERT INTO public.sub_pix_transfers (id, provider_id, company_id, subaccount_id, environment, partner_account_id, batch_id, batch_line, external_id,
    idempotency_key, amount_cents, fee_cents, description, dest_type, dest_key_type, dest_key_masked, dest_enc, required_doc_masked, required_doc_enc,
    status, required_approvals, approval_expires_at, origin, created_by_user, created_by_credential, ip_origin, ledger_group_id)
  VALUES (_id, replace(_id::text, '-', ''), _company, _sub, _env, _pa, _batch, _line, _in->>'external_id', _idem, _amount, _fee, left(_in->>'description', 140),
    _in->>'dest_type', _kt, CASE WHEN _in->>'dest_type' = 'chave' THEN app_private.sub_mask_pix_key(_kt, _val) ELSE 'QR Code' END,
    app_private.sub_encrypt(_val),
    CASE WHEN length(_doc) = 11 THEN '***.' || substr(_doc,4,3) || '.' || substr(_doc,7,3) || '-**' WHEN length(_doc) = 14 THEN '**.' || substr(_doc,3,3) || '.' || substr(_doc,6,3) || '/' || substr(_doc,9,4) || '-**' END,
    app_private.sub_encrypt(_doc),
    CASE WHEN _req > 0 THEN 'aguardando_aprovacao' ELSE 'pronto' END, _req, CASE WHEN _req > 0 THEN now() + interval '24 hours' END,
    CASE WHEN _batch IS NOT NULL THEN 'lote' ELSE _origin END, _user, _credential, left(_ip, 60), _g)
  RETURNING * INTO _t;
  -- Sem saldo disponível para valor + tarifa, saldo_insuficiente desfaz tudo.
  PERFORM app_private.sub_ledger_move(_company, _sub, _env, 'disponivel', 'reservado_envio', _amount + _fee, 'envio_reservado', 'envio', _id, _g,
    'transfer_reserve:' || _id, 'Envio Pix reservado');
  PERFORM app_private.sub_audit(_company, 'pix_envio_criar', 'pix_envio', _id::text,
    jsonb_build_object('valor', _amount, 'tarifa', _fee, 'destino', _t.dest_key_masked, 'aprovacoes', _req, 'origem', _origin, 'credencial', _credential, 'lote', _batch));
  IF _req > 0 THEN
    PERFORM app_private.sub_emit_event(_company, _env, 'envio.aguardando_aprovacao', 'envio', _id, app_private.sub_pix_transfer_json(_t), 'envio.aguardando:' || _id);
  END IF;
  RETURN _t;
END $$;

/* Pega o envio para mandar à Efí (pronto, ou 'enviando' parado há 2 min: manda de novo com o MESMO idEnvio). */
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfer_claim(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app_private, extensions AS $$
DECLARE _t public.sub_pix_transfers;
BEGIN
  UPDATE public.sub_pix_transfers SET status = 'enviando', attempts = attempts + 1, sent_at = now()
   WHERE id = _id AND (status = 'pronto' OR (status = 'enviando' AND sent_at < now() - interval '2 minutes')) AND attempts < 8
  RETURNING * INTO _t;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('id', _t.id, 'provider_id', _t.provider_id, 'environment', _t.environment, 'amount_cents', _t.amount_cents, 'dest_type', _t.dest_type,
    'dest_value', public.decrypt_field(_t.dest_enc), 'required_doc', public.decrypt_field(_t.required_doc_enc), 'description', _t.description, 'attempts', _t.attempts);
END $$;

/* Resultado do envio (resposta da Efí, webhook conferido na API, varredura ou simulador). Idempotente. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfer_result(_provider_id text, _status text, _e2e text, _failure text, _recipient_name text, _recipient_doc_masked text)
RETURNS public.sub_pix_transfers LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.sub_pix_transfers;
BEGIN
  SELECT * INTO _t FROM public.sub_pix_transfers WHERE provider_id = _provider_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _t.status IN ('concluido','falhou','cancelado','recusado','expirado') THEN RETURN _t; END IF;
  IF _t.status IN ('aguardando_aprovacao') THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = 'P0001'; END IF;
  IF _status = 'em_processamento' THEN
    UPDATE public.sub_pix_transfers SET status = 'em_processamento', e2e_id = coalesce(_e2e, e2e_id) WHERE id = _t.id RETURNING * INTO _t;
    RETURN _t;
  ELSIF _status = 'concluido' THEN
    UPDATE public.sub_pix_transfers SET status = 'concluido', e2e_id = coalesce(_e2e, e2e_id), completed_at = now(),
      recipient_name = coalesce(_recipient_name, recipient_name), recipient_doc_masked = coalesce(_recipient_doc_masked, recipient_doc_masked)
     WHERE id = _t.id RETURNING * INTO _t;
    PERFORM app_private.sub_ledger_post(_t.company_id, _t.subaccount_id, _t.environment, 'reservado_envio', -_t.amount_cents, 'pix_enviado', 'envio', _t.id,
      _t.ledger_group_id, 'transfer_out:' || _t.id, left('Pix enviado para ' || coalesce(_t.recipient_name, _t.dest_key_masked, 'favorecido'), 300), _t.e2e_id);
    IF _t.fee_cents > 0 THEN
      PERFORM app_private.sub_ledger_post(_t.company_id, _t.subaccount_id, _t.environment, 'reservado_envio', -_t.fee_cents, 'tarifa', 'envio', _t.id,
        _t.ledger_group_id, 'transfer_fee:' || _t.id, 'Tarifa do Pix enviado', _t.e2e_id);
    END IF;
    PERFORM app_private.sub_emit_event(_t.company_id, _t.environment, 'envio.concluido', 'envio', _t.id, app_private.sub_pix_transfer_json(_t), 'envio.concluido:' || _t.id);
  ELSIF _status = 'falhou' THEN
    UPDATE public.sub_pix_transfers SET status = 'falhou', failure_reason = left(coalesce(_failure, 'Não realizado pela instituição parceira'), 300), completed_at = now(),
      e2e_id = coalesce(_e2e, e2e_id)
     WHERE id = _t.id RETURNING * INTO _t;
    PERFORM app_private.sub_transfer_release(_t, _t.failure_reason);
    PERFORM app_private.sub_emit_event(_t.company_id, _t.environment, 'envio.falhou', 'envio', _t.id, app_private.sub_pix_transfer_json(_t), 'envio.falhou:' || _t.id);
  ELSE
    RAISE EXCEPTION 'situação inválida' USING ERRCODE = '22023';
  END IF;
  IF _t.batch_id IS NOT NULL THEN PERFORM app_private.sub_pix_batch_refresh(_t.batch_id); END IF;
  RETURN _t;
END $$;

/* Fecha o lote quando não sobra envio em andamento. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_batch_refresh(_batch uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.sub_pix_batches; _open int; _failed int;
BEGIN
  SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _batch FOR UPDATE;
  IF _b.status <> 'processando' THEN RETURN; END IF;
  SELECT count(*) FILTER (WHERE status IN ('pronto','enviando','em_processamento')), count(*) FILTER (WHERE status IN ('falhou','cancelado'))
    INTO _open, _failed FROM public.sub_pix_transfers WHERE batch_id = _batch;
  IF _open = 0 THEN
    UPDATE public.sub_pix_batches SET status = CASE WHEN _failed > 0 OR invalid_count > 0 THEN 'concluido_falhas' ELSE 'concluido' END, completed_at = now() WHERE id = _batch RETURNING * INTO _b;
    PERFORM app_private.sub_emit_event(_b.company_id, _b.environment, 'lote.processado', 'lote', _b.id, app_private.sub_pix_batch_json(_b), 'lote.processado:' || _b.id);
  END IF;
END $$;

/* Cancelar (quem criou ou quem tem `envios`) enquanto não foi mandado à Efí. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfer_cancel(_company uuid, _id uuid, _why text) RETURNS public.sub_pix_transfers
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.sub_pix_transfers;
BEGIN
  SELECT * INTO _t FROM public.sub_pix_transfers WHERE id = _id AND company_id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _t.status NOT IN ('aguardando_aprovacao','pronto') THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.sub_pix_transfers SET status = 'cancelado', failure_reason = left(coalesce(_why, 'Cancelado'), 300), completed_at = now() WHERE id = _id RETURNING * INTO _t;
  PERFORM app_private.sub_transfer_release(_t, 'cancelado');
  PERFORM app_private.sub_audit(_company, 'pix_envio_cancelar', 'pix_envio', _id::text, jsonb_build_object('valor', _t.amount_cents));
  PERFORM app_private.sub_emit_event(_company, _t.environment, 'envio.recusado', 'envio', _t.id, app_private.sub_pix_transfer_json(_t), 'envio.cancelado:' || _t.id);
  IF _t.batch_id IS NOT NULL THEN PERFORM app_private.sub_pix_batch_refresh(_t.batch_id); END IF;
  RETURN _t;
END $$;

/*
 * Aprovação pelo painel (membro logado com `aprovar`, senha nos últimos 10 min). Quem criou não aprova; a alçada do
 * membro (approval_limit_cents, nulo = sem teto) precisa cobrir o valor; cada pessoa decide uma vez.
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_decide(_object text, _id uuid, _decision text, _comment text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('aprovar'); _m record; _t public.sub_pix_transfers; _b public.sub_pix_batches;
  _amount bigint; _creator uuid; _status text; _req smallint; _cnt smallint; _exp timestamptz;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF _decision NOT IN ('aprovado','recusado') THEN RAISE EXCEPTION 'decisão inválida' USING ERRCODE = '22023'; END IF;
  SELECT id, approval_limit_cents INTO _m FROM public.sub_company_members WHERE company_id = _c AND user_id = auth.uid() AND status = 'ativo' LIMIT 1;
  IF _object = 'envio' THEN
    SELECT * INTO _t FROM public.sub_pix_transfers WHERE id = _id AND company_id = _c FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
    _amount := _t.amount_cents; _creator := _t.created_by_user; _status := _t.status; _req := _t.required_approvals; _cnt := _t.approvals_count; _exp := _t.approval_expires_at;
  ELSIF _object = 'lote' THEN
    SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _id AND company_id = _c FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
    _amount := _b.total_cents; _creator := _b.created_by_user; _status := _b.status; _req := _b.required_approvals; _cnt := _b.approvals_count; _exp := _b.approval_expires_at;
  ELSE RAISE EXCEPTION 'objeto inválido' USING ERRCODE = '22023'; END IF;
  IF _status <> 'aguardando_aprovacao' THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = 'P0001'; END IF;
  IF _exp IS NOT NULL AND _exp < now() THEN RAISE EXCEPTION 'aprovacao_expirada' USING ERRCODE = 'P0001'; END IF;
  IF _creator = auth.uid() THEN RAISE EXCEPTION 'aprovacao_propria' USING ERRCODE = '42501'; END IF;
  IF _decision = 'aprovado' AND _m.approval_limit_cents IS NOT NULL AND _m.approval_limit_cents < _amount THEN RAISE EXCEPTION 'alcada_insuficiente' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.sub_pix_approvals WHERE object_type = _object AND object_id = _id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'ja_aprovado' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.sub_pix_approvals (object_type, object_id, company_id, user_id, member_id, decision, comment)
  VALUES (_object, _id, _c, auth.uid(), _m.id, _decision, left(_comment, 300));
  PERFORM app_private.sub_audit(_c, 'pix_' || _object || '_' || _decision, 'pix_' || _object, _id::text, jsonb_build_object('valor', _amount, 'comentario', left(_comment, 300)));

  IF _object = 'envio' THEN
    IF _decision = 'recusado' THEN
      UPDATE public.sub_pix_transfers SET status = 'recusado', failure_reason = left(coalesce('Recusado: ' || _comment, 'Recusado na aprovação'), 300), completed_at = now() WHERE id = _id RETURNING * INTO _t;
      PERFORM app_private.sub_transfer_release(_t, 'recusado');
      PERFORM app_private.sub_emit_event(_c, _t.environment, 'envio.recusado', 'envio', _t.id, app_private.sub_pix_transfer_json(_t), 'envio.recusado:' || _t.id);
    ELSE
      UPDATE public.sub_pix_transfers SET approvals_count = approvals_count + 1,
        status = CASE WHEN approvals_count + 1 >= required_approvals THEN 'pronto' ELSE status END WHERE id = _id RETURNING * INTO _t;
      IF _t.status = 'pronto' THEN
        PERFORM app_private.sub_emit_event(_c, _t.environment, 'envio.aprovado', 'envio', _t.id, app_private.sub_pix_transfer_json(_t), 'envio.aprovado:' || _t.id);
      END IF;
    END IF;
    RETURN jsonb_build_object('status', _t.status, 'id', _t.id, 'aprovacoes', _t.approvals_count, 'necessarias', _t.required_approvals);
  END IF;
  -- lote
  IF _decision = 'recusado' THEN
    UPDATE public.sub_pix_batches SET status = 'recusado' WHERE id = _id RETURNING * INTO _b;
  ELSE
    UPDATE public.sub_pix_batches SET approvals_count = approvals_count + 1 WHERE id = _id RETURNING * INTO _b;
    IF _b.approvals_count >= _b.required_approvals THEN PERFORM app_private.sub_pix_batch_materialize(_id); SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _id; END IF;
  END IF;
  RETURN jsonb_build_object('status', _b.status, 'id', _b.id, 'aprovacoes', _b.approvals_count, 'necessarias', _b.required_approvals);
END $$;

CREATE OR REPLACE FUNCTION public.sub_pix_decide(_object text, _id uuid, _decision text, _comment text) RETURNS jsonb
LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_decide(_object, _id, _decision, _comment) $$;

/* Aprovações vencidas (24 h): envio volta o dinheiro; lote só fecha. Rodada pela varredura. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_approvals_expire() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.sub_pix_transfers; _n int := 0;
BEGIN
  FOR _t IN SELECT * FROM public.sub_pix_transfers WHERE status = 'aguardando_aprovacao' AND approval_expires_at < now() LIMIT 500 FOR UPDATE SKIP LOCKED LOOP
    UPDATE public.sub_pix_transfers SET status = 'expirado', failure_reason = 'A aprovação não veio em 24 horas', completed_at = now() WHERE id = _t.id RETURNING * INTO _t;
    PERFORM app_private.sub_transfer_release(_t, 'aprovação vencida');
    PERFORM app_private.sub_emit_event(_t.company_id, _t.environment, 'envio.recusado', 'envio', _t.id, app_private.sub_pix_transfer_json(_t), 'envio.expirado:' || _t.id);
    _n := _n + 1;
  END LOOP;
  UPDATE public.sub_pix_batches SET status = 'expirado' WHERE status = 'aguardando_aprovacao' AND approval_expires_at < now();
  RETURN _n;
END $$;

/* ── Lotes ──────────────────────────────────────────────────────────── */

CREATE OR REPLACE FUNCTION app_private.sub_pix_batch_json(_b public.sub_pix_batches) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('id', _b.public_id, 'status', _b.status, 'arquivo', _b.file_name, 'itens', _b.total_items, 'validos', _b.valid_count,
    'invalidos', _b.invalid_count, 'total', _b.total_cents, 'aprovacoes', jsonb_build_object('necessarias', _b.required_approvals, 'recebidas', _b.approvals_count),
    'contagem', (SELECT jsonb_build_object('concluidos', count(*) FILTER (WHERE status = 'concluido'), 'falhas', count(*) FILTER (WHERE status IN ('falhou','cancelado')),
        'em_andamento', count(*) FILTER (WHERE status IN ('pronto','enviando','em_processamento'))) FROM public.sub_pix_transfers WHERE batch_id = _b.id),
    'erros', (SELECT coalesce(jsonb_agg(jsonb_build_object('linha', i.line, 'erros', i.errors) ORDER BY i.line), '[]'::jsonb) FROM (SELECT * FROM public.sub_pix_batch_items WHERE batch_id = _b.id AND status = 'invalido' ORDER BY line LIMIT 200) i),
    'criado_em', _b.created_at, 'confirmado_em', _b.confirmed_at, 'concluido_em', _b.completed_at, 'ambiente', _b.environment))
$$;

/*
 * Grava o lote já conferido pelo servidor (edge `sub-pix`/`sub-api`, regras puras em sub-core.ts). _items: lista de
 * { line, amount_cents, dest_key_type, dest_value, description, external_id, errors[] }. Linha com erro fica 'invalido'.
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_batch_create(_company uuid, _env text, _origin text, _user uuid, _credential uuid,
  _file_name text, _file_hash text, _items jsonb, _idem text) RETURNS public.sub_pix_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.sub_pix_batches; _it jsonb; _valid int := 0; _invalid int := 0; _total bigint := 0; _ok boolean;
BEGIN
  IF _idem IS NOT NULL THEN
    SELECT * INTO _b FROM public.sub_pix_batches WHERE company_id = _company AND environment = _env AND idempotency_key = _idem;
    IF FOUND THEN RETURN _b; END IF;
  END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 1000 THEN RAISE EXCEPTION 'lote vazio ou grande demais' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.sub_pix_batches (company_id, environment, file_name, file_hash, origin, idempotency_key, created_by_user, created_by_credential)
  VALUES (_company, _env, left(_file_name, 160), _file_hash, _origin, _idem, _user, _credential) RETURNING * INTO _b;
  FOR _it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _ok := coalesce(jsonb_array_length(_it->'errors'), 0) = 0 AND (_it->>'amount_cents')::bigint > 0 AND coalesce(_it->>'dest_value','') <> '';
    INSERT INTO public.sub_pix_batch_items (batch_id, line, amount_cents, dest_key_type, dest_key_masked, dest_enc, description, external_id, errors, status)
    VALUES (_b.id, (_it->>'line')::int, nullif(_it->>'amount_cents','')::bigint, nullif(_it->>'dest_key_type',''),
      CASE WHEN coalesce(_it->>'dest_value','') <> '' THEN app_private.sub_mask_pix_key(_it->>'dest_key_type', _it->>'dest_value') END,
      app_private.sub_encrypt(nullif(_it->>'dest_value','')), left(_it->>'description', 140), left(_it->>'external_id', 64),
      coalesce(_it->'errors', '[]'::jsonb), CASE WHEN _ok THEN 'valido' ELSE 'invalido' END);
    IF _ok THEN _valid := _valid + 1; _total := _total + (_it->>'amount_cents')::bigint; ELSE _invalid := _invalid + 1; END IF;
  END LOOP;
  UPDATE public.sub_pix_batches SET total_items = _valid + _invalid, valid_count = _valid, invalid_count = _invalid, total_cents = _total WHERE id = _b.id RETURNING * INTO _b;
  PERFORM app_private.sub_audit(_company, 'pix_lote_criar', 'pix_lote', _b.id::text, jsonb_build_object('itens', _b.total_items, 'validos', _valid, 'total', _total, 'origem', _origin));
  PERFORM app_private.sub_emit_event(_company, _env, 'lote.validado', 'lote', _b.id, app_private.sub_pix_batch_json(_b), 'lote.validado:' || _b.id);
  RETURN _b;
END $$;

/* Confirma: pelo TOTAL decide quantas aprovações; sem aprovação, já cria os envios. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_batch_confirm(_company uuid, _batch uuid) RETURNS public.sub_pix_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.sub_pix_batches; _req smallint;
BEGIN
  SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _batch AND company_id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _b.status <> 'validado' THEN RETURN _b; END IF;
  IF _b.valid_count = 0 THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = 'P0001', HINT = 'O lote não tem linha válida.'; END IF;
  _req := app_private.sub_required_approvals(_company, _b.total_cents);
  UPDATE public.sub_pix_batches SET required_approvals = _req, confirmed_at = now(),
    status = CASE WHEN _req > 0 THEN 'aguardando_aprovacao' ELSE status END, approval_expires_at = CASE WHEN _req > 0 THEN now() + interval '24 hours' END
   WHERE id = _batch RETURNING * INTO _b;
  IF _req = 0 THEN PERFORM app_private.sub_pix_batch_materialize(_batch); SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _batch; END IF;
  RETURN _b;
END $$;

/* Cria um envio 'pronto' por linha válida (cada um reserva o seu dinheiro). Linha que não passa (saldo, limite) vira inválida. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_batch_materialize(_batch uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.sub_pix_batches; _i public.sub_pix_batch_items; _t public.sub_pix_transfers; _bad int := 0;
BEGIN
  SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _batch FOR UPDATE;
  UPDATE public.sub_pix_batches SET status = 'processando' WHERE id = _batch;
  FOR _i IN SELECT * FROM public.sub_pix_batch_items WHERE batch_id = _batch AND status = 'valido' ORDER BY line LOOP
    BEGIN
      _t := app_private.sub_pix_transfer_open(_b.company_id, _b.environment, _b.origin, _b.created_by_user, _b.created_by_credential,
        jsonb_build_object('amount_cents', _i.amount_cents, 'description', _i.description, 'external_id', _i.external_id, 'dest_type', 'chave',
          'dest_key_type', _i.dest_key_type, 'dest_value', public.decrypt_field(_i.dest_enc)),
        'lote:' || _batch || ':' || _i.line, NULL, true, _batch, _i.line);
      UPDATE public.sub_pix_batch_items SET status = 'criado', transfer_id = _t.id WHERE id = _i.id;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.sub_pix_batch_items SET status = 'invalido', errors = errors || jsonb_build_array(jsonb_build_object('campo', 'linha', 'codigo', left(SQLERRM, 60))) WHERE id = _i.id;
      _bad := _bad + 1;
    END;
  END LOOP;
  UPDATE public.sub_pix_batches SET valid_count = valid_count - _bad, invalid_count = invalid_count + _bad,
    total_cents = (SELECT coalesce(sum(amount_cents), 0) FROM public.sub_pix_batch_items WHERE batch_id = _batch AND status = 'criado') WHERE id = _batch;
  PERFORM app_private.sub_pix_batch_refresh(_batch);
END $$;

/* Cancela o que ainda não saiu do lote (aguardando aprovação ou envios 'pronto'). */
CREATE OR REPLACE FUNCTION app_private.sub_pix_batch_cancel(_company uuid, _batch uuid) RETURNS public.sub_pix_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.sub_pix_batches; _tid uuid;
BEGIN
  SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _batch AND company_id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _b.status IN ('validado','aguardando_aprovacao') THEN
    UPDATE public.sub_pix_batches SET status = 'cancelado' WHERE id = _batch RETURNING * INTO _b;
    UPDATE public.sub_pix_batch_items SET status = 'cancelado' WHERE batch_id = _batch AND status = 'valido';
  ELSIF _b.status = 'processando' THEN
    FOR _tid IN SELECT id FROM public.sub_pix_transfers WHERE batch_id = _batch AND status = 'pronto' LOOP
      PERFORM app_private.sub_pix_transfer_cancel(_company, _tid, 'Lote cancelado');
    END LOOP;
    SELECT * INTO _b FROM public.sub_pix_batches WHERE id = _batch;
  ELSE RAISE EXCEPTION 'estado_invalido' USING ERRCODE = 'P0001'; END IF;
  PERFORM app_private.sub_audit(_company, 'pix_lote_cancelar', 'pix_lote', _batch::text, '{}'::jsonb);
  RETURN _b;
END $$;

/* ── Listas do painel ───────────────────────────────────────────────── */

CREATE OR REPLACE FUNCTION app_private.sub_pix_transfers_page(_env text, _filter text, _search text, _page int, _page_size int) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _ps int := least(greatest(coalesce(_page_size, 25), 1), 200); _pg int := greatest(coalesce(_page, 1), 1);
  _q text := nullif(btrim(coalesce(_search, '')), ''); _res jsonb; _day timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
BEGIN
  WITH base AS (SELECT * FROM public.sub_pix_transfers WHERE company_id = _c AND environment = _env AND created_at > now() - interval '370 days'),
  filt AS (SELECT * FROM base WHERE
      (_filter IS NULL OR _filter = 'todos'
        OR (_filter = 'aprovar' AND status = 'aguardando_aprovacao')
        OR (_filter = 'processando' AND status IN ('pronto','enviando','em_processamento'))
        OR (_filter = 'concluido' AND status = 'concluido')
        OR (_filter = 'falhou' AND status IN ('falhou','cancelado','recusado','expirado')))
      AND (_q IS NULL OR dest_key_masked ILIKE '%' || _q || '%' OR recipient_name ILIKE '%' || _q || '%' OR external_id ILIKE '%' || _q || '%' OR e2e_id ILIKE '%' || _q || '%' OR public_id = _q))
  SELECT jsonb_build_object(
    'rows', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (
      SELECT jsonb_build_object('id', t.id, 'public_id', t.public_id, 'subaccount_id', t.subaccount_id, 'amount_cents', t.amount_cents, 'fee_cents', t.fee_cents,
        'status', t.status, 'dest_type', t.dest_type, 'dest_key_masked', t.dest_key_masked, 'recipient_name', t.recipient_name, 'recipient_doc_masked', t.recipient_doc_masked,
        'description', t.description, 'failure_reason', t.failure_reason, 'e2e_id', t.e2e_id, 'external_id', t.external_id, 'origin', t.origin, 'batch_id', t.batch_id,
        'required_approvals', t.required_approvals, 'approvals_count', t.approvals_count, 'approval_expires_at', t.approval_expires_at,
        'created_by_user', t.created_by_user, 'created_by_name', (SELECT coalesce(p.full_name, 'Membro') FROM public.profiles p WHERE p.id = t.created_by_user),
        'mine', t.created_by_user = auth.uid(), 'i_decided', EXISTS (SELECT 1 FROM public.sub_pix_approvals a WHERE a.object_type = 'envio' AND a.object_id = t.id AND a.user_id = auth.uid()),
        'approvers', (SELECT coalesce(jsonb_agg(coalesce(p.full_name, 'Membro')), '[]'::jsonb) FROM public.sub_pix_approvals a LEFT JOIN public.profiles p ON p.id = a.user_id WHERE a.object_type = 'envio' AND a.object_id = t.id AND a.decision = 'aprovado'),
        'created_at', t.created_at, 'completed_at', t.completed_at) x
      FROM filt t ORDER BY t.created_at DESC OFFSET (_pg - 1) * _ps LIMIT _ps) s), '[]'::jsonb),
    'total', (SELECT count(*) FROM filt),
    'counts', jsonb_build_object('todos', (SELECT count(*) FROM base), 'aprovar', (SELECT count(*) FROM base WHERE status = 'aguardando_aprovacao'),
      'processando', (SELECT count(*) FROM base WHERE status IN ('pronto','enviando','em_processamento')), 'concluido', (SELECT count(*) FROM base WHERE status = 'concluido'),
      'falhou', (SELECT count(*) FROM base WHERE status IN ('falhou','cancelado','recusado','expirado'))),
    'hoje', jsonb_build_object('enviado_cents', (SELECT coalesce(sum(amount_cents), 0) FROM base WHERE created_at >= _day AND status = 'concluido'),
      'pedido_cents', (SELECT coalesce(sum(amount_cents), 0) FROM base WHERE created_at >= _day AND status NOT IN ('falhou','cancelado','recusado','expirado'))),
    'limites', app_private.sub_company_limits_json(_c),
    'alcadas', (SELECT jsonb_build_object('uma', approval_one_cents, 'duas', approval_two_cents) FROM public.sub_companies WHERE id = _c)
  ) INTO _res;
  RETURN _res;
END $$;
CREATE OR REPLACE FUNCTION public.sub_pix_transfers_page(_env text, _filter text, _search text, _page int, _page_size int) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_pix_transfers_page(_env, _filter, _search, _page, _page_size) $$;

CREATE OR REPLACE FUNCTION app_private.sub_pix_batches_list(_env text, _limit int) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver');
BEGIN
  RETURN coalesce((SELECT jsonb_agg(app_private.sub_pix_batch_json(b) || jsonb_build_object('uuid', b.id, 'criado_por', (SELECT coalesce(p.full_name, 'Membro') FROM public.profiles p WHERE p.id = b.created_by_user),
      'meu', b.created_by_user = auth.uid()) ORDER BY b.created_at DESC)
    FROM (SELECT * FROM public.sub_pix_batches WHERE company_id = _c AND environment = _env ORDER BY created_at DESC LIMIT least(greatest(coalesce(_limit, 50), 1), 200)) b), '[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.sub_pix_batches_list(_env text, _limit int) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_pix_batches_list(_env, _limit) $$;

/* ── Permissões ─────────────────────────────────────────────────────── */

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_required_approvals(uuid, bigint)',
    'app_private.sub_transfer_check(uuid, uuid, text, bigint)',
    'app_private.sub_transfer_release(public.sub_pix_transfers, text)',
    'app_private.sub_pix_transfer_json(public.sub_pix_transfers)',
    'app_private.sub_pix_transfer_open(uuid, text, text, uuid, uuid, jsonb, text, text, boolean, uuid, int)',
    'app_private.sub_pix_transfer_claim(uuid)',
    'app_private.sub_pix_transfer_result(text, text, text, text, text, text)',
    'app_private.sub_pix_batch_refresh(uuid)',
    'app_private.sub_pix_transfer_cancel(uuid, uuid, text)',
    'app_private.sub_pix_approvals_expire()',
    'app_private.sub_pix_batch_json(public.sub_pix_batches)',
    'app_private.sub_pix_batch_create(uuid, text, text, uuid, uuid, text, text, jsonb, text)',
    'app_private.sub_pix_batch_confirm(uuid, uuid)',
    'app_private.sub_pix_batch_materialize(uuid)',
    'app_private.sub_pix_batch_cancel(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_pix_decide(text, uuid, text, text)', 'public.sub_pix_decide(text, uuid, text, text)',
    'app_private.sub_pix_transfers_page(text, text, text, int, int)', 'public.sub_pix_transfers_page(text, text, text, int, int)',
    'app_private.sub_pix_batches_list(text, int)', 'public.sub_pix_batches_list(text, int)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;

/* Portas da chave de serviço. */
CREATE OR REPLACE FUNCTION public.sub_svc_pix_transfer_open(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _in jsonb, _idem text, _ip text)
RETURNS public.sub_pix_transfers LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_transfer_open(_company, _env, _origin, _user, _credential, _in, _idem, _ip, false, NULL, NULL) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_transfer_claim(_id uuid) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_transfer_claim(_id) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_transfer_result(_provider_id text, _status text, _e2e text, _failure text, _recipient_name text, _recipient_doc_masked text)
RETURNS public.sub_pix_transfers LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_transfer_result(_provider_id, _status, _e2e, _failure, _recipient_name, _recipient_doc_masked) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_transfer_cancel(_company uuid, _id uuid, _why text) RETURNS public.sub_pix_transfers LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_transfer_cancel(_company, _id, _why) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_approvals_expire() RETURNS int LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_approvals_expire() $$;
CREATE OR REPLACE FUNCTION public.sub_svc_transfer_json(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_pix_transfer_json(t) FROM public.sub_pix_transfers t WHERE t.id = _id $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_batch_create(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _file_name text, _file_hash text, _items jsonb, _idem text)
RETURNS public.sub_pix_batches LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_batch_create(_company, _env, _origin, _user, _credential, _file_name, _file_hash, _items, _idem) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_batch_confirm(_company uuid, _batch uuid) RETURNS public.sub_pix_batches LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_batch_confirm(_company, _batch) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_batch_cancel(_company uuid, _batch uuid) RETURNS public.sub_pix_batches LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_batch_cancel(_company, _batch) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_batch_json(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_pix_batch_json(b) FROM public.sub_pix_batches b WHERE b.id = _id $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.sub_svc_pix_transfer_open(uuid, text, text, uuid, uuid, jsonb, text, text)', 'public.sub_svc_pix_transfer_claim(uuid)',
    'public.sub_svc_pix_transfer_result(text, text, text, text, text, text)', 'public.sub_svc_pix_transfer_cancel(uuid, uuid, text)',
    'public.sub_svc_pix_approvals_expire()', 'public.sub_svc_transfer_json(uuid)',
    'public.sub_svc_pix_batch_create(uuid, text, text, uuid, uuid, text, text, jsonb, text)', 'public.sub_svc_pix_batch_confirm(uuid, uuid)',
    'public.sub_svc_pix_batch_cancel(uuid, uuid)', 'public.sub_svc_batch_json(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;
