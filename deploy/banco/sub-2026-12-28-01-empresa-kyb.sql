-- CoinPag Sub, banco 1, item 1: empresa cliente, sócios, documentos KYB, membros (base da equipe) e auditoria do cliente.
-- Aplicado em 28/12/2026 no projeto "sub gateway" (3ea9d14f-…) pela ferramenta query_database.
--
-- Por quê:
--  * O cliente da Sub é uma EMPRESA (gateway) com várias pessoas. Até aqui tudo era por `user_id` do dono.
--    `sub_companies` é a empresa; `sub_company_members` liga pessoa → empresa; `app_private.sub_company_of(uid)`
--    diz de qual empresa a pessoa é, e as políticas novas usam isso (membro vê os dados da empresa).
--  * O cadastro (`secure-signup`) passa a mandar os dados extras do KYB em `raw_user_meta_data.sub_kyb`;
--    `handle_new_user` chama `app_private.sub_bootstrap_signup`, que cria a empresa, o dono como membro e os sócios,
--    e depois tira `sub_kyb` do metadado (CPF dos sócios não fica em texto aberto no auth.users).
--  * Infra que faltava nesta cópia do banco: (a) a chave de criptografia `field_v1` estava vazia (todo `*_enc`
--    ficava nulo e o documento do perfil se perdia em silêncio); (b) o gatilho `on_auth_user_created` não existia
--    (cadastro novo não criava perfil). Os dois foram criados aqui. Banco sem nenhum usuário: nada foi perdido.
--
-- Modelo de conta (decisão do dono pendente, ver docs/sub/riscos-e-regras.md): `account_mode` = 'consolidada'
-- (uma conta da Sub na instituição parceira, razão interno por empresa e subconta) por padrão; 'individual' e
-- `partner_account_id` já existem para quando cada gateway tiver conta própria na parceira (tabela do banco 2).

BEGIN;

-- ───────────── infraestrutura que faltava ─────────────
INSERT INTO app_private.encryption_keys (name, key)
SELECT 'field_v1', extensions.gen_random_bytes(32)
WHERE NOT EXISTS (SELECT 1 FROM app_private.encryption_keys WHERE name = 'field_v1');

