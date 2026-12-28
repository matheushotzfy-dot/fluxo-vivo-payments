-- CoinPag Sub, banco 1, item 2: subcontas (um seller da gateway = uma subconta).
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * `sub_subaccounts` guarda o seller da gateway (documento cifrado, chave Pix de repasse cifrada, limites próprios,
--    bloqueio com origem/motivo). O SALDO não fica aqui: vem do livro-razão do banco 2 (`sub_ledger`/`sub_balances`,
--    lançado só por `app_private.sub_ledger_post`). Baldes na tela: Disponível = disponivel; A liberar = a_liberar +
--    reserva; Bloqueado = bloqueado_med + bloqueado_judicial + reservado_envio.
--  * FK composta (company_id, subaccount_id) nas tabelas do banco 2: a subconta lançada precisa ser DA MESMA empresa
--    (subaccount_id nulo = conta principal, a FK não confere).
--  * Limites da empresa (por transação, diário, noturno) ficam em `sub_companies.limit_*_cents` (nulo = a CoinPag Sub
--    ainda não definiu); limite da subconta nunca passa o da empresa.
--  * Subconta nasce "Em análise" com KYC pendente ("Conferência na Receita e listas restritivas"): ainda não existe
--    fornecedor de consulta (decisão do dono). `app_private.sub_review_subaccount` (service role / equipe da Sub)
--    ativa ou recusa. Documento na blacklist global = criação recusada.
--  * Modelo de conta: `partner_account_id` fica para quando a subconta for conta real na parceira (modelo A).

BEGIN;

ALTER TABLE public.sub_companies
  ADD COLUMN IF NOT EXISTS limit_per_tx_cents bigint CHECK (limit_per_tx_cents IS NULL OR limit_per_tx_cents > 0),
  ADD COLUMN IF NOT EXISTS limit_daily_cents bigint CHECK (limit_daily_cents IS NULL OR limit_daily_cents > 0),
  ADD COLUMN IF NOT EXISTS limit_nightly_cents bigint CHECK (limit_nightly_cents IS NULL OR limit_nightly_cents > 0);
GRANT SELECT (limit_per_tx_cents, limit_daily_cents, limit_nightly_cents) ON public.sub_companies TO authenticated;

