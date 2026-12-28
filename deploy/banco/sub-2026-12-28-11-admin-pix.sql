-- CoinPag Sub, painel da operação: Transações Pix (cobranças) da carteira inteira, só leitura, só papel admin.
-- Lê public.sub_pix_charges (banco 2, b2-01) em produção, com a gateway, a subconta, o txid e o E2E; e conta os Pix
-- recebidos sem dono (public.sub_pix_received.status = 'sem_dono') no período. Nada aqui escreve.
-- Aplicado no projeto "sub gateway" em 2026-12-28 por query_database.

CREATE OR REPLACE FUNCTION app_private.sub_admin_pix_page(_from timestamptz, _to timestamptz, _status text DEFAULT 'todas', _search text DEFAULT NULL,
  _company uuid DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 25)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _pg int := greatest(coalesce(_page, 1), 1);
  _q text := nullif(left(btrim(coalesce(_search, '')), 120), ''); _like text; _res jsonb;
BEGIN
  PERFORM app_private.assert_admin();
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > interval '367 days' THEN RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023'; END IF;
  _like := '%' || replace(replace(coalesce(_q, ''), '%', '\%'), '_', '\_') || '%';
  WITH base AS (
    SELECT ch.*, c.trade_name, c.legal_name, c.owner_user_id, s.public_id AS sc_public, s.name AS sc_name
      FROM public.sub_pix_charges ch
      JOIN public.sub_companies c ON c.id = ch.company_id
      LEFT JOIN public.sub_subaccounts s ON s.id = ch.subaccount_id
     WHERE ch.environment = 'producao' AND ch.created_at >= _from AND ch.created_at < _to AND (_company IS NULL OR ch.company_id = _company)
  ), filt AS (
    SELECT * FROM base
     WHERE (coalesce(_status, 'todas') = 'todas'
            OR (_status = 'pagas' AND status IN ('paga','devolvida_parcial'))
            OR (_status = 'abertas' AND status IN ('criando','ativa'))
            OR (_status = 'devolvidas' AND status IN ('devolvida','devolvida_parcial'))
            OR (_status = 'sem_pagamento' AND status IN ('expirada','cancelada','falhou')))
       AND (_q IS NULL OR public_id = _q OR txid = _q OR e2e_id = _q OR external_id = _q
            OR coalesce(trade_name, legal_name) ILIKE _like OR coalesce(sc_name, '') ILIKE _like OR coalesce(payer_name, '') ILIKE _like OR coalesce(debtor_name, '') ILIKE _like)
  )
  SELECT jsonb_build_object(
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', x.id, 'public_id', x.public_id, 'txid', x.txid, 'e2e', x.e2e_id, 'external_id', x.external_id, 'kind', x.kind, 'origin', x.origin,
        'amount_cents', x.amount_cents, 'paid_cents', x.paid_cents, 'refunded_cents', x.refunded_cents, 'fee_cents', x.fee_cents, 'status', x.status,
        'payer_name', coalesce(x.payer_name, x.debtor_name), 'payer_doc_masked', coalesce(x.payer_doc_masked, x.debtor_doc_masked), 'payer_bank', x.payer_bank,
        'created_at', x.created_at, 'paid_at', x.paid_at, 'expires_at', x.expires_at, 'split', x.split_rule_id IS NOT NULL,
        'company', jsonb_build_object('id', x.company_id, 'name', coalesce(x.trade_name, x.legal_name), 'owner_user_id', x.owner_user_id),
        'subconta', CASE WHEN x.subaccount_id IS NOT NULL THEN jsonb_build_object('id', x.sc_public, 'name', x.sc_name) END) ORDER BY x.created_at DESC)
      FROM (SELECT * FROM filt ORDER BY created_at DESC OFFSET (_pg - 1) * _ps LIMIT _ps) x), '[]'::jsonb),
    'total', (SELECT count(*) FROM filt),
    'summary', jsonb_build_object(
      'total', (SELECT count(*) FROM base),
      'pagas', (SELECT count(*) FROM base WHERE status IN ('paga','devolvida_parcial','devolvida')),
      'pagas_cents', (SELECT coalesce(sum(paid_cents), 0) FROM base WHERE status IN ('paga','devolvida_parcial','devolvida')),
      'tarifas_cents', (SELECT coalesce(sum(fee_cents), 0) FROM base),
      'abertas', (SELECT count(*) FROM base WHERE status IN ('criando','ativa')),
      'devolvidas', (SELECT count(*) FROM base WHERE status IN ('devolvida','devolvida_parcial')),
      'devolvido_cents', (SELECT coalesce(sum(refunded_cents), 0) FROM base),
      'sem_pagamento', (SELECT count(*) FROM base WHERE status IN ('expirada','cancelada','falhou')),
      'gateways', (SELECT count(DISTINCT company_id) FROM base WHERE status IN ('paga','devolvida_parcial','devolvida')),
      'sem_dono', (SELECT count(*) FROM public.sub_pix_received r WHERE r.environment = 'producao' AND r.status = 'sem_dono' AND r.created_at >= _from AND r.created_at < _to),
      'sem_dono_cents', (SELECT coalesce(sum(amount_cents), 0) FROM public.sub_pix_received r WHERE r.environment = 'producao' AND r.status = 'sem_dono' AND r.created_at >= _from AND r.created_at < _to))
  ) INTO _res;
  RETURN _res;
END $$;

CREATE OR REPLACE FUNCTION public.sub_admin_pix_page(_from timestamptz, _to timestamptz, _status text DEFAULT 'todas', _search text DEFAULT NULL,
  _company uuid DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 25)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.sub_admin_pix_page(_from, _to, _status, _search, _company, _page, _page_size) $$;

REVOKE ALL ON FUNCTION app_private.sub_admin_pix_page(timestamptz, timestamptz, text, text, uuid, int, int), public.sub_admin_pix_page(timestamptz, timestamptz, text, text, uuid, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_admin_pix_page(timestamptz, timestamptz, text, text, uuid, int, int), public.sub_admin_pix_page(timestamptz, timestamptz, text, text, uuid, int, int) TO authenticated, service_role;