-- ───────────── apoio ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_encrypt(_plain text) RETURNS bytea
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app_private, extensions AS $$
DECLARE _k bytea := app_private.get_key('field_v1');
BEGIN
  IF _plain IS NULL OR btrim(_plain) = '' THEN RETURN NULL; END IF;
  IF _k IS NULL THEN RAISE EXCEPTION 'chave de criptografia não configurada'; END IF;
  RETURN extensions.pgp_sym_encrypt(_plain, encode(_k, 'hex'), 'cipher-algo=aes256');
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_fingerprint(_plain text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app_private, extensions AS $$
DECLARE _k bytea := app_private.get_key('field_v1');
BEGIN
  IF _plain IS NULL OR btrim(_plain) = '' THEN RETURN NULL; END IF;
  IF _k IS NULL THEN RAISE EXCEPTION 'chave de criptografia não configurada'; END IF;
  RETURN encode(extensions.hmac(convert_to(_plain, 'UTF8'), _k, 'sha256'), 'hex');
END $$;

-- CPF (11) ou CNPJ (14) com dígitos verificadores.
CREATE OR REPLACE FUNCTION app_private.sub_valid_doc(_raw text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE d text := regexp_replace(coalesce(_raw, ''), '\D', '', 'g'); s int; r int; i int; w int[];
BEGIN
  IF length(d) = 11 THEN
    IF d ~ '^(\d)\1{10}$' THEN RETURN false; END IF;
    s := 0; FOR i IN 1..9 LOOP s := s + substr(d, i, 1)::int * (11 - i); END LOOP;
    r := (s * 10) % 11; IF r = 10 THEN r := 0; END IF;
    IF r <> substr(d, 10, 1)::int THEN RETURN false; END IF;
    s := 0; FOR i IN 1..10 LOOP s := s + substr(d, i, 1)::int * (12 - i); END LOOP;
    r := (s * 10) % 11; IF r = 10 THEN r := 0; END IF;
    RETURN r = substr(d, 11, 1)::int;
  ELSIF length(d) = 14 THEN
    IF d ~ '^(\d)\1{13}$' THEN RETURN false; END IF;
    w := ARRAY[5,4,3,2,9,8,7,6,5,4,3,2];
    s := 0; FOR i IN 1..12 LOOP s := s + substr(d, i, 1)::int * w[i]; END LOOP;
    r := s % 11; r := CASE WHEN r < 2 THEN 0 ELSE 11 - r END;
    IF r <> substr(d, 13, 1)::int THEN RETURN false; END IF;
    w := ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2];
    s := 0; FOR i IN 1..13 LOOP s := s + substr(d, i, 1)::int * w[i]; END LOOP;
    r := s % 11; r := CASE WHEN r < 2 THEN 0 ELSE 11 - r END;
    RETURN r = substr(d, 14, 1)::int;
  END IF;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- ───────────── empresa ─────────────
CREATE SEQUENCE IF NOT EXISTS public.sub_company_account_seq START 1001;

CREATE TABLE public.sub_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  account_number text NOT NULL UNIQUE DEFAULT lpad(nextval('public.sub_company_account_seq')::text, 6, '0'),
  legal_name text NOT NULL CHECK (char_length(legal_name) BETWEEN 2 AND 160),
  trade_name text CHECK (trade_name IS NULL OR char_length(trade_name) BETWEEN 1 AND 120),
  website text CHECK (website IS NULL OR (website ~ '^https://[^\s]+$' AND char_length(website) <= 254)),
  segment text CHECK (segment IS NULL OR segment IN ('gateway','intermediador','marketplace','ecommerce','outro')),
  monthly_volume_band text CHECK (monthly_volume_band IS NULL OR monthly_volume_band IN ('ate_500k','500k_2m','2m_10m','10m_50m','acima_50m')),
  ticket_band text CHECK (ticket_band IS NULL OR ticket_band IN ('ate_50','50_200','200_1000','acima_1000')),
  cnpj_enc bytea,
  cnpj_fingerprint text,
  cnpj_masked text,
  rep_name text CHECK (rep_name IS NULL OR char_length(rep_name) <= 120),
  rep_cpf_enc bytea,
  rep_cpf_masked text,
  rep_role text CHECK (rep_role IS NULL OR char_length(rep_role) <= 60),
  address_cep text CHECK (address_cep IS NULL OR address_cep ~ '^\d{8}$'),
  address_street text CHECK (address_street IS NULL OR char_length(address_street) <= 120),
  address_number text CHECK (address_number IS NULL OR char_length(address_number) <= 10),
  address_complement text CHECK (address_complement IS NULL OR char_length(address_complement) <= 60),
  address_district text CHECK (address_district IS NULL OR char_length(address_district) <= 80),
  address_city text CHECK (address_city IS NULL OR char_length(address_city) <= 80),
  address_state text CHECK (address_state IS NULL OR address_state ~ '^[A-Z]{2}$'),
  status text NOT NULL DEFAULT 'em_analise' CHECK (status IN ('em_analise','pendencia','ativa','bloqueada','encerrada')),
  status_reason text CHECK (status_reason IS NULL OR char_length(status_reason) <= 500),
  status_changed_at timestamptz,
  status_changed_by uuid,
  account_mode text NOT NULL DEFAULT 'consolidada' CHECK (account_mode IN ('consolidada','individual')),
  partner_account_id uuid, -- futuro: conta própria na parceira (tabela do banco 2); nulo = conta consolidada da Sub
  approval_one_cents bigint CHECK (approval_one_cents IS NULL OR approval_one_cents >= 0),
  approval_two_cents bigint CHECK (approval_two_cents IS NULL OR approval_two_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (approval_one_cents IS NULL OR approval_two_cents IS NULL OR approval_two_cents >= approval_one_cents)
);
CREATE UNIQUE INDEX sub_companies_owner_uq ON public.sub_companies (owner_user_id);
CREATE UNIQUE INDEX sub_companies_cnpj_uq ON public.sub_companies (cnpj_fingerprint) WHERE cnpj_fingerprint IS NOT NULL;
CREATE TRIGGER sub_companies_touch BEFORE UPDATE ON public.sub_companies FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
COMMENT ON TABLE public.sub_companies IS 'CoinPag Sub: empresa cliente (gateway). Escrita só por app_private.* (cadastro, RPCs do painel, equipe da Sub).';

-- ───────────── membros (a equipe usa no item 6) ─────────────
CREATE TABLE public.sub_company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (role IN ('admin','financeiro','operador','dev','leitura')),
  is_owner boolean NOT NULL DEFAULT false,
  approval_limit_cents bigint CHECK (approval_limit_cents IS NULL OR approval_limit_cents >= 0),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','desativado')),
  invited_by uuid,
  invite_id uuid,
  joined_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz,
  deactivated_by uuid,
  deactivated_reason text CHECK (deactivated_reason IS NULL OR char_length(deactivated_reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id),
  CHECK (NOT is_owner OR role = 'admin')
);
-- Uma pessoa opera uma empresa por vez (sub_company_of devolve uma só).
CREATE UNIQUE INDEX sub_company_members_one_active ON public.sub_company_members (user_id) WHERE status = 'ativo';
CREATE INDEX sub_company_members_company ON public.sub_company_members (company_id, status);
CREATE TRIGGER sub_company_members_touch BEFORE UPDATE ON public.sub_company_members FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();

-- ───────────── sócios ─────────────
CREATE TABLE public.sub_company_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 4 AND 120),
  cpf_enc bytea,
  cpf_fingerprint text NOT NULL,
  cpf_masked text NOT NULL,
  share_pct numeric(5,2) NOT NULL CHECK (share_pct > 0 AND share_pct <= 100),
  is_representative boolean NOT NULL DEFAULT false,
  removed_at timestamptz,
  removed_by uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sub_company_partners_cpf_uq ON public.sub_company_partners (company_id, cpf_fingerprint) WHERE removed_at IS NULL;
CREATE INDEX sub_company_partners_company ON public.sub_company_partners (company_id);