CREATE TABLE public.sub_subaccounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('sc_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  environment text NOT NULL DEFAULT 'producao' CHECK (environment IN ('producao','teste')),
  external_id text CHECK (external_id IS NULL OR external_id ~ '^[A-Za-z0-9._-]{1,64}$'),
  person_type text NOT NULL CHECK (person_type IN ('pf','pj')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 160),
  responsible_name text CHECK (responsible_name IS NULL OR char_length(responsible_name) BETWEEN 3 AND 120),
  doc_enc bytea,
  doc_fingerprint text NOT NULL,
  doc_masked text NOT NULL,
  email text NOT NULL CHECK (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' AND char_length(email) <= 254),
  phone text CHECK (phone IS NULL OR phone ~ '^\d{10,11}$'),
  pix_key_type text CHECK (pix_key_type IS NULL OR pix_key_type IN ('cpf','cnpj','email','telefone','aleatoria')),
  pix_key_enc bytea,
  pix_key_masked text,
  status text NOT NULL DEFAULT 'analise' CHECK (status IN ('analise','ativa','bloqueada','encerrada')),
  kyc_status text NOT NULL DEFAULT 'pendente' CHECK (kyc_status IN ('pendente','basico','aprovado','recusado')),
  kyc_pending text[] NOT NULL DEFAULT '{}',
  block_scope text CHECK (block_scope IS NULL OR block_scope IN ('envios','tudo')),
  block_origin text CHECK (block_origin IS NULL OR block_origin IN ('cliente','coinpag')),
  block_reason text CHECK (block_reason IS NULL OR char_length(block_reason) <= 300),
  blocked_at timestamptz,
  blocked_by uuid,
  limit_per_tx_cents bigint CHECK (limit_per_tx_cents IS NULL OR limit_per_tx_cents > 0),
  limit_daily_cents bigint CHECK (limit_daily_cents IS NULL OR limit_daily_cents > 0),
  limit_nightly_cents bigint CHECK (limit_nightly_cents IS NULL OR limit_nightly_cents > 0),
  split_rule_id uuid, -- FK para sub_split_rules no item 3
  partner_account_id uuid, -- futuro: subconta como conta real na parceira (modelo A)
  created_via text NOT NULL DEFAULT 'painel' CHECK (created_via IN ('painel','api')),
  created_by uuid,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK ((status = 'bloqueada') = (block_scope IS NOT NULL AND block_origin IS NOT NULL)),
  CHECK (person_type = 'pf' OR responsible_name IS NOT NULL),
  CHECK (limit_per_tx_cents IS NULL OR limit_daily_cents IS NULL OR limit_per_tx_cents <= limit_daily_cents)
);
CREATE UNIQUE INDEX sub_subaccounts_doc_uq ON public.sub_subaccounts (company_id, environment, doc_fingerprint);
CREATE UNIQUE INDEX sub_subaccounts_ext_uq ON public.sub_subaccounts (company_id, environment, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX sub_subaccounts_list ON public.sub_subaccounts (company_id, environment, status, created_at DESC);
CREATE INDEX sub_subaccounts_doc_any ON public.sub_subaccounts (doc_fingerprint); -- mesmo documento em outra gateway (alerta interno)
CREATE TRIGGER sub_subaccounts_touch BEFORE UPDATE ON public.sub_subaccounts FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();

-- Documento, tipo, empresa e ambiente não mudam depois de criados (defesa em profundidade: só app_private escreve).
CREATE OR REPLACE FUNCTION app_private.sub_subaccounts_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.company_id <> OLD.company_id OR NEW.environment <> OLD.environment OR NEW.person_type <> OLD.person_type
     OR NEW.doc_fingerprint <> OLD.doc_fingerprint OR NEW.public_id <> OLD.public_id OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'documento, tipo, empresa e ambiente da subconta não mudam';
  END IF;
  IF OLD.status = 'encerrada' AND NEW.status <> 'encerrada' THEN RAISE EXCEPTION 'subconta encerrada não reabre'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sub_subaccounts_guard BEFORE UPDATE ON public.sub_subaccounts FOR EACH ROW EXECUTE FUNCTION app_private.sub_subaccounts_guard();

CREATE TABLE public.sub_subaccount_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subaccount_id uuid NOT NULL REFERENCES public.sub_subaccounts(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  kind text NOT NULL,
  label text NOT NULL CHECK (char_length(label) <= 400),
  tone text NOT NULL DEFAULT 'neutral' CHECK (tone IN ('ok','warn','bad','run','neutral')),
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sub_subaccount_events_sub ON public.sub_subaccount_events (subaccount_id, created_at);
CREATE TRIGGER sub_subaccount_events_immutable BEFORE UPDATE OR DELETE ON public.sub_subaccount_events FOR EACH ROW EXECUTE FUNCTION app_private.sub_audit_guard();

ALTER TABLE public.sub_subaccounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_subaccount_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_subaccounts, public.sub_subaccount_events FROM anon, authenticated, public;
GRANT ALL ON public.sub_subaccounts, public.sub_subaccount_events TO service_role;
GRANT SELECT (id, public_id, company_id, environment, external_id, person_type, name, responsible_name, doc_masked, email, phone,
  pix_key_type, pix_key_masked, status, kyc_status, kyc_pending, block_scope, block_origin, blocked_at,
  limit_per_tx_cents, limit_daily_cents, limit_nightly_cents, split_rule_id, created_via, closed_at, created_at, updated_at)
  ON public.sub_subaccounts TO authenticated;
GRANT SELECT ON public.sub_subaccount_events TO authenticated;
CREATE POLICY "sub: membro vê as subcontas" ON public.sub_subaccounts FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
CREATE POLICY "sub: membro vê o histórico das subcontas" ON public.sub_subaccount_events FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));

-- Subconta lançada no razão / cobrança / Pix recebido / devolução precisa ser da mesma empresa.
ALTER TABLE public.sub_ledger ADD CONSTRAINT sub_ledger_subaccount_fk FOREIGN KEY (company_id, subaccount_id) REFERENCES public.sub_subaccounts (company_id, id);
ALTER TABLE public.sub_pix_charges ADD CONSTRAINT sub_pix_charges_subaccount_fk FOREIGN KEY (company_id, subaccount_id) REFERENCES public.sub_subaccounts (company_id, id);
ALTER TABLE public.sub_pix_received ADD CONSTRAINT sub_pix_received_subaccount_fk FOREIGN KEY (company_id, subaccount_id) REFERENCES public.sub_subaccounts (company_id, id);
ALTER TABLE public.sub_pix_refunds ADD CONSTRAINT sub_pix_refunds_subaccount_fk FOREIGN KEY (company_id, subaccount_id) REFERENCES public.sub_subaccounts (company_id, id);

-- ───────────── apoio ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_subaccount_event(_sub uuid, _company uuid, _kind text, _label text, _tone text DEFAULT 'neutral')
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.sub_subaccount_events (subaccount_id, company_id, kind, label, tone, actor_user_id)
  VALUES (_sub, _company, _kind, left(_label, 400), _tone, auth.uid());
$$;

CREATE OR REPLACE FUNCTION app_private.sub_mask_pix_key(_type text, _key text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _type
    WHEN 'cpf' THEN public.mask_pix('cpf', _key)
    WHEN 'cnpj' THEN public.mask_pix('cnpj', _key)
    WHEN 'email' THEN public.mask_pix('email', _key)
    WHEN 'telefone' THEN public.mask_pix('phone', _key)
    ELSE left(_key, 4) || '••••' || right(_key, 4) END;
$$;

-- Uma subconta no formato da tela (valores em centavos; a tela converte).
CREATE OR REPLACE FUNCTION app_private.sub_subaccount_json(_s public.sub_subaccounts) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', _s.id, 'public_id', _s.public_id, 'environment', _s.environment, 'external_id', _s.external_id,
    'person_type', _s.person_type, 'name', _s.name, 'responsible_name', _s.responsible_name, 'doc_masked', _s.doc_masked,
    'email', _s.email, 'phone', _s.phone, 'pix_key_type', _s.pix_key_type, 'pix_key_masked', _s.pix_key_masked,
    'status', _s.status, 'kyc_status', _s.kyc_status, 'kyc_pending', to_jsonb(_s.kyc_pending),
    'block', CASE WHEN _s.status = 'bloqueada' THEN jsonb_build_object('scope', _s.block_scope, 'origin', _s.block_origin,
              'reason', CASE WHEN _s.block_origin = 'cliente' THEN _s.block_reason END, 'at', _s.blocked_at) END,
    'limits', jsonb_build_object('per_tx_cents', _s.limit_per_tx_cents, 'daily_cents', _s.limit_daily_cents, 'nightly_cents', _s.limit_nightly_cents),
    'split_rule_id', _s.split_rule_id, 'created_via', _s.created_via, 'created_at', _s.created_at,
    'balance_cents', coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _s.company_id AND b.subaccount_id = _s.id AND b.environment = _s.environment AND b.bucket = 'disponivel'), 0),
    'to_settle_cents', coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _s.company_id AND b.subaccount_id = _s.id AND b.environment = _s.environment AND b.bucket IN ('a_liberar','reserva')), 0),
    'blocked_cents', coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _s.company_id AND b.subaccount_id = _s.id AND b.environment = _s.environment AND b.bucket IN ('bloqueado_med','bloqueado_judicial','reservado_envio')), 0),
    'volume30_cents', coalesce((SELECT sum(r.amount_cents) FROM sub_pix_received r WHERE r.company_id = _s.company_id AND r.subaccount_id = _s.id AND r.environment = _s.environment AND r.paid_at >= now() - interval '30 days' AND r.status <> 'sem_dono'), 0),
    'count30', (SELECT count(*) FROM sub_pix_received r WHERE r.company_id = _s.company_id AND r.subaccount_id = _s.id AND r.environment = _s.environment AND r.paid_at >= now() - interval '30 days' AND r.status <> 'sem_dono'),
    'med_open', 0
  );
