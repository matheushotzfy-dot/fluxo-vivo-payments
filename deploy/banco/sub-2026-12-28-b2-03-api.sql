-- CoinPag Sub, banco 2 (dinheiro e API) — 28/12/2026 — item 4 (API pública para as gateways)
--
-- Por quê: a edge `sub-api` autentica as gateways por credencial da EMPRESA e por ambiente (produção `cps_live_…`,
-- teste `cps_test_…`), troca client_id/segredo por um token de 1 h (OAuth2 client credentials), exige assinatura
-- HMAC nas rotas de dinheiro com um segundo segredo, guarda a resposta por Idempotency-Key (24 h) e registra cada
-- chamada com os corpos mascarados (30 dias).
-- Segredos: o client_secret só existe como HMAC com pepper (API_KEY_PEPPER, segredo da função); o segredo de
-- assinatura precisa ser recuperável para conferir o HMAC, então fica cifrado (sub_encrypt) e só a função de serviço
-- o lê. O navegador nunca recebe hash nem segredo, só o prefixo.

BEGIN;

CREATE TABLE IF NOT EXISTS public.sub_api_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  client_id text NOT NULL UNIQUE CHECK (client_id ~ '^cps_(live|test)_[A-Za-z0-9]{24}$'),
  secret_hash text NOT NULL CHECK (secret_hash ~ '^[0-9a-f]{64}$'),
  secret_prefix text NOT NULL CHECK (char_length(secret_prefix) BETWEEN 4 AND 16),
  signing_secret_enc bytea NOT NULL,
  scopes text[] NOT NULL,
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa','pausada','revogada')),
  expires_at timestamptz,
  last_used_at timestamptz,
  created_by uuid,
  revoked_at timestamptz,
  revoked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sub_api_credentials_env_chk CHECK ((environment = 'producao') = (client_id LIKE 'cps_live_%'))
);
CREATE INDEX IF NOT EXISTS sub_api_credentials_company_idx ON public.sub_api_credentials (company_id, environment);

CREATE TABLE IF NOT EXISTS public.sub_api_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  credential_id uuid NOT NULL REFERENCES public.sub_api_credentials(id),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  environment text NOT NULL,
  scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_api_tokens_exp_idx ON public.sub_api_tokens (expires_at);

CREATE TABLE IF NOT EXISTS public.sub_api_idempotency (
  company_id uuid NOT NULL REFERENCES public.sub_companies(id),
  environment text NOT NULL,
  key text NOT NULL CHECK (char_length(key) BETWEEN 10 AND 64),
  method text NOT NULL,
  route text NOT NULL,
  body_hash text NOT NULL,
  status text NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento','concluida')),
  response_status int,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  PRIMARY KEY (company_id, environment, key)
);
CREATE INDEX IF NOT EXISTS sub_api_idempotency_exp_idx ON public.sub_api_idempotency (expires_at);

-- Assinatura usada (recusa repetição dentro da janela de 5 min).
CREATE TABLE IF NOT EXISTS public.sub_api_nonces (
  credential_id uuid NOT NULL,
  signature text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (credential_id, signature)
);

CREATE TABLE IF NOT EXISTS public.sub_api_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id uuid REFERENCES public.sub_companies(id),
  credential_id uuid,
  credential_name text,
  client_id_prefix text,
  environment text,
  request_id text NOT NULL,
  method text NOT NULL,
  route text NOT NULL,
  path text,
  status int NOT NULL,
  latency_ms int,
  ip text,
  user_agent text,
  idempotency_key text,
  error_code text,
  request_masked jsonb,
  response_masked jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_api_logs_company_idx ON public.sub_api_logs (company_id, created_at DESC);

ALTER TABLE public.sub_api_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_api_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_api_idempotency ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_api_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_api_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_api_credentials, public.sub_api_tokens, public.sub_api_idempotency, public.sub_api_nonces, public.sub_api_logs FROM anon, authenticated;
GRANT SELECT (id, company_id, environment, name, client_id, secret_prefix, scopes, status, expires_at, last_used_at, created_by, revoked_at, created_at)
  ON public.sub_api_credentials TO authenticated;