-- ───────────── documentos KYB (arquivos no bucket privado kyc-documents, pasta kyb/<empresa>/) ─────────────
CREATE TABLE public.sub_kyb_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  partner_id uuid REFERENCES public.sub_company_partners(id) ON DELETE RESTRICT,
  doc_type text NOT NULL CHECK (doc_type IN ('contrato_social','cartao_cnpj','comprovante_endereco','politica_pld','politica_kyc','procuracao','socio_documento','socio_selfie')),
  storage_path text NOT NULL UNIQUE,
  file_name text CHECK (file_name IS NULL OR char_length(file_name) <= 200),
  size_bytes integer CHECK (size_bytes IS NULL OR size_bytes BETWEEN 1 AND 10485760),
  mime text,
  status text NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado','aprovado','recusado','substituido')),
  review_reason text CHECK (review_reason IS NULL OR char_length(review_reason) <= 500),
  reviewed_by uuid,
  reviewed_at timestamptz,
  uploaded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((doc_type LIKE 'socio_%') = (partner_id IS NOT NULL))
);
CREATE INDEX sub_kyb_documents_company ON public.sub_kyb_documents (company_id, doc_type, status);

-- ───────────── auditoria das ações do cliente (só inserção) ─────────────
CREATE TABLE public.sub_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  actor_user_id uuid,
  action text NOT NULL CHECK (char_length(action) BETWEEN 3 AND 80),
  object_type text,
  object_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sub_audit_log_company ON public.sub_audit_log (company_id, created_at DESC);

CREATE OR REPLACE FUNCTION app_private.sub_audit_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN RAISE EXCEPTION 'registro de auditoria não pode ser alterado nem apagado'; END $$;
CREATE TRIGGER sub_audit_log_immutable BEFORE UPDATE OR DELETE ON public.sub_audit_log FOR EACH ROW EXECUTE FUNCTION app_private.sub_audit_guard();