$$;

CREATE OR REPLACE FUNCTION app_private.sub_company_limits_json(_company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('per_tx_cents', c.limit_per_tx_cents, 'daily_cents', c.limit_daily_cents, 'nightly_cents', c.limit_nightly_cents)
    FROM sub_companies c WHERE c.id = _company;
$$;

-- ───────────── lista paginada ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_list_subaccounts(_status text DEFAULT NULL, _search text DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 20, _env text DEFAULT 'producao')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c uuid := app_private.sub_require('ver');
  _q text := nullif(btrim(coalesce(_search, '')), '');
  _digits text := regexp_replace(coalesce(_search, ''), '\D', '', 'g');
  _fp text;
  _size int := least(greatest(coalesce(_page_size, 20), 1), 100);
  _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 20), 1), 100);
  _items jsonb; _total int; _summary jsonb;
BEGIN
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido'; END IF;
  IF _status IS NOT NULL AND _status NOT IN ('analise','ativa','bloqueada','encerrada','kyc_pendente') THEN RAISE EXCEPTION 'filtro inválido'; END IF;
  IF length(_digits) IN (11, 14) THEN _fp := app_private.sub_fingerprint(_digits); END IF;
  _q := replace(replace(replace(_q, '\', '\\'), '%', '\%'), '_', '\_');

  WITH base AS (
    SELECT s.* FROM sub_subaccounts s
     WHERE s.company_id = _c AND s.environment = _env
       AND (_status IS NULL OR (_status = 'kyc_pendente' AND cardinality(s.kyc_pending) > 0) OR s.status = _status)
       AND (_q IS NULL OR s.name ILIKE '%' || _q || '%' OR s.public_id ILIKE '%' || _q || '%' OR s.external_id ILIKE '%' || _q || '%'
            OR s.email ILIKE '%' || _q || '%' OR (_fp IS NOT NULL AND s.doc_fingerprint = _fp))
  )
  SELECT (SELECT count(*) FROM base),
         coalesce((SELECT jsonb_agg(app_private.sub_subaccount_json(b) ORDER BY b.created_at DESC)
                     FROM (SELECT * FROM base ORDER BY created_at DESC, id LIMIT _size OFFSET _off) b), '[]'::jsonb)
    INTO _total, _items;

  SELECT jsonb_build_object(
    'total', count(*), 'ativa', count(*) FILTER (WHERE status = 'ativa'), 'analise', count(*) FILTER (WHERE status = 'analise'),
    'bloqueada', count(*) FILTER (WHERE status = 'bloqueada'), 'encerrada', count(*) FILTER (WHERE status = 'encerrada'),
    'kyc_pending', count(*) FILTER (WHERE cardinality(kyc_pending) > 0),
    'doc_wait', count(*) FILTER (WHERE status = 'analise' AND cardinality(kyc_pending) > 0),
    'balance_cents', coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _c AND b.environment = _env AND b.subaccount_id IS NOT NULL AND b.bucket = 'disponivel'), 0),
    'volume30_cents', coalesce((SELECT sum(r.amount_cents) FROM sub_pix_received r WHERE r.company_id = _c AND r.environment = _env AND r.subaccount_id IS NOT NULL AND r.paid_at >= now() - interval '30 days' AND r.status <> 'sem_dono'), 0),
    'count30', (SELECT count(*) FROM sub_pix_received r WHERE r.company_id = _c AND r.environment = _env AND r.subaccount_id IS NOT NULL AND r.paid_at >= now() - interval '30 days' AND r.status <> 'sem_dono'))
    INTO _summary FROM sub_subaccounts WHERE company_id = _c AND environment = _env;

  RETURN jsonb_build_object('items', _items, 'total', _total, 'summary', _summary, 'company_limits', app_private.sub_company_limits_json(_c));
END $$;

-- ───────────── detalhe ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_get_subaccount(_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _s sub_subaccounts;
BEGIN
  SELECT * INTO _s FROM sub_subaccounts WHERE id = _id AND company_id = _c;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  RETURN app_private.sub_subaccount_json(_s) || jsonb_build_object(
    'moves', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'at', l.created_at, 'amount_cents', l.amount_cents, 'kind', l.kind,
                 'bucket', l.bucket, 'description', l.description) ORDER BY l.created_at DESC)
               FROM (SELECT * FROM sub_ledger WHERE company_id = _c AND subaccount_id = _id AND environment = _s.environment
                      ORDER BY created_at DESC LIMIT 10) l), '[]'::jsonb),
    'history', coalesce((SELECT jsonb_agg(jsonb_build_object('at', e.created_at, 'label', e.label, 'tone', e.tone) ORDER BY e.created_at)
               FROM (SELECT * FROM sub_subaccount_events WHERE subaccount_id = _id ORDER BY created_at DESC LIMIT 50) e), '[]'::jsonb),
    'company_limits', app_private.sub_company_limits_json(_c));