GRANT SELECT ON public.sub_api_logs TO authenticated;
DROP POLICY IF EXISTS sub_api_credentials_read ON public.sub_api_credentials;
CREATE POLICY sub_api_credentials_read ON public.sub_api_credentials FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'dev'));
DROP POLICY IF EXISTS sub_api_logs_read ON public.sub_api_logs;
CREATE POLICY sub_api_logs_read ON public.sub_api_logs FOR SELECT TO authenticated USING (company_id IS NOT NULL AND app_private.sub_can(company_id, 'dev'));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sub_api_credentials, public.sub_api_tokens, public.sub_api_idempotency, public.sub_api_nonces TO service_role;
GRANT SELECT, INSERT, DELETE ON public.sub_api_logs TO service_role;

-- Credencial: escopos só diminuem, revogada não volta, validade não estende, segredo e client_id não mudam.
CREATE OR REPLACE FUNCTION app_private.sub_api_credentials_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.client_id <> OLD.client_id OR NEW.secret_hash <> OLD.secret_hash OR NEW.signing_secret_enc <> OLD.signing_secret_enc
     OR NEW.company_id <> OLD.company_id OR NEW.environment <> OLD.environment THEN
    RAISE EXCEPTION 'credencial não pode mudar de dono, ambiente ou segredo' USING ERRCODE = '42501';
  END IF;
  IF NOT (NEW.scopes <@ OLD.scopes) THEN RAISE EXCEPTION 'escopos só podem diminuir' USING ERRCODE = '42501'; END IF;
  IF OLD.status = 'revogada' AND NEW.status <> 'revogada' THEN RAISE EXCEPTION 'credencial revogada não volta' USING ERRCODE = '42501'; END IF;
  IF OLD.expires_at IS NOT NULL AND (NEW.expires_at IS NULL OR NEW.expires_at > OLD.expires_at) THEN RAISE EXCEPTION 'validade não pode aumentar' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_api_credentials_guard ON public.sub_api_credentials;
CREATE TRIGGER trg_sub_api_credentials_guard BEFORE UPDATE ON public.sub_api_credentials FOR EACH ROW EXECUTE FUNCTION app_private.sub_api_credentials_guard();

/* Escopos que existem (api.md 2.5) e que a API desta versão aplica. */
CREATE OR REPLACE FUNCTION app_private.sub_api_scopes() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT ARRAY['cobrancas.ler','cobrancas.escrever','devolucoes.escrever','envios.ler','envios.escrever','lotes.escrever','saldo.ler','extrato.ler']
$$;

/*
 * Cria a credencial (painel: membro com `dev`; produção só com empresa aprovada). Quem chama (edge) gerou client_id,
 * segredo e segredo de assinatura e manda só o HMAC do segredo. Limite de 10 credenciais ativas por ambiente.
 */
