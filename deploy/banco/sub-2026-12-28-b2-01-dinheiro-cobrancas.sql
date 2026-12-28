-- CoinPag Sub, banco 2 (dinheiro e API) — 28/12/2026 — item 2 (cobranças Pix)
-- Livro-razão, saldos, instituição parceira (Efí), eventos brutos da Efí, cobranças Pix, Pix recebidos, devoluções
-- e a caixa de saída de eventos para os webhooks dos clientes.
--
-- Por quê:
--  * O dinheiro de cada empresa e subconta precisa de um razão interno (só inserção) com saldo por balde, travado
--    linha a linha (SELECT … FOR UPDATE) e com chave de idempotência única: assim um webhook repetido, uma nova
--    tentativa da API ou duas abas abertas nunca lançam duas vezes.
--  * Modelo de conta: hoje UMA conta da Sub na Efí (linha de sub_partner_accounts com company_id nulo) guarda o
--    dinheiro de todos, e o razão diz de quem é cada centavo. A coluna company_id/subaccount_id em
--    sub_partner_accounts e partner_account_id em sub_pix_charges já deixam cada gateway (ou subconta) ter conta
--    própria na parceira no futuro, sem mudar o razão. Ver docs/sub/riscos-e-regras.md (risco de conta-bolsão).
--  * O cliente nunca escreve nestas tabelas: só lê (RLS por empresa e permissão `ver`). Escrita só por funções
--    app_private (SECURITY DEFINER) chamadas pelas edge functions com a chave de serviço, depois de conferir sessão,
--    papel, senha recente (quando move dinheiro) e idempotência.
-- Subconta: `subaccount_id uuid` sem FK; o banco 1 cria a FK para public.sub_subaccounts(id) numa migração separada.

BEGIN;

/* ── 1. Instituição parceira ───────────────────────────────────────────── */

CREATE TABLE IF NOT EXISTS public.sub_partner_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'efi' CHECK (provider IN ('efi')),
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  -- nulo = conta consolidada da própria Sub (modelo atual); preenchido = conta própria do cliente (futuro).
  company_id uuid REFERENCES public.sub_companies(id),
  subaccount_id uuid,
  pix_key_masked text CHECK (pix_key_masked IS NULL OR char_length(pix_key_masked) <= 80),
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa','pausada','encerrada')),
  webhook_registered_at timestamptz,
  webhook_checked_at timestamptz,
  webhook_last_error text CHECK (webhook_last_error IS NULL OR char_length(webhook_last_error) <= 300),
  last_token_ok_at timestamptz,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sub_partner_accounts_consolidada_uq
  ON public.sub_partner_accounts (provider, environment) WHERE company_id IS NULL AND subaccount_id IS NULL AND status = 'ativa';
ALTER TABLE public.sub_partner_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_partner_accounts FROM anon, authenticated;

-- Webhook bruto da Efí, gravado ANTES de processar. dedup_key única = o mesmo fato não é processado duas vezes.
CREATE TABLE IF NOT EXISTS public.sub_partner_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'efi',
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  kind text NOT NULL CHECK (char_length(kind) <= 40),
  dedup_key text NOT NULL UNIQUE CHECK (char_length(dedup_key) <= 240),
  payload jsonb NOT NULL,
  source_ip text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  result text CHECK (result IS NULL OR char_length(result) <= 60),
  error text CHECK (error IS NULL OR char_length(error) <= 500),
  attempts int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sub_partner_events_pending_idx ON public.sub_partner_events (received_at) WHERE processed_at IS NULL;
ALTER TABLE public.sub_partner_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_partner_events FROM anon, authenticated;

/* ── 2. Livro-razão e saldos ───────────────────────────────────────────── */

CREATE TABLE IF NOT EXISTS public.sub_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  subaccount_id uuid,                         -- nulo = conta principal da empresa
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  bucket text NOT NULL CHECK (bucket IN ('disponivel','a_liberar','bloqueado_med','bloqueado_judicial','reserva','reservado_envio')),
  amount_cents bigint NOT NULL CHECK (amount_cents <> 0 AND abs(amount_cents) <= 1000000000000),
  balance_after_cents bigint NOT NULL,
  kind text NOT NULL CHECK (kind IN (
    'pix_recebido','pix_enviado','devolucao_enviada','devolucao_recebida','tarifa','tarifa_estorno','split_credito','split_debito',
    'transferencia_interna','bloqueio_med','desbloqueio_med','devolucao_med','reserva_retida','reserva_liberada','liquidacao',
    'envio_reservado','envio_estornado','ajuste')),
  ref_type text CHECK (ref_type IS NULL OR ref_type IN ('cobranca','recebido','devolucao','envio','lote','split','med','liquidacao','ajuste','transferencia')),
  ref_id uuid,
  group_id uuid NOT NULL,
  idempotency_key text NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 8 AND 200),
  description text CHECK (description IS NULL OR char_length(description) <= 300),
  e2e_id text CHECK (e2e_id IS NULL OR char_length(e2e_id) <= 40),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_ledger_company_idx ON public.sub_ledger (company_id, environment, created_at DESC);
CREATE INDEX IF NOT EXISTS sub_ledger_sub_idx ON public.sub_ledger (company_id, subaccount_id, bucket, created_at DESC);
CREATE INDEX IF NOT EXISTS sub_ledger_ref_idx ON public.sub_ledger (ref_type, ref_id);
CREATE INDEX IF NOT EXISTS sub_ledger_group_idx ON public.sub_ledger (group_id);

CREATE TABLE IF NOT EXISTS public.sub_balances (
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  subaccount_key uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  subaccount_id uuid GENERATED ALWAYS AS (NULLIF(subaccount_key, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  bucket text NOT NULL CHECK (bucket IN ('disponivel','a_liberar','bloqueado_med','bloqueado_judicial','reserva','reservado_envio')),
  amount_cents bigint NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, subaccount_key, environment, bucket)
);

-- Razão é só inserção: nem a chave de serviço muda ou apaga linha.
CREATE OR REPLACE FUNCTION app_private.sub_ledger_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN RAISE EXCEPTION 'o livro-razão não aceita alteração nem exclusão' USING ERRCODE = '42501'; END $$;
DROP TRIGGER IF EXISTS trg_sub_ledger_immutable ON public.sub_ledger;
CREATE TRIGGER trg_sub_ledger_immutable BEFORE UPDATE OR DELETE ON public.sub_ledger FOR EACH ROW EXECUTE FUNCTION app_private.sub_ledger_immutable();

ALTER TABLE public.sub_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_balances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_ledger, public.sub_balances FROM anon, authenticated;
GRANT SELECT ON public.sub_ledger, public.sub_balances TO authenticated;
DROP POLICY IF EXISTS sub_ledger_read ON public.sub_ledger;
CREATE POLICY sub_ledger_read ON public.sub_ledger FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
DROP POLICY IF EXISTS sub_balances_read ON public.sub_balances;
CREATE POLICY sub_balances_read ON public.sub_balances FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));