CREATE OR REPLACE FUNCTION app_private.sub_audit(_company uuid, _action text, _object_type text, _object_id text, _details jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.sub_audit_log (company_id, actor_user_id, action, object_type, object_id, details)
  VALUES (_company, auth.uid(), _action, _object_type, _object_id, coalesce(_details, '{}'::jsonb));
$$;

-- ───────────── quem é de qual empresa e o que pode ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_company_of(_uid uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.company_id FROM public.sub_company_members m
   WHERE m.user_id = _uid AND m.status = 'ativo'
   ORDER BY m.joined_at LIMIT 1;
$$;

-- Matriz papel → permissões (a tela Equipe mostra a mesma lista; o banco 2 usa 'cobrar', 'envios', 'devolver', 'aprovar', 'dev').
CREATE OR REPLACE FUNCTION app_private.sub_role_permissions(_role text) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE _role
    WHEN 'admin' THEN ARRAY['ver','empresa','equipe','config','dev','subcontas','subcontas.bloquear','split','med','cobrar','envios','devolver','aprovar','relatorios']
    WHEN 'financeiro' THEN ARRAY['ver','subcontas','subcontas.bloquear','split','med','cobrar','envios','devolver','aprovar','relatorios']
    WHEN 'operador' THEN ARRAY['ver','subcontas','med','cobrar','envios','aprovar','relatorios']
    WHEN 'dev' THEN ARRAY['dev']
    WHEN 'leitura' THEN ARRAY['ver','relatorios']
    ELSE ARRAY[]::text[] END;
$$;

CREATE OR REPLACE FUNCTION app_private.sub_can(_company uuid, _perm text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sub_company_members m
     WHERE m.company_id = _company AND m.user_id = auth.uid() AND m.status = 'ativo'
       AND _perm = ANY (app_private.sub_role_permissions(m.role))
  );
$$;

-- Para RPC: empresa de quem chama, com a permissão exigida (erro claro se não).
CREATE OR REPLACE FUNCTION app_private.sub_require(_perm text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501'; END IF;
  _c := app_private.sub_company_of(auth.uid());
  IF _c IS NULL THEN RAISE EXCEPTION 'sua conta não está ligada a uma empresa' USING ERRCODE = '42501'; END IF;
  IF _perm IS NOT NULL AND NOT app_private.sub_can(_c, _perm) THEN
    RAISE EXCEPTION 'seu papel na empresa não permite esta ação' USING ERRCODE = '42501';
  END IF;
  RETURN _c;
END $$;

-- ───────────── RLS ─────────────
ALTER TABLE public.sub_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_company_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_kyb_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_audit_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sub_companies, public.sub_company_members, public.sub_company_partners, public.sub_kyb_documents, public.sub_audit_log FROM anon, authenticated, public;
REVOKE ALL ON SEQUENCE public.sub_company_account_seq FROM anon, authenticated, public;
GRANT ALL ON public.sub_companies, public.sub_company_members, public.sub_company_partners, public.sub_kyb_documents, public.sub_audit_log TO service_role;

-- Colunas cifradas e impressões digitais ficam fora do GRANT (o painel lê os campos *_masked).
GRANT SELECT (id, account_number, legal_name, trade_name, website, segment, monthly_volume_band, ticket_band, cnpj_masked,
  rep_name, rep_cpf_masked, rep_role, address_cep, address_street, address_number, address_complement, address_district,
  address_city, address_state, status, status_reason, status_changed_at, account_mode, approval_one_cents, approval_two_cents,
  created_at, updated_at) ON public.sub_companies TO authenticated;
GRANT SELECT ON public.sub_company_members TO authenticated;
GRANT SELECT (id, company_id, name, cpf_masked, share_pct, is_representative, removed_at, created_at) ON public.sub_company_partners TO authenticated;
GRANT SELECT ON public.sub_kyb_documents TO authenticated;
GRANT SELECT ON public.sub_audit_log TO authenticated;

CREATE POLICY "sub: membro vê a empresa" ON public.sub_companies FOR SELECT TO authenticated
  USING (id = app_private.sub_company_of(auth.uid()));
CREATE POLICY "sub: membro vê a equipe" ON public.sub_company_members FOR SELECT TO authenticated
  USING (company_id = app_private.sub_company_of(auth.uid()) OR user_id = auth.uid());
CREATE POLICY "sub: membro vê os sócios" ON public.sub_company_partners FOR SELECT TO authenticated
  USING (company_id = app_private.sub_company_of(auth.uid()) AND app_private.sub_can(company_id, 'ver'));
CREATE POLICY "sub: admin da empresa vê os documentos" ON public.sub_kyb_documents FOR SELECT TO authenticated
  USING (app_private.sub_can(company_id, 'empresa'));
CREATE POLICY "sub: admin da empresa vê a auditoria" ON public.sub_audit_log FOR SELECT TO authenticated
  USING (app_private.sub_can(company_id, 'equipe'));

-- ───────────── storage: KYB no bucket privado existente ─────────────
-- Caminho: kyb/<empresa>/<tipo>_<aleatório>.<ext>; nada de subpasta; só enquanto a empresa está em análise ou com pendência.
CREATE OR REPLACE FUNCTION app_private.sub_kyb_path_company(_name text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN split_part(_name, '/', 1) = 'kyb'
               AND split_part(_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN split_part(_name, '/', 2)::uuid END;
$$;

CREATE OR REPLACE FUNCTION app_private.sub_kyb_editable(_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sub_companies c WHERE c.id = _company AND c.status IN ('em_analise','pendencia'));
$$;

CREATE POLICY "KYB sub: admin da empresa envia" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'kyc-documents'
    AND app_private.sub_kyb_path_company(name) IS NOT NULL
    AND app_private.sub_kyb_path_company(name) = app_private.sub_company_of(auth.uid())
    AND app_private.sub_can(app_private.sub_kyb_path_company(name), 'empresa')
    AND app_private.sub_kyb_editable(app_private.sub_kyb_path_company(name))
    AND split_part(name, '/', 3) ~ '^(contrato_social|cartao_cnpj|comprovante_endereco|politica_pld|politica_kyc|procuracao|socio_documento|socio_selfie)_[A-Za-z0-9]{4,40}\.(jpg|png|webp|pdf)$'
    AND split_part(name, '/', 4) = ''
  );
CREATE POLICY "KYB sub: admin da empresa e equipe da Sub leem" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'kyc-documents'
    AND app_private.sub_kyb_path_company(name) IS NOT NULL
    AND (app_private.sub_can(app_private.sub_kyb_path_company(name), 'empresa') OR app_private.has_role(auth.uid(), 'admin'))
  );

-- ───────────── cadastro: cria a empresa a partir do metadado ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_bootstrap_signup(_uid uuid, _email text, _meta jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app_private, extensions AS $$
DECLARE
  _doc text := regexp_replace(coalesce(_meta->>'document_number', ''), '\D', '', 'g');
  _kyb jsonb := CASE WHEN jsonb_typeof(_meta->'sub_kyb') = 'object' THEN _meta->'sub_kyb' END;
  _company uuid;
  _p jsonb;
  _cpf text;
  _n int := 0;
  _rep_cpf text;
  _a jsonb;
BEGIN
  IF length(_doc) <> 14 OR NOT app_private.sub_valid_doc(_doc) THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM sub_company_members WHERE user_id = _uid AND status = 'ativo') THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM sub_companies WHERE cnpj_fingerprint = app_private.sub_fingerprint(_doc)) THEN RETURN NULL; END IF;

  INSERT INTO sub_companies (owner_user_id, legal_name, cnpj_enc, cnpj_fingerprint, cnpj_masked, rep_name)
  VALUES (_uid,
          coalesce(nullif(left(btrim(regexp_replace(coalesce(_meta->>'company_name', ''), '\s+', ' ', 'g')), 160), ''), 'Razão social não informada'),
          app_private.sub_encrypt(_doc), app_private.sub_fingerprint(_doc), public.mask_pix('cnpj', _doc),
          nullif(left(btrim(coalesce(_meta->>'full_name', '')), 120), ''))
  RETURNING id INTO _company;
  INSERT INTO sub_company_members (company_id, user_id, role, is_owner) VALUES (_company, _uid, 'admin', true);

  IF _kyb IS NOT NULL THEN
    BEGIN
      _a := CASE WHEN jsonb_typeof(_kyb->'address') = 'object' THEN _kyb->'address' ELSE '{}'::jsonb END;
      _rep_cpf := regexp_replace(coalesce(_kyb->'representative'->>'cpf', ''), '\D', '', 'g');
      UPDATE sub_companies SET
        trade_name = nullif(left(btrim(coalesce(_kyb->>'trade_name', '')), 120), ''),
        website = CASE WHEN (_kyb->>'website') ~ '^https://[^\s]+$' AND length(_kyb->>'website') <= 254 THEN _kyb->>'website' END,
        segment = CASE WHEN _kyb->>'segment' IN ('gateway','intermediador','marketplace','ecommerce','outro') THEN _kyb->>'segment' END,
        monthly_volume_band = CASE WHEN _kyb->>'monthly_volume_band' IN ('ate_500k','500k_2m','2m_10m','10m_50m','acima_50m') THEN _kyb->>'monthly_volume_band' END,
        ticket_band = CASE WHEN _kyb->>'ticket_band' IN ('ate_50','50_200','200_1000','acima_1000') THEN _kyb->>'ticket_band' END,
        rep_cpf_enc = CASE WHEN app_private.sub_valid_doc(_rep_cpf) AND length(_rep_cpf) = 11 THEN app_private.sub_encrypt(_rep_cpf) END,
        rep_cpf_masked = CASE WHEN app_private.sub_valid_doc(_rep_cpf) AND length(_rep_cpf) = 11 THEN public.mask_pix('cpf', _rep_cpf) END,
        rep_role = nullif(left(btrim(coalesce(_kyb->'representative'->>'role', '')), 60), ''),
        address_cep = CASE WHEN (_a->>'cep') ~ '^\d{8}$' THEN _a->>'cep' END,
        address_street = nullif(left(btrim(coalesce(_a->>'street', '')), 120), ''),
        address_number = nullif(left(btrim(coalesce(_a->>'number', '')), 10), ''),
        address_complement = nullif(left(btrim(coalesce(_a->>'complement', '')), 60), ''),
        address_district = nullif(left(btrim(coalesce(_a->>'district', '')), 80), ''),
        address_city = nullif(left(btrim(coalesce(_a->>'city', '')), 80), ''),
        address_state = CASE WHEN (_a->>'state') ~ '^[A-Z]{2}$' THEN _a->>'state' END
      WHERE id = _company;

      -- Mesmo endereço no perfil (a aba Empresa edita o endereço por lá).
      UPDATE profiles SET
        zip_code = coalesce(zip_code, CASE WHEN (_a->>'cep') ~ '^\d{8}$' THEN _a->>'cep' END),
        street = coalesce(street, nullif(left(btrim(coalesce(_a->>'street', '')), 120), '')),
        street_number = coalesce(street_number, nullif(left(btrim(coalesce(_a->>'number', '')), 10), '')),
        complement = coalesce(complement, nullif(left(btrim(coalesce(_a->>'complement', '')), 60), '')),
        neighborhood = coalesce(neighborhood, nullif(left(btrim(coalesce(_a->>'district', '')), 80), '')),
        city = coalesce(city, nullif(left(btrim(coalesce(_a->>'city', '')), 80), '')),
        state = coalesce(state, CASE WHEN (_a->>'state') ~ '^[A-Z]{2}$' THEN _a->>'state' END)
      WHERE user_id = _uid;

      FOR _p IN SELECT value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_kyb->'partners') = 'array' THEN _kyb->'partners' ELSE '[]'::jsonb END) LOOP
        EXIT WHEN _n >= 10;
        _cpf := regexp_replace(coalesce(_p->>'cpf', ''), '\D', '', 'g');
        CONTINUE WHEN length(_cpf) <> 11 OR NOT app_private.sub_valid_doc(_cpf);
        CONTINUE WHEN char_length(btrim(coalesce(_p->>'name', ''))) < 4;
        CONTINUE WHEN NOT (coalesce(_p->>'share_pct', '') ~ '^\d{1,3}(\.\d{1,2})?$') OR (_p->>'share_pct')::numeric <= 0 OR (_p->>'share_pct')::numeric > 100;
        INSERT INTO sub_company_partners (company_id, name, cpf_enc, cpf_fingerprint, cpf_masked, share_pct, is_representative, created_by)
        VALUES (_company, left(btrim(_p->>'name'), 120), app_private.sub_encrypt(_cpf), app_private.sub_fingerprint(_cpf),
                public.mask_pix('cpf', _cpf), (_p->>'share_pct')::numeric, _cpf = _rep_cpf, _uid)
        ON CONFLICT DO NOTHING;
        _n := _n + 1;
      END LOOP;
    EXCEPTION WHEN others THEN
      RAISE WARNING 'sub_bootstrap_signup: dados extras do KYB não gravados (%)', SQLERRM;
    END;
  END IF;

  INSERT INTO sub_audit_log (company_id, actor_user_id, action, object_type, object_id, details)
  VALUES (_company, _uid, 'empresa.cadastrada', 'empresa', _company::text,
          jsonb_build_object('com_dados_kyb', _kyb IS NOT NULL, 'socios', _n));
  RETURN _company;
