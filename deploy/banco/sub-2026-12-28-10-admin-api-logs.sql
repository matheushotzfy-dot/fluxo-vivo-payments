-- CoinPag Sub, painel da operação: Logs de API da carteira inteira (só leitura, só papel admin).
-- Lê public.sub_api_logs (banco 2, b2-03) de todas as empresas, 30 dias, em produção e teste.
-- Não devolve os corpos (request_masked/response_masked): a lista mostra rota, código, tempo, IP, erro e a chave.
-- Aplicado no projeto "sub gateway" em 2026-12-28 por query_database.

CREATE OR REPLACE FUNCTION app_private.sub_admin_api_logs_page(_env text DEFAULT 'producao', _status text DEFAULT 'all', _search text DEFAULT NULL,
  _company uuid DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 25)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _pg int := greatest(coalesce(_page, 1), 1);
  _q text := nullif(btrim(coalesce(_search, '')), ''); _res jsonb;
BEGIN
  PERFORM app_private.assert_admin();
  IF coalesce(_env, 'producao') NOT IN ('producao', 'teste', 'todos') THEN RAISE EXCEPTION 'ambiente inválido' USING ERRCODE = '22023'; END IF;
  IF length(_q) > 120 THEN _q := left(_q, 120); END IF;
  WITH base AS (
    SELECT l.*, c.trade_name, c.legal_name, c.owner_user_id FROM public.sub_api_logs l LEFT JOIN public.sub_companies c ON c.id = l.company_id
     WHERE (coalesce(_env, 'producao') = 'todos' OR l.environment = coalesce(_env, 'producao'))
       AND (_company IS NULL OR l.company_id = _company) AND l.created_at > now() - interval '30 days'
  ), filt AS (
    SELECT * FROM base
     WHERE (_status IS NULL OR _status = 'all' OR (_status = 'ok' AND status < 400) OR (_status = '4xx' AND status BETWEEN 400 AND 499) OR (_status = '5xx' AND status >= 500))
       AND (_q IS NULL OR route ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%' OR request_id = _q OR error_code ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%'
            OR ip = _q OR coalesce(trade_name, legal_name, '') ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%' OR client_id_prefix = _q)
  )
  SELECT jsonb_build_object(
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', x.id, 'at', x.created_at, 'environment', x.environment, 'request_id', x.request_id, 'method', x.method, 'route', x.route, 'path', x.path,
        'status', x.status, 'latency_ms', x.latency_ms, 'ip', x.ip, 'error_code', x.error_code, 'idempotency_key', x.idempotency_key,
        'credential', jsonb_build_object('name', x.credential_name, 'prefix', x.client_id_prefix),
        'company', jsonb_build_object('id', x.company_id, 'name', coalesce(x.trade_name, x.legal_name), 'owner_user_id', x.owner_user_id)) ORDER BY x.created_at DESC)
      FROM (SELECT * FROM filt ORDER BY created_at DESC OFFSET (_pg - 1) * _ps LIMIT _ps) x), '[]'::jsonb),
    'total', (SELECT count(*) FROM filt),
    'counts', jsonb_build_object('all', (SELECT count(*) FROM base), 'ok', (SELECT count(*) FROM base WHERE status < 400),
      'c4', (SELECT count(*) FROM base WHERE status BETWEEN 400 AND 499), 'c5', (SELECT count(*) FROM base WHERE status >= 500)),
    'summary', jsonb_build_object(
      'last24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours'),
      'p95_ms', (SELECT round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int FROM base WHERE created_at > now() - interval '24 hours'),
      'errors24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours' AND status >= 400),
      'c5_24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours' AND status >= 500),
      'companies24h', (SELECT count(DISTINCT company_id) FROM base WHERE created_at > now() - interval '24 hours'),
      'ip_blocked24h', (SELECT count(*) FROM base WHERE created_at > now() - interval '24 hours' AND error_code = 'ip_nao_liberado'))
  ) INTO _res;
  RETURN _res;
END $$;

CREATE OR REPLACE FUNCTION public.sub_admin_api_logs_page(_env text DEFAULT 'producao', _status text DEFAULT 'all', _search text DEFAULT NULL,
  _company uuid DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 25)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_admin_api_logs_page(_env, _status, _search, _company, _page, _page_size) $$;

REVOKE ALL ON FUNCTION app_private.sub_admin_api_logs_page(text, text, text, uuid, int, int), public.sub_admin_api_logs_page(text, text, text, uuid, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_admin_api_logs_page(text, text, text, uuid, int, int), public.sub_admin_api_logs_page(text, text, text, uuid, int, int) TO authenticated, service_role;