/*
 * Lança UMA perna no razão. Idempotente pela chave: a mesma chave devolve o lançamento já feito e não mexe no saldo.
 * Trava a linha do saldo do balde; recusa saldo negativo ('saldo_insuficiente', P0001).
 * _subaccount nulo = conta principal da empresa.
 */
CREATE OR REPLACE FUNCTION app_private.sub_ledger_post(
  _company uuid, _subaccount uuid, _env text, _bucket text, _amount bigint, _kind text,
  _ref_type text, _ref_id uuid, _group uuid, _key text, _description text DEFAULT NULL, _e2e text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _sk uuid := coalesce(_subaccount, '00000000-0000-0000-0000-000000000000'::uuid);
  _bal bigint; _id uuid;
BEGIN
  IF _company IS NULL OR _key IS NULL OR _group IS NULL THEN RAISE EXCEPTION 'lançamento incompleto' USING ERRCODE = '22023'; END IF;
  IF _amount IS NULL OR _amount = 0 THEN RAISE EXCEPTION 'valor do lançamento inválido' USING ERRCODE = '22023'; END IF;
  SELECT id INTO _id FROM public.sub_ledger WHERE idempotency_key = _key;
  IF FOUND THEN RETURN _id; END IF;
  INSERT INTO public.sub_balances (company_id, subaccount_key, environment, bucket) VALUES (_company, _sk, _env, _bucket)
    ON CONFLICT DO NOTHING;
  SELECT amount_cents INTO _bal FROM public.sub_balances
   WHERE company_id = _company AND subaccount_key = _sk AND environment = _env AND bucket = _bucket FOR UPDATE;
  -- Outra transação pode ter lançado a mesma chave enquanto esperávamos a trava.
  SELECT id INTO _id FROM public.sub_ledger WHERE idempotency_key = _key;
  IF FOUND THEN RETURN _id; END IF;
  IF _bal + _amount < 0 THEN
    RAISE EXCEPTION 'saldo_insuficiente' USING ERRCODE = 'P0001', DETAIL = format('balde %s: saldo %s, lançamento %s', _bucket, _bal, _amount);
  END IF;
  UPDATE public.sub_balances SET amount_cents = _bal + _amount, updated_at = now()
   WHERE company_id = _company AND subaccount_key = _sk AND environment = _env AND bucket = _bucket;
  INSERT INTO public.sub_ledger (company_id, subaccount_id, environment, bucket, amount_cents, balance_after_cents, kind, ref_type, ref_id,
                                 group_id, idempotency_key, description, e2e_id, created_by)
  VALUES (_company, _subaccount, _env, _bucket, _amount, _bal + _amount, _kind, _ref_type, _ref_id, _group, _key,
          left(_description, 300), _e2e, auth.uid())
  RETURNING id INTO _id;
  RETURN _id;
END $$;

/* Move valor entre dois baldes da mesma conta (duas pernas, mesmo grupo). Chaves `<_key>:de` e `<_key>:para`. */
CREATE OR REPLACE FUNCTION app_private.sub_ledger_move(
  _company uuid, _subaccount uuid, _env text, _from text, _to text, _amount bigint, _kind text,
  _ref_type text, _ref_id uuid, _group uuid, _key text, _description text DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _amount <= 0 THEN RAISE EXCEPTION 'valor inválido' USING ERRCODE = '22023'; END IF;
  PERFORM app_private.sub_ledger_post(_company, _subaccount, _env, _from, -_amount, _kind, _ref_type, _ref_id, _group, _key || ':de', _description);
  PERFORM app_private.sub_ledger_post(_company, _subaccount, _env, _to, _amount, _kind, _ref_type, _ref_id, _group, _key || ':para', _description);
END $$;

/*
 * Tarifa da Sub por operação (centavos). Gancho: devolve 0 até o banco 1 criar a tabela de taxas e trocar esta
 * função (mesma assinatura). _op: 'pix_in', 'pix_out', 'devolucao'.
 */
CREATE OR REPLACE FUNCTION app_private.sub_fee_cents(_company uuid, _op text, _amount bigint) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT 0::bigint $$;

/* ── 3. Caixa de saída de eventos (webhooks dos clientes) ───────────────── */

CREATE TABLE IF NOT EXISTS public.sub_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('evt_' || replace(gen_random_uuid()::text, '-', '')),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  type text NOT NULL CHECK (type ~ '^[a-z_]+\.[a-z_]+$'),
  object_type text NOT NULL,
  object_id uuid,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Mesmo fato não vira dois eventos (ex.: webhook da Efí repetido).
  dedup_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_events_company_idx ON public.sub_events (company_id, environment, created_at DESC);
ALTER TABLE public.sub_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_events FROM anon, authenticated;
GRANT SELECT ON public.sub_events TO authenticated;
DROP POLICY IF EXISTS sub_events_read ON public.sub_events;
CREATE POLICY sub_events_read ON public.sub_events FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'dev') OR app_private.sub_can(company_id, 'ver'));