END $$;
REVOKE ALL ON FUNCTION app_private.sub_bootstrap_signup(uuid, text, jsonb) FROM public, anon, authenticated;

-- handle_new_user: igual ao anterior + ON CONFLICT (perfil/papel) + empresa da Sub + tira o KYB do metadado.
-- Conferido (transação desfeita): cadastro com KYB cria perfil, papel, signup_info, empresa, membro e sócios; sem metadado
-- cria só perfil/papel; mesmo CNPJ de novo é recusado pelo índice único do perfil (regra que já existia).
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _doc_type text := COALESCE(NEW.raw_user_meta_data->>'document_type', 'cpf');
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name, nickname, document_number, document_type, phone)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'nickname', ''),
    COALESCE(NEW.raw_user_meta_data->>'document_number', NULL),
    _doc_type,
    COALESCE(NEW.raw_user_meta_data->>'phone', NULL)
  )
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.seller_signup_info (user_id, company_name, business_segment, monthly_revenue_band, referral_source)
  VALUES (
    NEW.id,
    CASE WHEN _doc_type = 'cnpj' THEN app_private.signup_company_name(NEW.raw_user_meta_data->>'company_name') END,
    app_private.signup_choice(NEW.raw_user_meta_data->>'segment',
      ARRAY['infoproduto','mentoria','comunidade','ebook','software','servico','fisico','outro']),
    app_private.signup_choice(NEW.raw_user_meta_data->>'monthly_revenue_band',
      ARRAY['ate_10k','10k_50k','50k_200k','acima_200k']),
    app_private.signup_choice(NEW.raw_user_meta_data->>'referral_source',
      ARRAY['instagram','indicacao','youtube','pesquisa','tiktok','outro'])
  )
  ON CONFLICT (user_id) DO NOTHING;

  -- CoinPag Sub: empresa, dono como membro e sócios (CNPJ); dados do KYB saem do metadado depois de gravados.
  -- Nunca derruba o cadastro: se a parte da Sub falhar, a conta nasce sem empresa e o erro vai para o log do banco.
  BEGIN
    PERFORM app_private.sub_bootstrap_signup(NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data, '{}'::jsonb));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'handle_new_user: empresa da Sub não criada (%)', SQLERRM;
  END;
  IF NEW.raw_user_meta_data ? 'sub_kyb' THEN
    UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data - 'sub_kyb' WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ───────────── RPCs da conta da empresa (/perfil) ─────────────