END $$;

-- ───────────── criar ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_create_subaccount(_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c uuid := app_private.sub_require('subcontas');
  _co sub_companies;
  _env text := coalesce(_data->>'environment', 'producao');
  _doc text := regexp_replace(coalesce(_data->>'doc', ''), '\D', '', 'g');
  _name text := regexp_replace(btrim(coalesce(_data->>'name', '')), '\s+', ' ', 'g');
  _resp text := nullif(regexp_replace(btrim(coalesce(_data->>'responsible', '')), '\s+', ' ', 'g'), '');
  _email text := lower(btrim(coalesce(_data->>'email', '')));
  _phone text := nullif(regexp_replace(coalesce(_data->>'phone', ''), '\D', '', 'g'), '');
  _ext text := nullif(btrim(coalesce(_data->>'external_id', '')), '');
  _ptype text := nullif(_data->>'pix_type', '');
  _pkey text := nullif(btrim(coalesce(_data->>'pix_key', '')), '');
  _per bigint := nullif(_data->>'per_tx_cents', '')::bigint;
  _day bigint := nullif(_data->>'daily_cents', '')::bigint;
  _night bigint := nullif(_data->>'nightly_cents', '')::bigint;
  _fp text; _s sub_subaccounts;
BEGIN
  IF jsonb_typeof(_data) <> 'object' THEN RAISE EXCEPTION 'dados inválidos'; END IF;
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  IF _co.status IN ('bloqueada','encerrada') THEN RAISE EXCEPTION 'a empresa está %: não dá para criar subconta', _co.status; END IF;
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido'; END IF;
  IF length(_doc) NOT IN (11, 14) OR NOT app_private.sub_valid_doc(_doc) THEN RAISE EXCEPTION 'CPF ou CNPJ inválido'; END IF;
  IF char_length(_name) < 3 OR char_length(_name) > 160 THEN RAISE EXCEPTION 'informe o nome (3 a 160 caracteres)'; END IF;
  IF length(_doc) = 11 AND position(' ' IN _name) = 0 THEN RAISE EXCEPTION 'informe nome e sobrenome'; END IF;
  IF length(_doc) = 14 AND (_resp IS NULL OR position(' ' IN _resp) = 0) THEN RAISE EXCEPTION 'informe nome e sobrenome do responsável'; END IF;
  IF NOT (_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$') THEN RAISE EXCEPTION 'e-mail inválido'; END IF;
  IF _phone IS NOT NULL AND length(_phone) NOT IN (10, 11) THEN RAISE EXCEPTION 'celular com DDD'; END IF;
  IF _ext IS NOT NULL AND NOT (_ext ~ '^[A-Za-z0-9._-]{1,64}$') THEN RAISE EXCEPTION 'ID externo: letras, números, ponto, hífen ou sublinhado (até 64)'; END IF;
  IF _ptype IS NOT NULL OR _pkey IS NOT NULL THEN
    IF _ptype NOT IN ('cpf','cnpj','email','telefone','aleatoria') OR _pkey IS NULL THEN RAISE EXCEPTION 'chave Pix de repasse inválida'; END IF;
    IF _ptype IN ('cpf','cnpj') THEN
      _pkey := regexp_replace(_pkey, '\D', '', 'g');
      IF _pkey <> _doc THEN RAISE EXCEPTION 'a chave CPF/CNPJ precisa ser do próprio seller'; END IF;
    ELSIF _ptype = 'email' AND NOT (lower(_pkey) ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$') THEN RAISE EXCEPTION 'chave e-mail inválida';
    ELSIF _ptype = 'telefone' THEN
      _pkey := regexp_replace(_pkey, '\D', '', 'g');
      IF length(_pkey) = 13 AND left(_pkey, 2) = '55' THEN _pkey := substr(_pkey, 3); END IF;
      IF length(_pkey) NOT IN (10, 11) THEN RAISE EXCEPTION 'chave celular com DDD'; END IF;
    ELSIF _ptype = 'aleatoria' AND NOT (lower(_pkey) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN RAISE EXCEPTION 'chave aleatória inválida';
    END IF;
  END IF;
  IF (_per IS NOT NULL AND _per <= 0) OR (_day IS NOT NULL AND _day <= 0) OR (_night IS NOT NULL AND _night <= 0) THEN RAISE EXCEPTION 'limites precisam ser maiores que zero'; END IF;
  IF _per > _co.limit_per_tx_cents OR _day > _co.limit_daily_cents OR _night > _co.limit_nightly_cents THEN RAISE EXCEPTION 'limite da subconta não pode passar o da empresa'; END IF;
  IF _per IS NOT NULL AND _day IS NOT NULL AND _per > _day THEN RAISE EXCEPTION 'o limite por transação não pode passar o diário'; END IF;

  IF EXISTS (SELECT 1 FROM global_blacklist g WHERE g.is_active AND regexp_replace(coalesce(g.entry_value, ''), '\D', '', 'g') = _doc
               AND g.entry_type IN ('cpf','cnpj','document','documento')) THEN
    RAISE EXCEPTION 'não foi possível criar a subconta com este documento; fale com o seu gerente';
  END IF;
  _fp := app_private.sub_fingerprint(_doc);
  IF EXISTS (SELECT 1 FROM sub_subaccounts WHERE company_id = _c AND environment = _env AND doc_fingerprint = _fp) THEN
    RAISE EXCEPTION 'já existe uma subconta com este documento na sua empresa';
  END IF;
  IF _ext IS NOT NULL AND EXISTS (SELECT 1 FROM sub_subaccounts WHERE company_id = _c AND environment = _env AND external_id = _ext) THEN
    RAISE EXCEPTION 'já existe uma subconta com este ID externo';
  END IF;

  INSERT INTO sub_subaccounts (company_id, environment, external_id, person_type, name, responsible_name, doc_enc, doc_fingerprint, doc_masked,
    email, phone, pix_key_type, pix_key_enc, pix_key_masked, kyc_pending, limit_per_tx_cents, limit_daily_cents, limit_nightly_cents, created_via, created_by)
  VALUES (_c, _env, _ext, CASE WHEN length(_doc) = 14 THEN 'pj' ELSE 'pf' END, _name, CASE WHEN length(_doc) = 14 THEN _resp END,
    app_private.sub_encrypt(_doc), _fp, public.mask_pix(CASE WHEN length(_doc) = 14 THEN 'cnpj' ELSE 'cpf' END, _doc),
    _email, _phone, _ptype, app_private.sub_encrypt(_pkey), CASE WHEN _pkey IS NOT NULL THEN app_private.sub_mask_pix_key(_ptype, _pkey) END,
    ARRAY['Conferência na Receita e listas restritivas'], _per, _day, _night, coalesce(nullif(_data->>'created_via', ''), 'painel'), auth.uid())
  RETURNING * INTO _s;

  PERFORM app_private.sub_subaccount_event(_s.id, _c, 'criada', 'Subconta criada ' || CASE WHEN _s.created_via = 'api' THEN 'pela API' ELSE 'pelo painel' END, 'neutral');
  PERFORM app_private.sub_subaccount_event(_s.id, _c, 'kyc', 'KYC básico na fila (CPF/CNPJ na Receita e listas restritivas)', 'warn');
  PERFORM app_private.sub_audit(_c, 'subconta.criada', 'subconta', _s.id::text, jsonb_build_object('public_id', _s.public_id, 'ambiente', _env));
  PERFORM app_private.sub_emit_event(_c, _env, 'subconta.criada', 'subconta', _s.id, jsonb_build_object('id', _s.public_id, 'id_externo', _s.external_id, 'status', _s.status), 'subconta.criada:' || _s.id);
  RETURN app_private.sub_subaccount_json(_s);
END $$;

-- ───────────── bloquear / desbloquear (senha recente, motivo, histórico) ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_block_subaccount(_id uuid, _scope text, _reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('subcontas.bloquear'); _r text := btrim(coalesce(_reason, '')); _s sub_subaccounts;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF _scope NOT IN ('envios','tudo') THEN RAISE EXCEPTION 'escolha o que bloquear: envios ou tudo'; END IF;
  IF char_length(_r) < 10 OR char_length(_r) > 300 THEN RAISE EXCEPTION 'escreva o motivo (10 a 300 caracteres)'; END IF;
  SELECT * INTO _s FROM sub_subaccounts WHERE id = _id AND company_id = _c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  IF _s.status <> 'ativa' THEN RAISE EXCEPTION 'só subconta ativa pode ser bloqueada'; END IF;
  UPDATE sub_subaccounts SET status = 'bloqueada', block_scope = _scope, block_origin = 'cliente', block_reason = _r, blocked_at = now(), blocked_by = auth.uid()
   WHERE id = _id RETURNING * INTO _s;
  PERFORM app_private.sub_subaccount_event(_id, _c, 'bloqueada', 'Bloqueada (' || CASE WHEN _scope = 'tudo' THEN 'tudo' ELSE 'só envios' END || '): ' || _r, 'bad');
  PERFORM app_private.sub_audit(_c, 'subconta.bloqueada', 'subconta', _id::text, jsonb_build_object('escopo', _scope, 'motivo', _r));
  PERFORM app_private.sub_emit_event(_c, _s.environment, 'subconta.bloqueada', 'subconta', _id, jsonb_build_object('id', _s.public_id, 'escopo', _scope), 'subconta.bloqueada:' || _id || ':' || extract(epoch FROM now())::bigint);
  RETURN app_private.sub_subaccount_json(_s);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_unblock_subaccount(_id uuid, _reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('subcontas.bloquear'); _r text := btrim(coalesce(_reason, '')); _s sub_subaccounts;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF char_length(_r) < 10 OR char_length(_r) > 300 THEN RAISE EXCEPTION 'escreva o motivo (10 a 300 caracteres)'; END IF;
  SELECT * INTO _s FROM sub_subaccounts WHERE id = _id AND company_id = _c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  IF _s.status <> 'bloqueada' THEN RAISE EXCEPTION 'a subconta não está bloqueada'; END IF;
  IF _s.block_origin = 'coinpag' THEN RAISE EXCEPTION 'bloqueio da CoinPag Sub: só a equipe libera. Fale com o seu gerente'; END IF;
  UPDATE sub_subaccounts SET status = 'ativa', block_scope = NULL, block_origin = NULL, block_reason = NULL, blocked_at = NULL, blocked_by = NULL
   WHERE id = _id RETURNING * INTO _s;
  PERFORM app_private.sub_subaccount_event(_id, _c, 'desbloqueada', 'Desbloqueada: ' || _r, 'ok');
  PERFORM app_private.sub_audit(_c, 'subconta.desbloqueada', 'subconta', _id::text, jsonb_build_object('motivo', _r));
  PERFORM app_private.sub_emit_event(_c, _s.environment, 'subconta.desbloqueada', 'subconta', _id, jsonb_build_object('id', _s.public_id), 'subconta.desbloqueada:' || _id || ':' || extract(epoch FROM now())::bigint);
  RETURN app_private.sub_subaccount_json(_s);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_set_subaccount_limits(_id uuid, _per_tx_cents bigint, _daily_cents bigint, _nightly_cents bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('subcontas'); _co sub_companies; _s sub_subaccounts;
BEGIN
  PERFORM app_private.assert_recent_auth();
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  IF (_per_tx_cents IS NOT NULL AND _per_tx_cents <= 0) OR (_daily_cents IS NOT NULL AND _daily_cents <= 0) OR (_nightly_cents IS NOT NULL AND _nightly_cents <= 0) THEN
    RAISE EXCEPTION 'limites precisam ser maiores que zero';
  END IF;
  IF _per_tx_cents > _co.limit_per_tx_cents OR _daily_cents > _co.limit_daily_cents OR _nightly_cents > _co.limit_nightly_cents THEN RAISE EXCEPTION 'limite da subconta não pode passar o da empresa'; END IF;
  IF _per_tx_cents IS NOT NULL AND _daily_cents IS NOT NULL AND _per_tx_cents > _daily_cents THEN RAISE EXCEPTION 'o limite por transação não pode passar o diário'; END IF;
  UPDATE sub_subaccounts SET limit_per_tx_cents = _per_tx_cents, limit_daily_cents = _daily_cents, limit_nightly_cents = _nightly_cents
   WHERE id = _id AND company_id = _c AND status <> 'encerrada' RETURNING * INTO _s;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  PERFORM app_private.sub_subaccount_event(_id, _c, 'limites', 'Limites alterados', 'neutral');
  PERFORM app_private.sub_audit(_c, 'subconta.limites', 'subconta', _id::text, jsonb_build_object('por_transacao', _per_tx_cents, 'diario', _daily_cents, 'noturno', _nightly_cents));
  RETURN app_private.sub_subaccount_json(_s);
END $$;

-- Equipe da Sub / fornecedor de KYC (service role): resultado do KYC e bloqueio da CoinPag. O admin chama por wrapper próprio.
CREATE OR REPLACE FUNCTION app_private.sub_review_subaccount(_id uuid, _kyc_status text, _pending text[], _activate boolean, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s sub_subaccounts;
BEGIN
  IF _kyc_status NOT IN ('pendente','basico','aprovado','recusado') THEN RAISE EXCEPTION 'situação de KYC inválida'; END IF;
  SELECT * INTO _s FROM sub_subaccounts WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  UPDATE sub_subaccounts SET kyc_status = _kyc_status, kyc_pending = coalesce(_pending, '{}'),
    status = CASE WHEN _activate AND status = 'analise' THEN 'ativa' ELSE status END WHERE id = _id RETURNING * INTO _s;
  PERFORM app_private.sub_subaccount_event(_id, _s.company_id, 'kyc', coalesce(nullif(btrim(_note), ''), 'KYC: ' || _kyc_status),
    CASE WHEN _kyc_status = 'recusado' THEN 'bad' WHEN _kyc_status IN ('basico','aprovado') THEN 'ok' ELSE 'warn' END);
  IF _activate AND _s.status = 'ativa' THEN
    PERFORM app_private.sub_emit_event(_s.company_id, _s.environment, 'subconta.ativada', 'subconta', _id, jsonb_build_object('id', _s.public_id), 'subconta.ativada:' || _id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_staff_block_subaccount(_id uuid, _block boolean, _scope text, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s sub_subaccounts;
BEGIN
  SELECT * INTO _s FROM sub_subaccounts WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  IF _block THEN
    IF _scope NOT IN ('envios','tudo') THEN RAISE EXCEPTION 'escopo inválido'; END IF;
    UPDATE sub_subaccounts SET status = 'bloqueada', block_scope = _scope, block_origin = 'coinpag', block_reason = left(_reason, 300), blocked_at = now(), blocked_by = auth.uid() WHERE id = _id;
    PERFORM app_private.sub_subaccount_event(_id, _s.company_id, 'bloqueada', 'Bloqueada pela CoinPag Sub', 'bad');
  ELSE
    IF _s.status <> 'bloqueada' THEN RAISE EXCEPTION 'a subconta não está bloqueada'; END IF;
    UPDATE sub_subaccounts SET status = 'ativa', block_scope = NULL, block_origin = NULL, block_reason = NULL, blocked_at = NULL, blocked_by = NULL WHERE id = _id;
    PERFORM app_private.sub_subaccount_event(_id, _s.company_id, 'desbloqueada', 'Desbloqueada pela CoinPag Sub', 'ok');
  END IF;
END $$;

-- wrappers
CREATE OR REPLACE FUNCTION public.sub_list_subaccounts(_status text DEFAULT NULL, _search text DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 20, _env text DEFAULT 'producao')
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_subaccounts(_status, _search, _page, _page_size, _env); $$;
CREATE OR REPLACE FUNCTION public.sub_get_subaccount(_id uuid) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_get_subaccount(_id); $$;
CREATE OR REPLACE FUNCTION public.sub_create_subaccount(_data jsonb) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_create_subaccount(_data); $$;
CREATE OR REPLACE FUNCTION public.sub_block_subaccount(_id uuid, _scope text, _reason text) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_block_subaccount(_id, _scope, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_unblock_subaccount(_id uuid, _reason text) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_unblock_subaccount(_id, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_set_subaccount_limits(_id uuid, _per_tx_cents bigint, _daily_cents bigint, _nightly_cents bigint) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_set_subaccount_limits(_id, _per_tx_cents, _daily_cents, _nightly_cents); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_list_subaccounts(text,text,integer,integer,text)', 'public.sub_list_subaccounts(text,text,integer,integer,text)',
    'app_private.sub_get_subaccount(uuid)', 'public.sub_get_subaccount(uuid)',
    'app_private.sub_create_subaccount(jsonb)', 'public.sub_create_subaccount(jsonb)',
    'app_private.sub_block_subaccount(uuid,text,text)', 'public.sub_block_subaccount(uuid,text,text)',
    'app_private.sub_unblock_subaccount(uuid,text)', 'public.sub_unblock_subaccount(uuid,text)',
    'app_private.sub_set_subaccount_limits(uuid,bigint,bigint,bigint)', 'public.sub_set_subaccount_limits(uuid,bigint,bigint,bigint)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app_private.sub_subaccount_event(uuid,uuid,text,text,text)', 'app_private.sub_mask_pix_key(text,text)',
    'app_private.sub_subaccount_json(public.sub_subaccounts)', 'app_private.sub_company_limits_json(uuid)',
    'app_private.sub_review_subaccount(uuid,text,text[],boolean,text)', 'app_private.sub_staff_block_subaccount(uuid,boolean,text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;