CREATE OR REPLACE FUNCTION app_private.sub_emit_event(_company uuid, _env text, _type text, _object_type text, _object_id uuid, _data jsonb, _dedup text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  INSERT INTO public.sub_events (company_id, environment, type, object_type, object_id, data, dedup_key)
  VALUES (_company, _env, _type, _object_type, _object_id, coalesce(_data, '{}'::jsonb), _dedup)
  ON CONFLICT (dedup_key) DO NOTHING RETURNING id INTO _id;
  RETURN _id;
END $$;

/* ── 4. Cobranças, Pix recebidos e devoluções ──────────────────────────── */

CREATE TABLE IF NOT EXISTS public.sub_pix_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('cob_' || replace(gen_random_uuid()::text, '-', '')),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  subaccount_id uuid,
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  partner_account_id uuid REFERENCES public.sub_partner_accounts(id),
  kind text NOT NULL DEFAULT 'imediata' CHECK (kind IN ('imediata','vencimento')),
  txid text NOT NULL CHECK (txid ~ '^[a-zA-Z0-9]{26,35}$'),
  external_id text CHECK (external_id IS NULL OR (char_length(external_id) BETWEEN 1 AND 64 AND external_id ~ '^[A-Za-z0-9._:-]+$')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000000),
  paid_cents bigint NOT NULL DEFAULT 0 CHECK (paid_cents >= 0),
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  fee_cents bigint NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  status text NOT NULL DEFAULT 'criando' CHECK (status IN ('criando','ativa','paga','devolvida_parcial','devolvida','expirada','cancelada','falhou')),
  expires_in_seconds int CHECK (expires_in_seconds IS NULL OR expires_in_seconds BETWEEN 60 AND 2592000),
  expires_at timestamptz,
  due_date date,
  valid_after_due_days int CHECK (valid_after_due_days IS NULL OR valid_after_due_days BETWEEN 0 AND 365),
  charges jsonb,
  debtor_name text CHECK (debtor_name IS NULL OR char_length(debtor_name) <= 200),
  debtor_doc_enc bytea,
  debtor_doc_masked text,
  payer_message text CHECK (payer_message IS NULL OR char_length(payer_message) <= 140),
  extra_info jsonb,
  copy_paste text CHECK (copy_paste IS NULL OR char_length(copy_paste) <= 512),
  loc_id bigint,
  split_rule_id uuid,
  split_revision int,
  split_applied jsonb,
  metadata jsonb CHECK (metadata IS NULL OR pg_column_size(metadata) <= 4096),
  origin text NOT NULL CHECK (origin IN ('painel','api')),
  created_by_user uuid,
  created_by_credential uuid,
  e2e_id text,
  payer_name text,
  payer_doc_masked text,
  payer_bank text,
  paid_at timestamptz,
  provider_error text CHECK (provider_error IS NULL OR char_length(provider_error) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sub_pix_charges_actor_chk CHECK (created_by_user IS NOT NULL OR created_by_credential IS NOT NULL),
  CONSTRAINT sub_pix_charges_due_chk CHECK (kind = 'imediata' OR due_date IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_charges_txid_uq ON public.sub_pix_charges (environment, txid);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_charges_ext_uq ON public.sub_pix_charges (company_id, environment, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sub_pix_charges_list_idx ON public.sub_pix_charges (company_id, environment, created_at DESC);
CREATE INDEX IF NOT EXISTS sub_pix_charges_open_idx ON public.sub_pix_charges (environment, expires_at) WHERE status IN ('criando','ativa');

CREATE TABLE IF NOT EXISTS public.sub_pix_received (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  e2e_id text NOT NULL CHECK (char_length(e2e_id) BETWEEN 20 AND 40),
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  charge_id uuid REFERENCES public.sub_pix_charges(id),
  -- nulo = Pix sem cobrança na conta consolidada: ninguém é dono até a equipe resolver (não credita ninguém).
  company_id uuid REFERENCES public.sub_companies(id),
  subaccount_id uuid,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  provider_fee_cents bigint,
  payer_name text,
  payer_doc_masked text,
  payer_bank text,
  payer_info text,
  paid_at timestamptz,
  status text NOT NULL DEFAULT 'creditado' CHECK (status IN ('creditado','devolvido_parcial','devolvido','em_med','sem_dono')),
  partner_event_id uuid REFERENCES public.sub_partner_events(id),
  ledger_group_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sub_pix_received_refund_chk CHECK (refunded_cents <= amount_cents)
);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_received_e2e_uq ON public.sub_pix_received (environment, e2e_id);
CREATE INDEX IF NOT EXISTS sub_pix_received_company_idx ON public.sub_pix_received (company_id, environment, created_at DESC);
CREATE INDEX IF NOT EXISTS sub_pix_received_charge_idx ON public.sub_pix_received (charge_id);

CREATE TABLE IF NOT EXISTS public.sub_pix_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('dev_' || replace(gen_random_uuid()::text, '-', '')),
  -- id mandado à Efí (`PUT /v2/pix/:e2eId/devolucao/:id`): o UUID sem hífens, estável entre tentativas.
  provider_refund_id text NOT NULL UNIQUE,
  received_id uuid NOT NULL REFERENCES public.sub_pix_received(id),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  subaccount_id uuid,
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 60),
  description text CHECK (description IS NULL OR char_length(description) <= 140),
  origin text NOT NULL CHECK (origin IN ('painel','api','med')),
  status text NOT NULL DEFAULT 'em_processamento' CHECK (status IN ('em_processamento','devolvida','nao_realizada')),
  rtr_id text,
  failure_reason text CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 300),
  requested_by_user uuid,
  requested_by_credential uuid,
  idempotency_key text,
  ledger_group_id uuid NOT NULL,
  sent_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sub_pix_refunds_idem_uq ON public.sub_pix_refunds (company_id, environment, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS sub_pix_refunds_received_idx ON public.sub_pix_refunds (received_id);
CREATE INDEX IF NOT EXISTS sub_pix_refunds_open_idx ON public.sub_pix_refunds (environment, created_at) WHERE status = 'em_processamento';

ALTER TABLE public.sub_pix_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_pix_received ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_pix_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_pix_charges, public.sub_pix_received, public.sub_pix_refunds FROM anon, authenticated;
-- Leitura por coluna: o documento cifrado do devedor não sai para o navegador.
GRANT SELECT (id, public_id, company_id, subaccount_id, environment, kind, txid, external_id, amount_cents, paid_cents, refunded_cents, fee_cents,
              status, expires_in_seconds, expires_at, due_date, valid_after_due_days, charges, debtor_name, debtor_doc_masked, payer_message,
              extra_info, copy_paste, split_rule_id, split_revision, split_applied, metadata, origin, created_by_user, created_by_credential,
              e2e_id, payer_name, payer_doc_masked, payer_bank, paid_at, provider_error, created_at, updated_at)
  ON public.sub_pix_charges TO authenticated;
GRANT SELECT ON public.sub_pix_received, public.sub_pix_refunds TO authenticated;
DROP POLICY IF EXISTS sub_pix_charges_read ON public.sub_pix_charges;
CREATE POLICY sub_pix_charges_read ON public.sub_pix_charges FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
DROP POLICY IF EXISTS sub_pix_received_read ON public.sub_pix_received;
CREATE POLICY sub_pix_received_read ON public.sub_pix_received FOR SELECT TO authenticated USING (company_id IS NOT NULL AND app_private.sub_can(company_id, 'ver'));
DROP POLICY IF EXISTS sub_pix_refunds_read ON public.sub_pix_refunds;
CREATE POLICY sub_pix_refunds_read ON public.sub_pix_refunds FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));

DROP TRIGGER IF EXISTS trg_sub_pix_charges_touch ON public.sub_pix_charges;
CREATE TRIGGER trg_sub_pix_charges_touch BEFORE UPDATE ON public.sub_pix_charges FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
DROP TRIGGER IF EXISTS trg_sub_pix_received_touch ON public.sub_pix_received;
CREATE TRIGGER trg_sub_pix_received_touch BEFORE UPDATE ON public.sub_pix_received FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
DROP TRIGGER IF EXISTS trg_sub_pix_refunds_touch ON public.sub_pix_refunds;
CREATE TRIGGER trg_sub_pix_refunds_touch BEFORE UPDATE ON public.sub_pix_refunds FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
DROP TRIGGER IF EXISTS trg_sub_partner_accounts_touch ON public.sub_partner_accounts;
CREATE TRIGGER trg_sub_partner_accounts_touch BEFORE UPDATE ON public.sub_partner_accounts FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();

-- Valor, txid, dono e ambiente de uma cobrança não mudam depois de criada; situação só anda para frente.
CREATE OR REPLACE FUNCTION app_private.sub_pix_charges_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.amount_cents <> OLD.amount_cents OR NEW.txid <> OLD.txid OR NEW.company_id <> OLD.company_id OR NEW.environment <> OLD.environment
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'cobrança não pode mudar valor, txid, dono ou ambiente' USING ERRCODE = '42501';
  END IF;
  -- Pix que chega (cobrança vencida, cancelada ao mesmo tempo ou que deu erro ambíguo ao criar) é dinheiro recebido: vira 'paga'.
  IF OLD.status IN ('expirada','cancelada','falhou','devolvida') AND NEW.status <> OLD.status
     AND NOT (OLD.status IN ('expirada','cancelada','falhou') AND NEW.status = 'paga') THEN
    RAISE EXCEPTION 'situação final da cobrança não muda' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_pix_charges_guard ON public.sub_pix_charges;
CREATE TRIGGER trg_sub_pix_charges_guard BEFORE UPDATE ON public.sub_pix_charges FOR EACH ROW EXECUTE FUNCTION app_private.sub_pix_charges_guard();

/* ── 5. Funções da cobrança (chamadas pelas edge functions com a chave de serviço) ─ */

/* Contexto do membro logado para as edge functions: empresa, situação e se pode operar no ambiente. */
CREATE OR REPLACE FUNCTION app_private.sub_money_context(_perm text, _env text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid; _co record; _m record;
BEGIN
  _c := app_private.sub_require(_perm);
  SELECT id, status, approval_one_cents, approval_two_cents, account_mode INTO _co FROM public.sub_companies WHERE id = _c;
  SELECT role, approval_limit_cents, is_owner, id AS member_id INTO _m FROM public.sub_company_members
   WHERE company_id = _c AND user_id = auth.uid() AND status = 'ativo' ORDER BY joined_at LIMIT 1;
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido' USING ERRCODE = '22023'; END IF;
  IF _env = 'producao' AND _co.status <> 'ativa' THEN
    RAISE EXCEPTION 'empresa_nao_aprovada' USING ERRCODE = '42501', HINT = 'A conta só opera em produção depois da aprovação do cadastro.';
  END IF;
  RETURN jsonb_build_object('company_id', _c, 'user_id', auth.uid(), 'member_id', _m.member_id, 'role', _m.role, 'is_owner', _m.is_owner,
    'approval_limit_cents', _m.approval_limit_cents, 'company_status', _co.status, 'approval_one_cents', _co.approval_one_cents,
    'approval_two_cents', _co.approval_two_cents, 'account_mode', _co.account_mode);
END $$;

CREATE OR REPLACE FUNCTION public.sub_money_context(_perm text, _env text) RETURNS jsonb
LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_money_context(_perm, _env) $$;
REVOKE ALL ON FUNCTION public.sub_money_context(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sub_money_context(text, text) TO authenticated;

/* Subconta pertence à empresa e está ativa? (sem tabela de subcontas ainda: só aceita nulo). */
CREATE OR REPLACE FUNCTION app_private.sub_subaccount_ok(_company uuid, _sub uuid, _env text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _ok boolean;
BEGIN
  IF _sub IS NULL THEN RETURN true; END IF;
  IF to_regclass('public.sub_subaccounts') IS NULL THEN RETURN false; END IF;
  EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sub_subaccounts WHERE id = $1 AND company_id = $2 AND status = ''ativa'')'
    INTO _ok USING _sub, _company;
  RETURN coalesce(_ok, false);
END $$;

/*
 * Cria a linha da cobrança ANTES de chamar a Efí (situação 'criando'). Quem chama já conferiu a empresa e a
 * permissão (sub_money_context ou a credencial da API). _in: amount_cents, txid, kind, subaccount_id, external_id,
 * expires_in_seconds, due_date, valid_after_due_days, charges, debtor_name, debtor_doc, payer_message, extra_info,
 * split_rule_id, metadata.
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_charge_open(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _in jsonb)
RETURNS public.sub_pix_charges LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.sub_pix_charges; _sub uuid := nullif(_in->>'subaccount_id','')::uuid; _doc text := regexp_replace(coalesce(_in->>'debtor_doc',''), '\D', '', 'g');
  _pa uuid; _st text;
BEGIN
  SELECT status INTO _st FROM public.sub_companies WHERE id = _company;
  IF _st IS NULL THEN RAISE EXCEPTION 'empresa inexistente' USING ERRCODE = '42501'; END IF;
  IF _env = 'producao' AND _st <> 'ativa' THEN RAISE EXCEPTION 'empresa_nao_aprovada' USING ERRCODE = '42501'; END IF;
  IF _st IN ('bloqueada','encerrada') THEN RAISE EXCEPTION 'conta_bloqueada' USING ERRCODE = '42501'; END IF;
  IF NOT app_private.sub_subaccount_ok(_company, _sub, _env) THEN RAISE EXCEPTION 'subconta_invalida' USING ERRCODE = '22023'; END IF;
  IF _doc <> '' AND NOT app_private.sub_valid_doc(_doc) THEN RAISE EXCEPTION 'documento_invalido' USING ERRCODE = '22023'; END IF;
  IF _in->>'external_id' IS NOT NULL AND EXISTS (SELECT 1 FROM public.sub_pix_charges WHERE company_id = _company AND environment = _env AND external_id = _in->>'external_id') THEN
    RAISE EXCEPTION 'id_externo_repetido' USING ERRCODE = '23505';
  END IF;
  SELECT id INTO _pa FROM public.sub_partner_accounts
   WHERE provider = 'efi' AND environment = _env AND status = 'ativa' AND (company_id = _company OR company_id IS NULL)
   ORDER BY (company_id IS NULL) LIMIT 1;
  INSERT INTO public.sub_pix_charges (company_id, subaccount_id, environment, partner_account_id, kind, txid, external_id, amount_cents,
    expires_in_seconds, expires_at, due_date, valid_after_due_days, charges, debtor_name, debtor_doc_enc, debtor_doc_masked, payer_message,
    extra_info, split_rule_id, metadata, origin, created_by_user, created_by_credential)
  VALUES (_company, _sub, _env, _pa, coalesce(_in->>'kind','imediata'), _in->>'txid', _in->>'external_id', (_in->>'amount_cents')::bigint,
    CASE WHEN coalesce(_in->>'kind','imediata') = 'imediata' THEN coalesce((_in->>'expires_in_seconds')::int, 3600) END,
    CASE WHEN coalesce(_in->>'kind','imediata') = 'imediata' THEN now() + make_interval(secs => coalesce((_in->>'expires_in_seconds')::int, 3600)) END,
    (_in->>'due_date')::date, (_in->>'valid_after_due_days')::int, _in->'charges', nullif(_in->>'debtor_name',''),
    app_private.sub_encrypt(nullif(_doc,'')),
    CASE WHEN length(_doc) = 11 THEN '***.' || substr(_doc,4,3) || '.' || substr(_doc,7,3) || '-**'
         WHEN length(_doc) = 14 THEN '**.' || substr(_doc,3,3) || '.' || substr(_doc,6,3) || '/' || substr(_doc,9,4) || '-**' END,
    nullif(_in->>'payer_message',''), _in->'extra_info', nullif(_in->>'split_rule_id','')::uuid, _in->'metadata', _origin, _user, _credential)
  RETURNING * INTO _row;
  PERFORM app_private.sub_audit(_company, 'pix_cobranca_criar', 'pix_cobranca', _row.id::text,
    jsonb_build_object('valor', _row.amount_cents, 'ambiente', _env, 'origem', _origin, 'credencial', _credential));
  RETURN _row;
END $$;

/* Resposta da Efí (ou do simulador do ambiente de teste) chegou: cobrança ativa, ou falhou. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_charge_activated(_id uuid, _ok boolean, _copy_paste text, _loc_id bigint, _error text)
RETURNS public.sub_pix_charges LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.sub_pix_charges;
BEGIN
  UPDATE public.sub_pix_charges SET
    status = CASE WHEN _ok THEN 'ativa' ELSE 'falhou' END,
    copy_paste = CASE WHEN _ok THEN _copy_paste ELSE copy_paste END,
    loc_id = CASE WHEN _ok THEN _loc_id ELSE loc_id END,
    provider_error = CASE WHEN _ok THEN NULL ELSE left(_error, 300) END
  WHERE id = _id AND status = 'criando' RETURNING * INTO _row;
  IF NOT FOUND THEN SELECT * INTO _row FROM public.sub_pix_charges WHERE id = _id; RETURN _row; END IF;
  IF _ok THEN
    PERFORM app_private.sub_emit_event(_row.company_id, _row.environment, 'cobranca.criada', 'cobranca', _row.id,
      app_private.sub_pix_charge_json(_row), 'cobranca.criada:' || _row.id);
  END IF;
  RETURN _row;
END $$;

/* Formato público da cobrança (o mesmo da API e dos webhooks). */
CREATE OR REPLACE FUNCTION app_private.sub_pix_charge_json(_c public.sub_pix_charges) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'id', _c.public_id, 'txid', _c.txid, 'tipo', _c.kind, 'status', _c.status, 'valor', _c.amount_cents, 'valor_pago', NULLIF(_c.paid_cents, 0),
    'valor_devolvido', NULLIF(_c.refunded_cents, 0), 'tarifa', NULLIF(_c.fee_cents, 0), 'subconta_id', _c.subaccount_id, 'id_externo', _c.external_id,
    'pix_copia_e_cola', _c.copy_paste, 'expira_em', _c.expires_at, 'vencimento', _c.due_date, 'criada_em', _c.created_at, 'paga_em', _c.paid_at,
    'e2e_id', _c.e2e_id, 'pagador', CASE WHEN _c.payer_name IS NOT NULL OR _c.payer_doc_masked IS NOT NULL THEN
      jsonb_build_object('nome', _c.payer_name, 'documento', _c.payer_doc_masked) END,
    'devedor', CASE WHEN _c.debtor_name IS NOT NULL THEN jsonb_build_object('nome', _c.debtor_name, 'documento', _c.debtor_doc_masked) END,
    'mensagem_pagador', _c.payer_message, 'metadados', _c.metadata, 'ambiente', _c.environment))
$$;

/*
 * Pix recebido (webhook da Efí já CONFERIDO na API, ou o simulador do ambiente de teste). Idempotente pelo e2e:
 * o mesmo Pix nunca credita duas vezes. Credita o valor recebido no disponível da subconta (ou conta principal),
 * desconta a tarifa da Sub, roda o split do banco 1 quando a cobrança tem regra e emite os eventos.
 * Pix sem cobrança conhecida fica 'sem_dono' (não credita ninguém) para a equipe resolver.
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_receive(_env text, _e2e text, _txid text, _amount bigint, _payer jsonb, _paid_at timestamptz, _event uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.sub_pix_charges; _r public.sub_pix_received; _g uuid := gen_random_uuid(); _fee bigint; _rid uuid;
BEGIN
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'valor inválido' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _r FROM public.sub_pix_received WHERE environment = _env AND e2e_id = _e2e;
  IF FOUND THEN RETURN jsonb_build_object('result', 'repetido', 'received_id', _r.id); END IF;

  IF _txid IS NOT NULL THEN
    SELECT * INTO _c FROM public.sub_pix_charges WHERE environment = _env AND txid = _txid FOR UPDATE;
  END IF;

  IF _c.id IS NULL THEN
    INSERT INTO public.sub_pix_received (e2e_id, environment, amount_cents, payer_name, payer_doc_masked, payer_bank, payer_info, paid_at, status, partner_event_id)
    VALUES (_e2e, _env, _amount, _payer->>'nome', _payer->>'documento', _payer->>'banco', left(_payer->>'info', 140), _paid_at, 'sem_dono', _event)
    ON CONFLICT (environment, e2e_id) DO NOTHING RETURNING id INTO _rid;
    RETURN jsonb_build_object('result', 'sem_dono', 'received_id', _rid);
  END IF;

  INSERT INTO public.sub_pix_received (e2e_id, environment, charge_id, company_id, subaccount_id, amount_cents, payer_name, payer_doc_masked,
    payer_bank, payer_info, paid_at, status, partner_event_id, ledger_group_id)
  VALUES (_e2e, _env, _c.id, _c.company_id, _c.subaccount_id, _amount, _payer->>'nome', _payer->>'documento', _payer->>'banco',
    left(_payer->>'info', 140), _paid_at, 'creditado', _event, _g)
  ON CONFLICT (environment, e2e_id) DO NOTHING RETURNING * INTO _r;
  IF _r.id IS NULL THEN RETURN jsonb_build_object('result', 'repetido'); END IF;

  PERFORM app_private.sub_ledger_post(_c.company_id, _c.subaccount_id, _env, 'disponivel', _amount, 'pix_recebido', 'recebido', _r.id, _g,
    'pix_in:' || _env || ':' || _e2e, coalesce('Pix de ' || (_payer->>'nome'), 'Pix recebido'), _e2e);
  _fee := least(greatest(coalesce(app_private.sub_fee_cents(_c.company_id, 'pix_in', _amount), 0), 0), _amount);
  IF _fee > 0 THEN
    PERFORM app_private.sub_ledger_post(_c.company_id, _c.subaccount_id, _env, 'disponivel', -_fee, 'tarifa', 'recebido', _r.id, _g,
      'pix_in_fee:' || _env || ':' || _e2e, 'Tarifa do Pix recebido', _e2e);
  END IF;

  UPDATE public.sub_pix_charges SET status = 'paga', paid_cents = paid_cents + _amount, fee_cents = fee_cents + _fee,
    e2e_id = coalesce(e2e_id, _e2e), payer_name = coalesce(payer_name, _payer->>'nome'), payer_doc_masked = coalesce(payer_doc_masked, _payer->>'documento'),
    payer_bank = coalesce(payer_bank, _payer->>'banco'), paid_at = coalesce(paid_at, _paid_at, now())
   WHERE id = _c.id RETURNING * INTO _c;

  -- Split e liquidação são do banco 1: rodam aqui, na mesma transação, se as funções existirem.
  IF _c.split_rule_id IS NOT NULL AND to_regprocedure('app_private.sub_split_on_received(uuid)') IS NOT NULL THEN
    EXECUTE 'SELECT app_private.sub_split_on_received($1)' USING _r.id;
  END IF;
  IF to_regprocedure('app_private.sub_settlement_on_received(uuid)') IS NOT NULL THEN
    EXECUTE 'SELECT app_private.sub_settlement_on_received($1)' USING _r.id;
  END IF;

  PERFORM app_private.sub_emit_event(_c.company_id, _env, 'cobranca.paga', 'cobranca', _c.id, app_private.sub_pix_charge_json(_c), 'cobranca.paga:' || _e2e);
  PERFORM app_private.sub_emit_event(_c.company_id, _env, 'pix.recebido', 'recebido', _r.id, jsonb_strip_nulls(jsonb_build_object(
    'e2e_id', _e2e, 'valor', _amount, 'tarifa', NULLIF(_fee, 0), 'cobranca_id', _c.public_id, 'txid', _c.txid, 'subconta_id', _c.subaccount_id,
    'id_externo', _c.external_id, 'horario', _paid_at, 'pagador', jsonb_build_object('nome', _payer->>'nome', 'documento', _payer->>'documento'))),
    'pix.recebido:' || _e2e);
  RETURN jsonb_build_object('result', 'creditado', 'received_id', _r.id, 'charge_id', _c.id, 'company_id', _c.company_id, 'fee', _fee);
END $$;

/* Cobrança cancelada (a pedido) ou vencida (varredura). Nunca mexe em cobrança já paga. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_charge_close(_id uuid, _status text) RETURNS public.sub_pix_charges
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.sub_pix_charges;
BEGIN
  IF _status NOT IN ('cancelada','expirada') THEN RAISE EXCEPTION 'situação inválida' USING ERRCODE = '22023'; END IF;
  UPDATE public.sub_pix_charges SET status = _status WHERE id = _id AND status IN ('ativa','criando') RETURNING * INTO _row;
  IF NOT FOUND THEN SELECT * INTO _row FROM public.sub_pix_charges WHERE id = _id; RETURN _row; END IF;
  IF _status = 'cancelada' THEN
    PERFORM app_private.sub_audit(_row.company_id, 'pix_cobranca_cancelar', 'pix_cobranca', _row.id::text, jsonb_build_object('valor', _row.amount_cents));
  END IF;
  PERFORM app_private.sub_emit_event(_row.company_id, _row.environment, 'cobranca.' || _status, 'cobranca', _row.id,
    app_private.sub_pix_charge_json(_row), 'cobranca.' || _status || ':' || _row.id);
  RETURN _row;
END $$;

/* Imediatas vencidas há mais de 2 min viram 'expirada' (a Efí não aceita mais pagamento). Rodada pela varredura. */
CREATE OR REPLACE FUNCTION app_private.sub_pix_charges_expire(_limit int DEFAULT 500) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n int := 0; _id uuid;
BEGIN
  FOR _id IN SELECT id FROM public.sub_pix_charges WHERE status = 'ativa' AND kind = 'imediata' AND expires_at < now() - interval '2 minutes'
              ORDER BY expires_at LIMIT _limit LOOP
    PERFORM app_private.sub_pix_charge_close(_id, 'expirada'); _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;

/*
 * Pedido de devolução: confere o que ainda pode ser devolvido (valor recebido − devolvido − em processamento),
 * o prazo de 90 dias e DEBITA o razão antes de chamar a Efí (se a Efí recusar, sub_pix_refund_result estorna).
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_refund_open(_company uuid, _env text, _e2e text, _amount bigint, _reason text, _description text,
  _origin text, _user uuid, _credential uuid, _idem text) RETURNS public.sub_pix_refunds
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.sub_pix_received; _d public.sub_pix_refunds; _pending bigint; _id uuid := gen_random_uuid(); _g uuid := gen_random_uuid();
BEGIN
  IF _idem IS NOT NULL THEN
    SELECT * INTO _d FROM public.sub_pix_refunds WHERE company_id = _company AND environment = _env AND idempotency_key = _idem;
    IF FOUND THEN RETURN _d; END IF;
  END IF;
  SELECT * INTO _r FROM public.sub_pix_received WHERE environment = _env AND e2e_id = _e2e AND company_id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _r.status = 'em_med' THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = 'P0001', HINT = 'Pix em MED: a devolução sai pela decisão da infração.'; END IF;
  IF _r.paid_at IS NOT NULL AND _r.paid_at < now() - interval '90 days' THEN RAISE EXCEPTION 'prazo_de_devolucao_expirado' USING ERRCODE = 'P0001'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'valor inválido' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(sum(amount_cents), 0) INTO _pending FROM public.sub_pix_refunds WHERE received_id = _r.id AND status = 'em_processamento';
  IF _amount > _r.amount_cents - _r.refunded_cents - _pending THEN RAISE EXCEPTION 'valor_acima_do_devolvivel' USING ERRCODE = 'P0001'; END IF;

  INSERT INTO public.sub_pix_refunds (id, provider_refund_id, received_id, company_id, subaccount_id, environment, amount_cents, reason, description,
    origin, requested_by_user, requested_by_credential, idempotency_key, ledger_group_id)
  VALUES (_id, replace(_id::text, '-', ''), _r.id, _company, _r.subaccount_id, _env, _amount, left(coalesce(_reason, 'solicitada'), 60),
    left(_description, 140), _origin, _user, _credential, _idem, _g)
  RETURNING * INTO _d;
  -- Sem saldo disponível, a devolução não sai (saldo_insuficiente desfaz tudo).
  PERFORM app_private.sub_ledger_post(_company, _r.subaccount_id, _env, 'disponivel', -_amount, 'devolucao_enviada', 'devolucao', _id, _g,
    'refund:' || _id, 'Devolução de Pix', _e2e);
  PERFORM app_private.sub_audit(_company, 'pix_devolucao_pedir', 'pix_devolucao', _id::text,
    jsonb_build_object('valor', _amount, 'e2e', _e2e, 'origem', _origin, 'credencial', _credential));
  PERFORM app_private.sub_emit_event(_company, _env, 'devolucao.solicitada', 'devolucao', _id, app_private.sub_pix_refund_json(_d), 'devolucao.solicitada:' || _id);
  RETURN _d;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_pix_refund_json(_d public.sub_pix_refunds) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('id', _d.public_id, 'valor', _d.amount_cents, 'status', _d.status, 'motivo', _d.reason,
    'descricao', _d.description, 'e2e_id', (SELECT e2e_id FROM public.sub_pix_received WHERE id = _d.received_id), 'rtr_id', _d.rtr_id,
    'motivo_falha', _d.failure_reason, 'subconta_id', _d.subaccount_id, 'criada_em', _d.created_at, 'concluida_em', _d.settled_at, 'ambiente', _d.environment))
$$;

/*
 * Resultado da devolução (resposta da Efí, webhook conferido ou varredura). 'devolvida' fecha; 'nao_realizada'
 * estorna o débito no razão; 'em_processamento' só marca o envio. Idempotente: estado final não muda.
 */
CREATE OR REPLACE FUNCTION app_private.sub_pix_refund_result(_provider_id text, _status text, _rtr text, _failure text)
RETURNS public.sub_pix_refunds LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.sub_pix_refunds; _r public.sub_pix_received; _c public.sub_pix_charges;
BEGIN
  SELECT * INTO _d FROM public.sub_pix_refunds WHERE provider_refund_id = _provider_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _d.status <> 'em_processamento' THEN RETURN _d; END IF;
  IF _status = 'em_processamento' THEN
    UPDATE public.sub_pix_refunds SET sent_at = coalesce(sent_at, now()), rtr_id = coalesce(_rtr, rtr_id) WHERE id = _d.id RETURNING * INTO _d;
    RETURN _d;
  END IF;
  IF _status = 'devolvida' THEN
    UPDATE public.sub_pix_refunds SET status = 'devolvida', rtr_id = coalesce(_rtr, rtr_id), settled_at = now(), sent_at = coalesce(sent_at, now())
     WHERE id = _d.id RETURNING * INTO _d;
    UPDATE public.sub_pix_received SET refunded_cents = refunded_cents + _d.amount_cents,
      status = CASE WHEN refunded_cents + _d.amount_cents >= amount_cents THEN 'devolvido' ELSE 'devolvido_parcial' END
     WHERE id = _d.received_id RETURNING * INTO _r;
    IF _r.charge_id IS NOT NULL THEN
      UPDATE public.sub_pix_charges SET refunded_cents = refunded_cents + _d.amount_cents,
        status = CASE WHEN refunded_cents + _d.amount_cents >= paid_cents THEN 'devolvida' ELSE 'devolvida_parcial' END
       WHERE id = _r.charge_id RETURNING * INTO _c;
    END IF;
    PERFORM app_private.sub_emit_event(_d.company_id, _d.environment, 'devolucao.concluida', 'devolucao', _d.id, app_private.sub_pix_refund_json(_d), 'devolucao.concluida:' || _d.id);
    RETURN _d;
  END IF;
  IF _status = 'nao_realizada' THEN
    UPDATE public.sub_pix_refunds SET status = 'nao_realizada', failure_reason = left(coalesce(_failure, 'Recusada pela instituição parceira'), 300), settled_at = now()
     WHERE id = _d.id RETURNING * INTO _d;
    PERFORM app_private.sub_ledger_post(_d.company_id, _d.subaccount_id, _d.environment, 'disponivel', _d.amount_cents, 'ajuste', 'devolucao', _d.id,
      _d.ledger_group_id, 'refund_reversal:' || _d.id, 'Devolução não realizada: valor de volta ao saldo');
    PERFORM app_private.sub_emit_event(_d.company_id, _d.environment, 'devolucao.falhou', 'devolucao', _d.id, app_private.sub_pix_refund_json(_d), 'devolucao.falhou:' || _d.id);
    RETURN _d;
  END IF;
  RAISE EXCEPTION 'situação inválida' USING ERRCODE = '22023';
END $$;

/* Evento bruto da Efí: grava uma vez (dedup) e devolve se é novo. */
CREATE OR REPLACE FUNCTION app_private.sub_partner_event_store(_env text, _kind text, _dedup text, _payload jsonb, _ip text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _done timestamptz;
BEGIN
  INSERT INTO public.sub_partner_events (environment, kind, dedup_key, payload, source_ip) VALUES (_env, _kind, _dedup, _payload, _ip)
  ON CONFLICT (dedup_key) DO NOTHING RETURNING id INTO _id;
  IF _id IS NOT NULL THEN RETURN jsonb_build_object('id', _id, 'new', true); END IF;
  SELECT id, processed_at INTO _id, _done FROM public.sub_partner_events WHERE dedup_key = _dedup;
  RETURN jsonb_build_object('id', _id, 'new', false, 'processed', _done IS NOT NULL);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_partner_event_done(_id uuid, _result text, _error text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.sub_partner_events SET processed_at = CASE WHEN _error IS NULL THEN now() END, result = left(_result, 60),
    error = left(_error, 500), attempts = attempts + 1 WHERE id = _id;
$$;

/* ── 6. Listas do painel (cliente lê, com RLS e permissão `ver`) ─────────── */

CREATE OR REPLACE FUNCTION app_private.sub_pix_charges_page(_env text, _from timestamptz, _to timestamptz, _status text, _kind text,
  _subaccount text, _search text, _page int, _page_size int) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _ps int := least(greatest(coalesce(_page_size, 25), 1), 200);
  _pg int := greatest(coalesce(_page, 1), 1); _q text := nullif(btrim(coalesce(_search, '')), ''); _res jsonb;
BEGIN
  IF (_to - _from) > interval '370 days' THEN RAISE EXCEPTION 'intervalo de datas muito grande' USING ERRCODE = '22023'; END IF;
  WITH base AS (
    SELECT * FROM public.sub_pix_charges
     WHERE company_id = _c AND environment = _env AND created_at >= _from AND created_at <= _to AND status <> 'criando'
       AND (_kind IS NULL OR _kind = 'todas' OR kind = _kind)
       AND (_subaccount IS NULL OR _subaccount = 'todas' OR (_subaccount = 'principal' AND subaccount_id IS NULL) OR subaccount_id::text = _subaccount)
  ), filt AS (
    SELECT * FROM base WHERE
      (_status IS NULL OR _status = 'todas' OR status = _status OR (_status = 'devolvida' AND status IN ('devolvida','devolvida_parcial'))
        OR (_status = 'expirada' AND status IN ('expirada','cancelada','falhou')))
      AND (_q IS NULL OR txid ILIKE '%' || _q || '%' OR external_id ILIKE '%' || _q || '%' OR payer_name ILIKE '%' || _q || '%'
        OR e2e_id ILIKE '%' || _q || '%' OR public_id = _q OR debtor_name ILIKE '%' || _q || '%')
  )
  SELECT jsonb_build_object(
    'rows', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (
       SELECT jsonb_build_object('id', id, 'public_id', public_id, 'txid', txid, 'external_id', external_id, 'subaccount_id', subaccount_id, 'kind', kind,
         'amount_cents', amount_cents, 'paid_cents', paid_cents, 'refunded_cents', refunded_cents, 'fee_cents', fee_cents, 'status', status,
         'created_at', created_at, 'expires_at', expires_at, 'due_date', due_date, 'paid_at', paid_at, 'payer_name', payer_name,
         'payer_doc_masked', payer_doc_masked, 'payer_bank', payer_bank, 'e2e_id', e2e_id, 'payer_message', payer_message,
         'split', split_rule_id IS NOT NULL, 'origin', origin, 'copy_paste', CASE WHEN status = 'ativa' THEN copy_paste END) x
       FROM filt ORDER BY created_at DESC OFFSET (_pg - 1) * _ps LIMIT _ps) s), '[]'::jsonb),
    'total', (SELECT count(*) FROM filt),
    'all', (SELECT count(*) FROM base),
    'counts', jsonb_build_object('todas', (SELECT count(*) FROM base), 'ativa', (SELECT count(*) FROM base WHERE status = 'ativa'),
      'paga', (SELECT count(*) FROM base WHERE status = 'paga'), 'devolvida', (SELECT count(*) FROM base WHERE status IN ('devolvida','devolvida_parcial')),
      'expirada', (SELECT count(*) FROM base WHERE status IN ('expirada','cancelada','falhou'))),
    'resumo', jsonb_build_object('criadas', (SELECT count(*) FROM base),
      'pagas', (SELECT count(*) FROM base WHERE paid_cents > 0),
      'recebido_cents', (SELECT coalesce(sum(paid_cents), 0) FROM base))
  ) INTO _res;
  RETURN _res;
END $$;

CREATE OR REPLACE FUNCTION public.sub_pix_charges_page(_env text, _from timestamptz, _to timestamptz, _status text, _kind text,
  _subaccount text, _search text, _page int, _page_size int) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_pix_charges_page(_env, _from, _to, _status, _kind, _subaccount, _search, _page, _page_size) $$;
REVOKE ALL ON FUNCTION public.sub_pix_charges_page(text, timestamptz, timestamptz, text, text, text, text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sub_pix_charges_page(text, timestamptz, timestamptz, text, text, text, text, int, int) TO authenticated;

/* ── 7. Permissões das funções internas ────────────────────────────────── */

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_ledger_post(uuid, uuid, text, text, bigint, text, text, uuid, uuid, text, text, text)',
    'app_private.sub_ledger_move(uuid, uuid, text, text, text, bigint, text, text, uuid, uuid, text, text)',
    'app_private.sub_fee_cents(uuid, text, bigint)',
    'app_private.sub_emit_event(uuid, text, text, text, uuid, jsonb, text)',
    'app_private.sub_subaccount_ok(uuid, uuid, text)',
    'app_private.sub_pix_charge_open(uuid, text, text, uuid, uuid, jsonb)',
    'app_private.sub_pix_charge_activated(uuid, boolean, text, bigint, text)',
    'app_private.sub_pix_charge_json(public.sub_pix_charges)',
    'app_private.sub_pix_receive(text, text, text, bigint, jsonb, timestamptz, uuid)',
    'app_private.sub_pix_charge_close(uuid, text)',
    'app_private.sub_pix_charges_expire(int)',
    'app_private.sub_pix_refund_open(uuid, text, text, bigint, text, text, text, uuid, uuid, text)',
    'app_private.sub_pix_refund_json(public.sub_pix_refunds)',
    'app_private.sub_pix_refund_result(text, text, text, text)',
    'app_private.sub_partner_event_store(text, text, text, jsonb, text)',
    'app_private.sub_partner_event_done(uuid, text, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION app_private.sub_money_context(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_money_context(text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.sub_pix_charges_page(text, timestamptz, timestamptz, text, text, text, text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_pix_charges_page(text, timestamptz, timestamptz, text, text, text, text, int, int) TO authenticated, service_role;

/* ── 8. Portas para a chave de serviço (edge functions) ─────────────────
 * O PostgREST só chama funções do schema public. Estes embrulhos só têm EXECUTE para service_role.
 */
CREATE OR REPLACE FUNCTION public.sub_svc_pix_charge_open(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _in jsonb)
RETURNS public.sub_pix_charges LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_charge_open(_company, _env, _origin, _user, _credential, _in) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_charge_activated(_id uuid, _ok boolean, _copy_paste text, _loc_id bigint, _error text)
RETURNS public.sub_pix_charges LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_charge_activated(_id, _ok, _copy_paste, _loc_id, _error) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_receive(_env text, _e2e text, _txid text, _amount bigint, _payer jsonb, _paid_at timestamptz, _event uuid)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_receive(_env, _e2e, _txid, _amount, _payer, _paid_at, _event) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_charge_close(_id uuid, _status text)
RETURNS public.sub_pix_charges LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_charge_close(_id, _status) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_charges_expire(_limit int)
RETURNS int LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_charges_expire(_limit) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_refund_open(_company uuid, _env text, _e2e text, _amount bigint, _reason text, _description text,
  _origin text, _user uuid, _credential uuid, _idem text)
RETURNS public.sub_pix_refunds LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_refund_open(_company, _env, _e2e, _amount, _reason, _description, _origin, _user, _credential, _idem) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_pix_refund_result(_provider_id text, _status text, _rtr text, _failure text)
RETURNS public.sub_pix_refunds LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_pix_refund_result(_provider_id, _status, _rtr, _failure) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_partner_event_store(_env text, _kind text, _dedup text, _payload jsonb, _ip text)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_partner_event_store(_env, _kind, _dedup, _payload, _ip) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_partner_event_done(_id uuid, _result text, _error text)
RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_partner_event_done(_id, _result, _error) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_charge_json(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT app_private.sub_pix_charge_json(c) FROM public.sub_pix_charges c WHERE c.id = _id $$;
CREATE OR REPLACE FUNCTION public.sub_svc_refund_json(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT app_private.sub_pix_refund_json(d) FROM public.sub_pix_refunds d WHERE d.id = _id $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.sub_svc_pix_charge_open(uuid, text, text, uuid, uuid, jsonb)',
    'public.sub_svc_pix_charge_activated(uuid, boolean, text, bigint, text)',
    'public.sub_svc_pix_receive(text, text, text, bigint, jsonb, timestamptz, uuid)',
    'public.sub_svc_pix_charge_close(uuid, text)',
    'public.sub_svc_pix_charges_expire(int)',
    'public.sub_svc_pix_refund_open(uuid, text, text, bigint, text, text, text, uuid, uuid, text)',
    'public.sub_svc_pix_refund_result(text, text, text, text)',
    'public.sub_svc_partner_event_store(text, text, text, jsonb, text)',
    'public.sub_svc_partner_event_done(uuid, text, text)',
    'public.sub_svc_charge_json(uuid)',
    'public.sub_svc_refund_json(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- Tabelas internas: a chave de serviço precisa escrever nas tabelas pelas funções (SECURITY DEFINER do dono) e ler direto.
GRANT SELECT ON public.sub_partner_accounts, public.sub_partner_events, public.sub_ledger, public.sub_balances, public.sub_events,
  public.sub_pix_charges, public.sub_pix_received, public.sub_pix_refunds TO service_role;
GRANT INSERT, UPDATE ON public.sub_partner_accounts TO service_role;

COMMIT;