CREATE OR REPLACE FUNCTION app_private.get_my_sub_company() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid; _m sub_company_members; _co sub_companies; _docs jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501'; END IF;
  _c := app_private.sub_company_of(auth.uid());
  IF _c IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO _m FROM sub_company_members WHERE company_id = _c AND user_id = auth.uid() AND status = 'ativo';
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  IF 'empresa' = ANY (app_private.sub_role_permissions(_m.role)) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'doc_type', d.doc_type, 'partner_id', d.partner_id, 'file_name', d.file_name,
             'size_bytes', d.size_bytes, 'status', d.status, 'review_reason', d.review_reason, 'storage_path', d.storage_path, 'created_at', d.created_at)
             ORDER BY d.created_at DESC), '[]'::jsonb)
      INTO _docs FROM sub_kyb_documents d WHERE d.company_id = _c AND d.status <> 'substituido';
  END IF;
  RETURN jsonb_build_object(
    'company', jsonb_build_object(
      'id', _co.id, 'account_number', _co.account_number, 'legal_name', _co.legal_name, 'trade_name', _co.trade_name,
      'website', _co.website, 'segment', _co.segment, 'monthly_volume_band', _co.monthly_volume_band, 'ticket_band', _co.ticket_band,
      'cnpj_masked', _co.cnpj_masked, 'rep_name', _co.rep_name, 'rep_cpf_masked', _co.rep_cpf_masked, 'rep_role', _co.rep_role,
      'address', jsonb_build_object('cep', _co.address_cep, 'street', _co.address_street, 'number', _co.address_number,
        'complement', _co.address_complement, 'district', _co.address_district, 'city', _co.address_city, 'state', _co.address_state),
      'status', _co.status, 'status_reason', _co.status_reason, 'account_mode', _co.account_mode,
      'approval_one_cents', _co.approval_one_cents, 'approval_two_cents', _co.approval_two_cents, 'created_at', _co.created_at),
    'partners', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'cpf_masked', p.cpf_masked,
                   'share_pct', p.share_pct, 'is_representative', p.is_representative) ORDER BY p.created_at), '[]'::jsonb)
                 FROM sub_company_partners p WHERE p.company_id = _c AND p.removed_at IS NULL),
    'documents', _docs,
    'me', jsonb_build_object('member_id', _m.id, 'role', _m.role, 'is_owner', _m.is_owner,
                             'approval_limit_cents', _m.approval_limit_cents, 'permissions', to_jsonb(app_private.sub_role_permissions(_m.role)))
  );
END $$;