CREATE OR REPLACE FUNCTION app_private.sub_api_credential_create(_env text, _name text, _scopes text[], _client_id text, _secret_hash text,
  _secret_prefix text, _signing_secret text, _days int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('dev'); _st text; _id uuid; _sc text[];
BEGIN
  PERFORM app_private.assert_recent_auth();
  SELECT status INTO _st FROM public.sub_companies WHERE id = _c;
  IF _env = 'producao' AND _st <> 'ativa' THEN RAISE EXCEPTION 'empresa_nao_aprovada' USING ERRCODE = '42501'; END IF;
  IF (SELECT count(*) FROM public.sub_api_credentials WHERE company_id = _c AND environment = _env AND status <> 'revogada') >= 10 THEN
    RAISE EXCEPTION 'limite de 10 credenciais por ambiente' USING ERRCODE = 'P0001';
  END IF;
  SELECT array_agg(DISTINCT s) INTO _sc FROM unnest(_scopes) s WHERE s = ANY (app_private.sub_api_scopes());
  IF _sc IS NULL OR array_length(_sc, 1) IS NULL THEN RAISE EXCEPTION 'escolha pelo menos um escopo' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.sub_api_credentials (company_id, environment, name, client_id, secret_hash, secret_prefix, signing_secret_enc, scopes, expires_at, created_by)
  VALUES (_c, _env, btrim(_name), _client_id, _secret_hash, _secret_prefix, app_private.sub_encrypt(_signing_secret), _sc,
          CASE WHEN _days IS NULL THEN NULL ELSE now() + make_interval(days => least(greatest(_days, 1), 730)) END, auth.uid())
  RETURNING id INTO _id;
  PERFORM app_private.sub_audit(_c, 'api_credencial_criar', 'api_credencial', _id::text, jsonb_build_object('ambiente', _env, 'escopos', _sc, 'nome', _name));
  RETURN jsonb_build_object('id', _id, 'escopos', _sc);
END $$;

/* Pausar, reativar (se não revogada) ou revogar, pelo painel. Revogar apaga os tokens na hora. */
CREATE OR REPLACE FUNCTION app_private.sub_api_credential_set(_id uuid, _status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('dev');
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF _status NOT IN ('ativa','pausada','revogada') THEN RAISE EXCEPTION 'situação inválida' USING ERRCODE = '22023'; END IF;
  UPDATE public.sub_api_credentials SET status = _status, revoked_at = CASE WHEN _status = 'revogada' THEN now() ELSE revoked_at END,
    revoked_by = CASE WHEN _status = 'revogada' THEN auth.uid() ELSE revoked_by END WHERE id = _id AND company_id = _c;
  IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _status <> 'ativa' THEN DELETE FROM public.sub_api_tokens WHERE credential_id = _id; END IF;
  PERFORM app_private.sub_audit(_c, 'api_credencial_' || _status, 'api_credencial', _id::text, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.sub_api_credential_create(_env text, _name text, _scopes text[], _client_id text, _secret_hash text, _secret_prefix text, _signing_secret text, _days int)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_api_credential_create(_env, _name, _scopes, _client_id, _secret_hash, _secret_prefix, _signing_secret, _days) $$;
CREATE OR REPLACE FUNCTION public.sub_api_credential_set(_id uuid, _status text) RETURNS void
LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_api_credential_set(_id, _status) $$;

/* Para a edge: dados da credencial pelo client_id (com o segredo de assinatura decifrado) e da empresa. */
CREATE OR REPLACE FUNCTION app_private.sub_api_credential_lookup(_client_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', k.id, 'company_id', k.company_id, 'environment', k.environment, 'name', k.name, 'secret_hash', k.secret_hash,
    'signing_secret', public.decrypt_field(k.signing_secret_enc), 'scopes', k.scopes, 'status', k.status, 'expires_at', k.expires_at, 'company_status', c.status)
  FROM public.sub_api_credentials k JOIN public.sub_companies c ON c.id = k.company_id WHERE k.client_id = _client_id
$$;

CREATE OR REPLACE FUNCTION app_private.sub_api_token_lookup(_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('credential_id', k.id, 'company_id', k.company_id, 'environment', k.environment, 'name', k.name, 'client_id', k.client_id,
    'signing_secret', public.decrypt_field(k.signing_secret_enc), 'scopes', t.scopes, 'status', k.status, 'company_status', c.status)
  FROM public.sub_api_tokens t JOIN public.sub_api_credentials k ON k.id = t.credential_id JOIN public.sub_companies c ON c.id = k.company_id
  WHERE t.token_hash = _hash AND t.expires_at > now() AND k.status = 'ativa' AND (k.expires_at IS NULL OR k.expires_at > now())
$$;

/* Idempotência: reserva a chave (ou devolve a resposta guardada / conflito). */
CREATE OR REPLACE FUNCTION app_private.sub_api_idem_begin(_company uuid, _env text, _key text, _method text, _route text, _body_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.sub_api_idempotency;
BEGIN
  DELETE FROM public.sub_api_idempotency WHERE company_id = _company AND environment = _env AND key = _key AND expires_at < now();
  INSERT INTO public.sub_api_idempotency (company_id, environment, key, method, route, body_hash) VALUES (_company, _env, _key, _method, _route, _body_hash)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN jsonb_build_object('state', 'novo'); END IF;
  SELECT * INTO _r FROM public.sub_api_idempotency WHERE company_id = _company AND environment = _env AND key = _key;
  IF _r.body_hash <> _body_hash OR _r.method <> _method OR _r.route <> _route THEN RETURN jsonb_build_object('state', 'conflito'); END IF;
  IF _r.status = 'em_andamento' THEN RETURN jsonb_build_object('state', 'andamento'); END IF;
  RETURN jsonb_build_object('state', 'repetido', 'status', _r.response_status, 'body', _r.response_body);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_api_idem_finish(_company uuid, _env text, _key text, _status int, _body jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Erro do servidor (5XX) não fica guardado: a mesma chave pode tentar de novo.
  IF _status >= 500 THEN
    DELETE FROM public.sub_api_idempotency WHERE company_id = _company AND environment = _env AND key = _key AND status = 'em_andamento';
  ELSE
    UPDATE public.sub_api_idempotency SET status = 'concluida', response_status = _status, response_body = _body WHERE company_id = _company AND environment = _env AND key = _key;
  END IF;
END $$;

/* Limpeza (rodada pela varredura): tokens vencidos, idempotência de 24 h, assinaturas de 10 min, logs de 30 dias. */
CREATE OR REPLACE FUNCTION app_private.sub_api_cleanup() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a int; b int; c int; d int;
BEGIN
  DELETE FROM public.sub_api_tokens WHERE expires_at < now() - interval '1 hour'; GET DIAGNOSTICS a = ROW_COUNT;
  DELETE FROM public.sub_api_idempotency WHERE expires_at < now(); GET DIAGNOSTICS b = ROW_COUNT;
  DELETE FROM public.sub_api_nonces WHERE created_at < now() - interval '10 minutes'; GET DIAGNOSTICS c = ROW_COUNT;
  DELETE FROM public.sub_api_logs WHERE id IN (SELECT id FROM public.sub_api_logs WHERE created_at < now() - interval '30 days' LIMIT 20000); GET DIAGNOSTICS d = ROW_COUNT;
  RETURN jsonb_build_object('tokens', a, 'idempotencia', b, 'assinaturas', c, 'logs', d);
END $$;

/* Saldo de teste: R$ 100.000,00 fictícios uma vez por empresa (ambiente de teste). */
CREATE OR REPLACE FUNCTION app_private.sub_sandbox_seed(_company uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM app_private.sub_ledger_post(_company, NULL, 'teste', 'disponivel', 10000000, 'ajuste', 'ajuste', NULL, gen_random_uuid(),
    'sandbox_seed:' || _company, 'Saldo fictício do ambiente de teste');
END $$;

/* Extrato (API e painel): lançamentos do razão, do mais novo para o mais velho. */
CREATE OR REPLACE FUNCTION app_private.sub_ledger_page(_company uuid, _env text, _from timestamptz, _to timestamptz, _subaccount text, _limit int, _before timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'data', l.created_at, 'tipo', l.kind, 'balde', l.bucket, 'valor', abs(l.amount_cents),
      'sentido', CASE WHEN l.amount_cents > 0 THEN 'credito' ELSE 'debito' END, 'saldo_apos', l.balance_after_cents, 'subconta_id', l.subaccount_id,
      'referencia', CASE WHEN l.ref_type IS NOT NULL THEN jsonb_build_object('tipo', l.ref_type, 'id', l.ref_id) END, 'e2e_id', l.e2e_id, 'descricao', l.description))
      ORDER BY l.created_at DESC), '[]'::jsonb)
  FROM (SELECT * FROM public.sub_ledger WHERE company_id = _company AND environment = _env AND created_at >= _from AND created_at <= _to
          AND (_before IS NULL OR created_at < _before)
          AND (_subaccount IS NULL OR (_subaccount = 'principal' AND subaccount_id IS NULL) OR subaccount_id::text = _subaccount)
        ORDER BY created_at DESC LIMIT least(greatest(coalesce(_limit, 50), 1), 200)) l
$$;

/* Painel: lista de logs da API com filtros (membro com `dev`). */
CREATE OR REPLACE FUNCTION app_private.sub_api_logs_page(_env text, _status text, _search text, _page int, _page_size int) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('dev'); _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _pg int := greatest(coalesce(_page, 1), 1);
  _q text := nullif(btrim(coalesce(_search, '')), ''); _res jsonb;
BEGIN
  WITH base AS (SELECT * FROM public.sub_api_logs WHERE company_id = _c AND (_env IS NULL OR _env = 'todos' OR environment = _env) AND created_at > now() - interval '30 days'),
  filt AS (SELECT * FROM base WHERE (_status IS NULL OR _status = 'all' OR (_status = 'ok' AND status < 300) OR (_status = '4xx' AND status BETWEEN 400 AND 499) OR (_status = '5xx' AND status >= 500))
    AND (_q IS NULL OR route ILIKE '%' || _q || '%' OR request_id = _q OR error_code ILIKE '%' || _q || '%' OR ip = _q OR idempotency_key = _q))
  SELECT jsonb_build_object(
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC) FROM (SELECT * FROM filt ORDER BY created_at DESC OFFSET (_pg - 1) * _ps LIMIT _ps) x), '[]'::jsonb),
    'total', (SELECT count(*) FROM filt),
    'counts', jsonb_build_object('all', (SELECT count(*) FROM base), 'ok', (SELECT count(*) FROM base WHERE status < 300),
      'c4', (SELECT count(*) FROM base WHERE status BETWEEN 400 AND 499), 'c5', (SELECT count(*) FROM base WHERE status >= 500)),
    'resumo', jsonb_build_object('ultimas_24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours'),
      'p95_ms', (SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FROM base WHERE created_at > now() - interval '24 hours'),
      'erros_24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours' AND status >= 400),
      'ip_bloqueado_24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours' AND error_code = 'ip_nao_liberado'))
  ) INTO _res;
  RETURN _res;
