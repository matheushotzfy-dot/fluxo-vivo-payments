-- CoinPag Sub, rodada final, item 3c: em Cobranças, o indicador "Pagas" e a aba "Pagas" usam a mesma regra.
--
-- Antes: o indicador contava `paid_cents > 0` (paga, inclusive as devolvidas depois) e a aba/contagem "Pagas" só
-- `status = 'paga'` (a devolvida saía da conta). Agora as duas contam a cobrança que foi paga, mesmo que tenha sido
-- devolvida depois (`paid_cents > 0`). As outras abas não mudam (Devolvidas continua mostrando as devolvidas).
-- Mesma função, mesma assinatura, só leitura. Aplicado pela ferramenta query_database (papel postgres).

CREATE OR REPLACE FUNCTION app_private.sub_pix_charges_page(_env text, _from timestamp with time zone, _to timestamp with time zone, _status text, _kind text, _subaccount text, _search text, _page integer, _page_size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      (_status IS NULL OR _status = 'todas'
        OR (_status = 'paga' AND paid_cents > 0)
        OR (_status NOT IN ('paga', 'devolvida', 'expirada') AND status = _status)
        OR (_status = 'devolvida' AND status IN ('devolvida','devolvida_parcial'))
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
      'paga', (SELECT count(*) FROM base WHERE paid_cents > 0), 'devolvida', (SELECT count(*) FROM base WHERE status IN ('devolvida','devolvida_parcial')),
      'expirada', (SELECT count(*) FROM base WHERE status IN ('expirada','cancelada','falhou'))),
    'resumo', jsonb_build_object('criadas', (SELECT count(*) FROM base),
      'pagas', (SELECT count(*) FROM base WHERE paid_cents > 0),
      'recebido_cents', (SELECT coalesce(sum(paid_cents), 0) FROM base))
  ) INTO _res;
  RETURN _res;
END $function$;