-- Dados editáveis enquanto a análise não termina (razão social e CNPJ não: mudam só por pedido com documento).
CREATE OR REPLACE FUNCTION app_private.sub_update_company(_patch jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('empresa'); _a jsonb;
BEGIN
  IF jsonb_typeof(_patch) <> 'object' THEN RAISE EXCEPTION 'dados inválidos'; END IF;
  IF NOT app_private.sub_kyb_editable(_c) THEN RAISE EXCEPTION 'os dados só mudam por pedido ao suporte depois da análise'; END IF;
  IF (_patch ? 'website') AND _patch->>'website' IS NOT NULL AND NOT ((_patch->>'website') ~ '^https://[^\s]+$') THEN RAISE EXCEPTION 'site precisa começar com https://'; END IF;
  _a := CASE WHEN jsonb_typeof(_patch->'address') = 'object' THEN _patch->'address' END;
  UPDATE sub_companies SET
    trade_name = CASE WHEN _patch ? 'trade_name' THEN nullif(left(btrim(coalesce(_patch->>'trade_name', '')), 120), '') ELSE trade_name END,
    website = CASE WHEN _patch ? 'website' THEN nullif(_patch->>'website', '') ELSE website END,
    segment = CASE WHEN _patch ? 'segment' THEN _patch->>'segment' ELSE segment END,
    monthly_volume_band = CASE WHEN _patch ? 'monthly_volume_band' THEN _patch->>'monthly_volume_band' ELSE monthly_volume_band END,
    ticket_band = CASE WHEN _patch ? 'ticket_band' THEN _patch->>'ticket_band' ELSE ticket_band END,
    rep_role = CASE WHEN _patch ? 'rep_role' THEN nullif(left(btrim(coalesce(_patch->>'rep_role', '')), 60), '') ELSE rep_role END,
    address_cep = CASE WHEN _a IS NOT NULL THEN nullif(regexp_replace(coalesce(_a->>'cep', ''), '\D', '', 'g'), '') ELSE address_cep END,
    address_street = CASE WHEN _a IS NOT NULL THEN nullif(btrim(coalesce(_a->>'street', '')), '') ELSE address_street END,
    address_number = CASE WHEN _a IS NOT NULL THEN nullif(btrim(coalesce(_a->>'number', '')), '') ELSE address_number END,
    address_complement = CASE WHEN _a IS NOT NULL THEN nullif(btrim(coalesce(_a->>'complement', '')), '') ELSE address_complement END,
    address_district = CASE WHEN _a IS NOT NULL THEN nullif(btrim(coalesce(_a->>'district', '')), '') ELSE address_district END,
    address_city = CASE WHEN _a IS NOT NULL THEN nullif(btrim(coalesce(_a->>'city', '')), '') ELSE address_city END,
    address_state = CASE WHEN _a IS NOT NULL THEN nullif(upper(btrim(coalesce(_a->>'state', ''))), '') ELSE address_state END
  WHERE id = _c;
  PERFORM app_private.sub_audit(_c, 'empresa.dados_alterados', 'empresa', _c::text, jsonb_build_object('campos', (SELECT jsonb_agg(k) FROM jsonb_object_keys(_patch) k)));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_add_partner(_name text, _cpf text, _share_pct numeric) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('empresa'); _d text := regexp_replace(coalesce(_cpf, ''), '\D', '', 'g'); _id uuid; _total numeric;
BEGIN
  IF NOT app_private.sub_kyb_editable(_c) THEN RAISE EXCEPTION 'sócios só mudam por pedido ao suporte depois da análise'; END IF;
  IF length(_d) <> 11 OR NOT app_private.sub_valid_doc(_d) THEN RAISE EXCEPTION 'CPF inválido'; END IF;
  IF char_length(btrim(coalesce(_name, ''))) < 4 OR position(' ' IN btrim(_name)) = 0 THEN RAISE EXCEPTION 'informe nome e sobrenome'; END IF;
  IF _share_pct IS NULL OR _share_pct <= 0 OR _share_pct > 100 THEN RAISE EXCEPTION 'participação entre 0,01%% e 100%%'; END IF;
  IF (SELECT count(*) FROM sub_company_partners WHERE company_id = _c AND removed_at IS NULL) >= 10 THEN RAISE EXCEPTION 'no máximo 10 sócios'; END IF;
  SELECT coalesce(sum(share_pct), 0) INTO _total FROM sub_company_partners WHERE company_id = _c AND removed_at IS NULL;
  IF _total + _share_pct > 100 THEN RAISE EXCEPTION 'a soma das participações passaria de 100%%'; END IF;
  IF EXISTS (SELECT 1 FROM sub_company_partners WHERE company_id = _c AND removed_at IS NULL AND cpf_fingerprint = app_private.sub_fingerprint(_d)) THEN
    RAISE EXCEPTION 'este CPF já está na lista de sócios';
  END IF;
  INSERT INTO sub_company_partners (company_id, name, cpf_enc, cpf_fingerprint, cpf_masked, share_pct, created_by)
  VALUES (_c, left(regexp_replace(btrim(_name), '\s+', ' ', 'g'), 120), app_private.sub_encrypt(_d), app_private.sub_fingerprint(_d), public.mask_pix('cpf', _d), round(_share_pct, 2), auth.uid())
  RETURNING id INTO _id;
  PERFORM app_private.sub_audit(_c, 'empresa.socio_incluido', 'socio', _id::text, jsonb_build_object('participacao', _share_pct));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_remove_partner(_partner uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('empresa');
BEGIN
  IF NOT app_private.sub_kyb_editable(_c) THEN RAISE EXCEPTION 'sócios só mudam por pedido ao suporte depois da análise'; END IF;
  UPDATE sub_company_partners SET removed_at = now(), removed_by = auth.uid() WHERE id = _partner AND company_id = _c AND removed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'sócio não encontrado'; END IF;
  UPDATE sub_kyb_documents SET status = 'substituido' WHERE partner_id = _partner AND status IN ('enviado','recusado');
  PERFORM app_private.sub_audit(_c, 'empresa.socio_removido', 'socio', _partner::text, '{}'::jsonb);
END $$;

-- Registra um arquivo já enviado ao bucket (confere que ele existe e é da empresa); o anterior do mesmo tipo vira "substituído".
CREATE OR REPLACE FUNCTION app_private.sub_register_kyb_document(_doc_type text, _storage_path text, _partner uuid DEFAULT NULL, _file_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _c uuid := app_private.sub_require('empresa'); _obj record; _id uuid;
BEGIN
  IF NOT app_private.sub_kyb_editable(_c) THEN RAISE EXCEPTION 'documentos só mudam durante a análise'; END IF;
  IF app_private.sub_kyb_path_company(_storage_path) IS DISTINCT FROM _c OR split_part(_storage_path, '/', 3) NOT LIKE _doc_type || '\_%' THEN
    RAISE EXCEPTION 'caminho do arquivo não confere';
  END IF;
  IF (_doc_type LIKE 'socio_%') <> (_partner IS NOT NULL) THEN RAISE EXCEPTION 'documento de sócio precisa do sócio'; END IF;
  IF _partner IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sub_company_partners WHERE id = _partner AND company_id = _c AND removed_at IS NULL) THEN
    RAISE EXCEPTION 'sócio não encontrado';
  END IF;
  SELECT o.name, (o.metadata->>'size')::int AS size, o.metadata->>'mimetype' AS mime INTO _obj
    FROM storage.objects o WHERE o.bucket_id = 'kyc-documents' AND o.name = _storage_path;
  IF NOT FOUND THEN RAISE EXCEPTION 'arquivo não encontrado no envio'; END IF;
  UPDATE sub_kyb_documents SET status = 'substituido'
   WHERE company_id = _c AND doc_type = _doc_type AND partner_id IS NOT DISTINCT FROM _partner AND status IN ('enviado','recusado');
  INSERT INTO sub_kyb_documents (company_id, partner_id, doc_type, storage_path, file_name, size_bytes, mime, uploaded_by)
  VALUES (_c, _partner, _doc_type, _storage_path, left(_file_name, 200), _obj.size, _obj.mime, auth.uid())
  RETURNING id INTO _id;
  PERFORM app_private.sub_audit(_c, 'kyb.documento_enviado', 'documento', _id::text, jsonb_build_object('tipo', _doc_type, 'socio', _partner));
  RETURN _id;
END $$;

-- wrappers públicos (SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.get_my_sub_company() RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.get_my_sub_company(); $$;
CREATE OR REPLACE FUNCTION public.sub_update_company(_patch jsonb) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_update_company(_patch); $$;
CREATE OR REPLACE FUNCTION public.sub_add_partner(_name text, _cpf text, _share_pct numeric) RETURNS uuid LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_add_partner(_name, _cpf, _share_pct); $$;
CREATE OR REPLACE FUNCTION public.sub_remove_partner(_partner uuid) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_remove_partner(_partner); $$;
CREATE OR REPLACE FUNCTION public.sub_register_kyb_document(_doc_type text, _storage_path text, _partner uuid DEFAULT NULL, _file_name text DEFAULT NULL) RETURNS uuid LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_register_kyb_document(_doc_type, _storage_path, _partner, _file_name); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.get_my_sub_company()', 'public.get_my_sub_company()',
    'app_private.sub_update_company(jsonb)', 'public.sub_update_company(jsonb)',
    'app_private.sub_add_partner(text,text,numeric)', 'public.sub_add_partner(text,text,numeric)',
    'app_private.sub_remove_partner(uuid)', 'public.sub_remove_partner(uuid)',
    'app_private.sub_register_kyb_document(text,text,uuid,text)', 'public.sub_register_kyb_document(text,text,uuid,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  -- apoio: usado pelas políticas (authenticated precisa executar), nunca por anon
  FOREACH f IN ARRAY ARRAY['app_private.sub_company_of(uuid)', 'app_private.sub_can(uuid,text)', 'app_private.sub_role_permissions(text)',
    'app_private.sub_kyb_path_company(text)', 'app_private.sub_kyb_editable(uuid)', 'app_private.sub_require(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  -- internas: só o próprio banco (SECURITY DEFINER) e o service role
  FOREACH f IN ARRAY ARRAY['app_private.sub_encrypt(text)', 'app_private.sub_fingerprint(text)', 'app_private.sub_audit(uuid,text,text,text,jsonb)', 'app_private.sub_bootstrap_signup(uuid,text,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;