END $$;
CREATE OR REPLACE FUNCTION public.sub_api_logs_page(_env text, _status text, _search text, _page int, _page_size int) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_api_logs_page(_env, _status, _search, _page, _page_size) $$;

/* Portas da chave de serviço. */
CREATE OR REPLACE FUNCTION public.sub_svc_api_credential_lookup(_client_id text) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_api_credential_lookup(_client_id) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_api_token_lookup(_hash text) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_api_token_lookup(_hash) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_api_idem_begin(_company uuid, _env text, _key text, _method text, _route text, _body_hash text) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_api_idem_begin(_company, _env, _key, _method, _route, _body_hash) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_api_idem_finish(_company uuid, _env text, _key text, _status int, _body jsonb) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_api_idem_finish(_company, _env, _key, _status, _body) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_api_cleanup() RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_api_cleanup() $$;
CREATE OR REPLACE FUNCTION public.sub_svc_sandbox_seed(_company uuid) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_sandbox_seed(_company) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_ledger_page(_company uuid, _env text, _from timestamptz, _to timestamptz, _subaccount text, _limit int, _before timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_ledger_page(_company, _env, _from, _to, _subaccount, _limit, _before) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_ip_allowed(_company uuid, _env text, _ip text, _money boolean) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = public AS $$
BEGIN RETURN app_private.sub_ip_allowed(_company, _env, _ip::inet, _money); EXCEPTION WHEN invalid_text_representation THEN RETURN false; END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_api_credential_lookup(text)', 'app_private.sub_api_token_lookup(text)', 'app_private.sub_api_idem_begin(uuid, text, text, text, text, text)',
    'app_private.sub_api_idem_finish(uuid, text, text, int, jsonb)', 'app_private.sub_api_cleanup()', 'app_private.sub_sandbox_seed(uuid)',
    'app_private.sub_ledger_page(uuid, text, timestamptz, timestamptz, text, int, timestamptz)',
    'public.sub_svc_api_credential_lookup(text)', 'public.sub_svc_api_token_lookup(text)', 'public.sub_svc_api_idem_begin(uuid, text, text, text, text, text)',
    'public.sub_svc_api_idem_finish(uuid, text, text, int, jsonb)', 'public.sub_svc_api_cleanup()', 'public.sub_svc_sandbox_seed(uuid)',
    'public.sub_svc_ledger_page(uuid, text, timestamptz, timestamptz, text, int, timestamptz)', 'public.sub_svc_ip_allowed(uuid, text, text, boolean)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_api_credential_create(text, text, text[], text, text, text, text, int)', 'public.sub_api_credential_create(text, text, text[], text, text, text, text, int)',
    'app_private.sub_api_credential_set(uuid, text)', 'public.sub_api_credential_set(uuid, text)',
    'app_private.sub_api_logs_page(text, text, text, int, int)', 'public.sub_api_logs_page(text, text, text, int, int)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION app_private.sub_ip_allowed(uuid, text, inet, boolean) TO service_role;

COMMIT;
