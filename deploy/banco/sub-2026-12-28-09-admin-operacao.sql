-- CoinPag Sub, painel da OPERAÇÃO (admin da Sub) ligado às tabelas novas da Sub (banco 1 e banco 2).
-- Por quê: as funções da equipe da Sub (sub_review_subaccount, sub_staff_block_subaccount, sub_staff_hold_settlement)
-- só aceitam service role, e as tabelas sub_* só deixam o MEMBRO da empresa ler. A equipe interna (papel `admin`,
-- conferido por app_private.assert_admin(), o mesmo das outras RPCs do admin) precisa ler a carteira inteira e
-- decidir. Padrão do projeto: implementação SECURITY DEFINER em app_private, embrulho SECURITY INVOKER em public.
-- Toda escrita: admin + senha confirmada nos últimos 10 min (assert_recent_auth) + motivo (5 a 500) + app_private.sub_audit.
-- Nenhuma escrita direta em tabela de dinheiro: limites, prazo e reserva são regras da empresa (sub_companies);
-- retenção cautelar, bloqueio e análise de subconta passam pelas funções do banco 1. Nada é apagado.
-- Aplicado em 28/12/2026 no projeto "sub gateway" (3ea9d14f-…) pela ferramenta query_database.

-- ── guarda comum ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app_private.sub_staff_guard(_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r text := btrim(coalesce(_reason, ''));
BEGIN
  PERFORM app_private.assert_admin();
  IF char_length(_r) < 5 OR char_length(_r) > 500 THEN RAISE EXCEPTION 'motivo obrigatório (5 a 500 caracteres)' USING ERRCODE = '22023'; END IF;
  PERFORM app_private.assert_recent_auth();
  RETURN _r;
END $$;
REVOKE ALL ON FUNCTION app_private.sub_staff_guard(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_staff_guard(text) TO authenticated, service_role;

-- ── 1) decidir o cadastro da empresa (KYB) ──────────────────────────────
-- aprovar (em análise/pendência → ativa; documentos enviados viram aprovados), pendencia (pedir correção),
-- reprovar (→ encerrada, com o motivo), bloquear (ativa → bloqueada) e desbloquear (bloqueada → ativa).
CREATE OR REPLACE FUNCTION app_private.sub_admin_decide_company(_company uuid, _decision text, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r text := app_private.sub_staff_guard(_reason); _c sub_companies; _to text; _title text; _msg text;
BEGIN
  SELECT * INTO _c FROM sub_companies WHERE id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'empresa não encontrada' USING ERRCODE = 'P0002'; END IF;
  CASE _decision
    WHEN 'aprovar' THEN IF _c.status NOT IN ('em_analise','pendencia') THEN RAISE EXCEPTION 'só aprova empresa em análise ou com pendência'; END IF; _to := 'ativa';
      _title := 'Cadastro aprovado'; _msg := 'A sua empresa foi aprovada pela CoinPag Sub. A conta de produção está liberada.';
    WHEN 'pendencia' THEN IF _c.status NOT IN ('em_analise','ativa') THEN RAISE EXCEPTION 'só pede correção de empresa em análise ou ativa'; END IF; _to := 'pendencia';
      _title := 'Cadastro com pendência'; _msg := 'A CoinPag Sub pediu uma correção no cadastro: ' || _r;
    WHEN 'reprovar' THEN IF _c.status NOT IN ('em_analise','pendencia') THEN RAISE EXCEPTION 'só reprova empresa em análise ou com pendência'; END IF; _to := 'encerrada';
      _title := 'Cadastro reprovado'; _msg := 'O cadastro da sua empresa foi reprovado: ' || _r;
    WHEN 'bloquear' THEN IF _c.status <> 'ativa' THEN RAISE EXCEPTION 'só bloqueia empresa ativa'; END IF; _to := 'bloqueada';
      _title := 'Conta bloqueada'; _msg := 'A CoinPag Sub bloqueou a conta da sua empresa: ' || _r;
    WHEN 'desbloquear' THEN IF _c.status <> 'bloqueada' THEN RAISE EXCEPTION 'a empresa não está bloqueada'; END IF; _to := 'ativa';
      _title := 'Conta desbloqueada'; _msg := 'A conta da sua empresa voltou a operar.';
    ELSE RAISE EXCEPTION 'decisão inválida' USING ERRCODE = '22023';
  END CASE;
  UPDATE sub_companies SET status = _to, status_reason = CASE WHEN _to = 'ativa' THEN NULL ELSE left(_r, 500) END,
    status_changed_at = now(), status_changed_by = auth.uid() WHERE id = _company;
  IF _decision = 'aprovar' THEN
    UPDATE sub_kyb_documents SET status = 'aprovado', reviewed_by = auth.uid(), reviewed_at = now() WHERE company_id = _company AND status = 'enviado';
  END IF;
  PERFORM app_private.sub_audit(_company, 'coinpag.empresa.' || _decision, 'empresa', _company::text,
    jsonb_build_object('de', _c.status, 'para', _to, 'motivo', _r, 'origem', 'coinpag'));
  IF _c.owner_user_id IS NOT NULL THEN
    INSERT INTO notifications (user_id, title, message, type, created_by, link_path)
    VALUES (_c.owner_user_id, _title, left(_msg, 500), CASE WHEN _to = 'ativa' THEN 'success' WHEN _to = 'pendencia' THEN 'warning' ELSE 'alert' END, auth.uid(), '/perfil');
  END IF;
  RETURN jsonb_build_object('id', _company, 'status', _to);
END $$;

-- ── 2) limites, prazo D+N e reserva da empresa ──────────────────────────
-- _rules: chaves que vierem mudam (limit_per_tx_cents, limit_daily_cents, limit_nightly_cents: inteiro > 0 ou null
-- para tirar; settlement_days 0–60; reserve_pct 0–50; reserve_days 0–180). Vale para Pix que entrarem depois.
CREATE OR REPLACE FUNCTION app_private.sub_admin_set_company_rules(_company uuid, _rules jsonb, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r text := app_private.sub_staff_guard(_reason); _c sub_companies; _n sub_companies; _k text;
  _lim_keys text[] := ARRAY['limit_per_tx_cents','limit_daily_cents','limit_nightly_cents']; _all text[] := ARRAY['limit_per_tx_cents','limit_daily_cents','limit_nightly_cents','settlement_days','reserve_pct','reserve_days'];
BEGIN
  IF jsonb_typeof(_rules) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'regras inválidas' USING ERRCODE = '22023'; END IF;
  FOR _k IN SELECT jsonb_object_keys(_rules) LOOP
    IF NOT _k = ANY (_all) THEN RAISE EXCEPTION 'regra desconhecida: %', _k USING ERRCODE = '22023'; END IF;
    IF jsonb_typeof(_rules->_k) = 'null' AND NOT _k = ANY (_lim_keys) THEN RAISE EXCEPTION '% não pode ficar vazio', _k USING ERRCODE = '22023'; END IF;
    IF jsonb_typeof(_rules->_k) NOT IN ('null','number') THEN RAISE EXCEPTION '% precisa ser número', _k USING ERRCODE = '22023'; END IF;
  END LOOP;
  SELECT * INTO _c FROM sub_companies WHERE id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'empresa não encontrada' USING ERRCODE = 'P0002'; END IF;
  UPDATE sub_companies SET
    limit_per_tx_cents = CASE WHEN _rules ? 'limit_per_tx_cents' THEN (_rules->>'limit_per_tx_cents')::bigint ELSE limit_per_tx_cents END,
    limit_daily_cents = CASE WHEN _rules ? 'limit_daily_cents' THEN (_rules->>'limit_daily_cents')::bigint ELSE limit_daily_cents END,
    limit_nightly_cents = CASE WHEN _rules ? 'limit_nightly_cents' THEN (_rules->>'limit_nightly_cents')::bigint ELSE limit_nightly_cents END,
    settlement_days = CASE WHEN _rules ? 'settlement_days' THEN (_rules->>'settlement_days')::int ELSE settlement_days END,
    reserve_pct = CASE WHEN _rules ? 'reserve_pct' THEN round((_rules->>'reserve_pct')::numeric, 2) ELSE reserve_pct END,
    reserve_days = CASE WHEN _rules ? 'reserve_days' THEN (_rules->>'reserve_days')::int ELSE reserve_days END
  WHERE id = _company RETURNING * INTO _n;
  IF _n.limit_per_tx_cents IS NOT NULL AND _n.limit_daily_cents IS NOT NULL AND _n.limit_per_tx_cents > _n.limit_daily_cents THEN
    RAISE EXCEPTION 'o limite por envio não pode passar do limite do dia' USING ERRCODE = '22023';
  END IF;
  -- O noturno que a própria empresa escolheu nunca passa do contratado.
  IF _n.night_limit_cents IS NOT NULL AND _n.limit_nightly_cents IS NOT NULL AND _n.night_limit_cents > _n.limit_nightly_cents THEN
    UPDATE sub_companies SET night_limit_cents = _n.limit_nightly_cents WHERE id = _company;
  END IF;
  PERFORM app_private.sub_audit(_company, 'coinpag.empresa.regras', 'empresa', _company::text, jsonb_build_object('motivo', _r, 'origem', 'coinpag',
    'antes', jsonb_build_object('limit_per_tx_cents', _c.limit_per_tx_cents, 'limit_daily_cents', _c.limit_daily_cents, 'limit_nightly_cents', _c.limit_nightly_cents,
      'settlement_days', _c.settlement_days, 'reserve_pct', _c.reserve_pct, 'reserve_days', _c.reserve_days),
    'depois', jsonb_build_object('limit_per_tx_cents', _n.limit_per_tx_cents, 'limit_daily_cents', _n.limit_daily_cents, 'limit_nightly_cents', _n.limit_nightly_cents,
      'settlement_days', _n.settlement_days, 'reserve_pct', _n.reserve_pct, 'reserve_days', _n.reserve_days)));
  RETURN jsonb_build_object('id', _company, 'limit_per_tx_cents', _n.limit_per_tx_cents, 'limit_daily_cents', _n.limit_daily_cents,
    'limit_nightly_cents', _n.limit_nightly_cents, 'settlement_days', _n.settlement_days, 'reserve_pct', _n.reserve_pct, 'reserve_days', _n.reserve_days);
END $$;

-- ── 3) subcontas: análise e bloqueio (funções do banco 1) ───────────────
CREATE OR REPLACE FUNCTION app_private.sub_admin_review_subaccount(_id uuid, _kyc_status text, _pending text[], _activate boolean, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r text := app_private.sub_staff_guard(_reason); _c uuid;
BEGIN
  SELECT company_id INTO _c FROM sub_subaccounts WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada' USING ERRCODE = 'P0002'; END IF;
  PERFORM app_private.sub_review_subaccount(_id, _kyc_status, _pending, coalesce(_activate, false), _r);
  PERFORM app_private.sub_audit(_c, 'coinpag.subconta.analise', 'subconta', _id::text,
    jsonb_build_object('kyc', _kyc_status, 'pendencias', to_jsonb(coalesce(_pending, '{}')), 'ativar', coalesce(_activate, false), 'motivo', _r, 'origem', 'coinpag'));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_admin_block_subaccount(_id uuid, _block boolean, _scope text, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r text := app_private.sub_staff_guard(_reason); _c uuid;
BEGIN
  SELECT company_id INTO _c FROM sub_subaccounts WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada' USING ERRCODE = 'P0002'; END IF;
  PERFORM app_private.sub_staff_block_subaccount(_id, _block, _scope, _r);
  PERFORM app_private.sub_audit(_c, CASE WHEN _block THEN 'coinpag.subconta.bloqueio' ELSE 'coinpag.subconta.desbloqueio' END, 'subconta', _id::text,
    jsonb_build_object('escopo', _scope, 'motivo', _r, 'origem', 'coinpag'));
END $$;

-- ── 4) retenção cautelar de um item da agenda de liquidação ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_admin_hold_settlement(_id uuid, _hold boolean, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r text := app_private.sub_staff_guard(_reason); _s sub_settlements;
BEGIN
  SELECT * INTO _s FROM sub_settlements WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'item da agenda não encontrado' USING ERRCODE = 'P0002'; END IF;
  PERFORM app_private.sub_staff_hold_settlement(_id, _hold, _r);
  PERFORM app_private.sub_audit(_s.company_id, CASE WHEN _hold THEN 'coinpag.liquidacao.retencao' ELSE 'coinpag.liquidacao.liberacao' END, 'liquidacao', _id::text,
    jsonb_build_object('valor_cents', _s.amount_cents, 'motivo', _r, 'origem', 'coinpag'));
END $$;

-- ── leituras do admin (só administrador) ────────────────────────────────
CREATE OR REPLACE FUNCTION app_private.sub_admin_company_json(_c sub_companies)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _c.id, 'account_number', _c.account_number, 'legal_name', _c.legal_name, 'trade_name', _c.trade_name,
    'cnpj_masked', _c.cnpj_masked, 'segment', _c.segment, 'monthly_volume_band', _c.monthly_volume_band, 'ticket_band', _c.ticket_band, 'website', _c.website,
    'rep_name', _c.rep_name, 'rep_cpf_masked', _c.rep_cpf_masked, 'rep_role', _c.rep_role,
    'city', _c.address_city, 'state', _c.address_state, 'status', _c.status, 'status_reason', _c.status_reason, 'status_changed_at', _c.status_changed_at,
    'created_at', _c.created_at, 'owner_user_id', _c.owner_user_id, 'owner_name', p.full_name, 'owner_email', p.email,
    'rules', jsonb_build_object('limit_per_tx_cents', _c.limit_per_tx_cents, 'limit_daily_cents', _c.limit_daily_cents, 'limit_nightly_cents', _c.limit_nightly_cents,
      'night_limit_cents', _c.night_limit_cents, 'settlement_days', _c.settlement_days, 'reserve_pct', _c.reserve_pct, 'reserve_days', _c.reserve_days,
      'approval_one_cents', _c.approval_one_cents, 'approval_two_cents', _c.approval_two_cents),
    'docs', jsonb_build_object('total', (SELECT count(*) FROM sub_kyb_documents d WHERE d.company_id = _c.id AND d.status <> 'substituido'),
      'enviado', (SELECT count(*) FROM sub_kyb_documents d WHERE d.company_id = _c.id AND d.status = 'enviado'),
      'aprovado', (SELECT count(*) FROM sub_kyb_documents d WHERE d.company_id = _c.id AND d.status = 'aprovado'),
      'recusado', (SELECT count(*) FROM sub_kyb_documents d WHERE d.company_id = _c.id AND d.status = 'recusado')),
    'partners', (SELECT count(*) FROM sub_company_partners s WHERE s.company_id = _c.id AND s.removed_at IS NULL))
  FROM (SELECT 1) x LEFT JOIN profiles p ON p.user_id = _c.owner_user_id;
$$;

CREATE OR REPLACE FUNCTION app_private.sub_admin_companies_page(_status text DEFAULT 'fila', _search text DEFAULT NULL, _page integer DEFAULT 1, _page_size integer DEFAULT 25)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _q text := nullif(btrim(coalesce(_search, '')), ''); _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 25), 1), 100);
BEGIN
  PERFORM app_private.assert_admin();
  RETURN (WITH base AS (
      SELECT c.* FROM sub_companies c LEFT JOIN profiles p ON p.user_id = c.owner_user_id
       WHERE (_status = 'todas' OR (_status = 'fila' AND c.status IN ('em_analise','pendencia')) OR c.status = _status)
         AND (_q IS NULL OR c.legal_name ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%' OR c.trade_name ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%'
              OR p.email ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%' OR c.account_number = _q
              OR (length(regexp_replace(_q, '\D', '', 'g')) = 14 AND c.cnpj_fingerprint = app_private.sub_fingerprint(regexp_replace(_q, '\D', '', 'g')))))
    SELECT jsonb_build_object(
      'items', coalesce((SELECT jsonb_agg(app_private.sub_admin_company_json(b) ORDER BY CASE WHEN b.status IN ('em_analise','pendencia') THEN 0 ELSE 1 END, b.created_at)
                          FROM (SELECT * FROM base ORDER BY CASE WHEN status IN ('em_analise','pendencia') THEN 0 ELSE 1 END, created_at LIMIT _ps OFFSET _off) b), '[]'::jsonb),
      'total', (SELECT count(*) FROM base),
      'summary', (SELECT jsonb_build_object('em_analise', count(*) FILTER (WHERE status = 'em_analise'), 'pendencia', count(*) FILTER (WHERE status = 'pendencia'),
          'ativa', count(*) FILTER (WHERE status = 'ativa'), 'bloqueada', count(*) FILTER (WHERE status = 'bloqueada'), 'encerrada', count(*) FILTER (WHERE status = 'encerrada'),
          'oldest_waiting_at', min(created_at) FILTER (WHERE status IN ('em_analise','pendencia'))) FROM sub_companies)));
END $$;

-- Ficha: aceita o id da empresa OU o id da conta do dono (o admin abre a ficha pela conta).
CREATE OR REPLACE FUNCTION app_private.sub_admin_company_detail(_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _c sub_companies;
BEGIN
  PERFORM app_private.assert_admin();
  SELECT * INTO _c FROM sub_companies WHERE id = _id OR owner_user_id = _id ORDER BY (id = _id) DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN app_private.sub_admin_company_json(_c) || jsonb_build_object(
    'partners_list', coalesce((SELECT jsonb_agg(jsonb_build_object('name', s.name, 'cpf_masked', s.cpf_masked, 'share_pct', s.share_pct, 'representative', s.is_representative) ORDER BY s.created_at)
                                 FROM sub_company_partners s WHERE s.company_id = _c.id AND s.removed_at IS NULL), '[]'::jsonb),
    'documents', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'doc_type', d.doc_type, 'file_name', d.file_name, 'path', d.storage_path, 'size', d.size_bytes,
                                 'status', d.status, 'review_reason', d.review_reason, 'created_at', d.created_at, 'partner', sp.name) ORDER BY d.created_at)
                             FROM sub_kyb_documents d LEFT JOIN sub_company_partners sp ON sp.id = d.partner_id WHERE d.company_id = _c.id AND d.status <> 'substituido'), '[]'::jsonb),
    'balances', (SELECT jsonb_object_agg(k.bucket, coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _c.id AND b.environment = 'producao' AND b.bucket = k.bucket), 0))
                   FROM unnest(ARRAY['disponivel','a_liberar','reserva','bloqueado_med','bloqueado_judicial','reservado_envio']) k(bucket)),
    'subaccounts', (SELECT jsonb_build_object('total', count(*), 'ativa', count(*) FILTER (WHERE status = 'ativa'), 'analise', count(*) FILTER (WHERE status = 'analise'), 'bloqueada', count(*) FILTER (WHERE status = 'bloqueada'))
                      FROM sub_subaccounts WHERE company_id = _c.id AND environment = 'producao'),
    'med_open', (SELECT count(*) FROM sub_med_infractions m WHERE m.company_id = _c.id AND m.status IN ('aberta','defesa')),
    'received30', (SELECT jsonb_build_object('cents', coalesce(sum(r.amount_cents), 0), 'count', count(*)) FROM sub_pix_received r WHERE r.company_id = _c.id AND r.environment = 'producao' AND r.status <> 'sem_dono' AND r.paid_at >= now() - interval '30 days'),
    'audit', coalesce((SELECT jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action, 'details', a.details, 'by', pr.full_name) ORDER BY a.created_at DESC)
                         FROM (SELECT * FROM sub_audit_log WHERE company_id = _c.id ORDER BY created_at DESC LIMIT 20) a LEFT JOIN profiles pr ON pr.user_id = a.actor_user_id), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_admin_subaccounts_page(_status text DEFAULT 'todas', _search text DEFAULT NULL, _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _q text := nullif(btrim(coalesce(_search, '')), ''); _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 25), 1), 100);
BEGIN
  PERFORM app_private.assert_admin();
  RETURN (WITH base AS (
      SELECT s.* FROM sub_subaccounts s
       WHERE s.environment = 'producao' AND (_company IS NULL OR s.company_id = _company)
         AND (_status = 'todas' OR s.status = _status)
         AND (_q IS NULL OR s.name ILIKE '%' || replace(replace(_q, '%', '\%'), '_', '\_') || '%' OR s.public_id = _q OR s.external_id = _q OR s.email ILIKE _q
              OR (length(regexp_replace(_q, '\D', '', 'g')) IN (11, 14) AND s.doc_fingerprint = app_private.sub_fingerprint(regexp_replace(_q, '\D', '', 'g')))))
    SELECT jsonb_build_object(
      'items', coalesce((SELECT jsonb_agg(app_private.sub_subaccount_json(b) || jsonb_build_object('company', jsonb_build_object('id', c.id, 'name', coalesce(c.trade_name, c.legal_name), 'owner_user_id', c.owner_user_id),
                                  'block_reason', b.block_reason, 'block_origin', b.block_origin) ORDER BY b.created_at DESC)
                          FROM (SELECT * FROM base ORDER BY created_at DESC LIMIT _ps OFFSET _off) b JOIN sub_companies c ON c.id = b.company_id), '[]'::jsonb),
      'total', (SELECT count(*) FROM base),
      'summary', (SELECT jsonb_build_object('total', count(*), 'ativa', count(*) FILTER (WHERE status = 'ativa'), 'analise', count(*) FILTER (WHERE status = 'analise'),
          'bloqueada', count(*) FILTER (WHERE status = 'bloqueada'), 'encerrada', count(*) FILTER (WHERE status = 'encerrada'))
          FROM sub_subaccounts WHERE environment = 'producao' AND (_company IS NULL OR company_id = _company))));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_admin_med_page(_status text DEFAULT 'abertas', _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 25), 1), 100);
BEGIN
  PERFORM app_private.assert_admin();
  RETURN (WITH base AS (
      SELECT m.* FROM sub_med_infractions m
       WHERE m.environment = 'producao' AND (_company IS NULL OR m.company_id = _company)
         AND (_status = 'todas' OR (_status = 'abertas' AND m.status IN ('aberta','defesa')) OR (_status = 'decididas' AND m.status IN ('aceita','rejeitada','cancelada')) OR m.status = _status))
    SELECT jsonb_build_object(
      'items', coalesce((SELECT jsonb_agg((app_private.sub_med_json(b) - 'timeline') || jsonb_build_object('company', jsonb_build_object('id', c.id, 'name', coalesce(c.trade_name, c.legal_name), 'owner_user_id', c.owner_user_id))
                                  ORDER BY b.sub_deadline NULLS LAST, b.opened_at DESC)
                          FROM (SELECT * FROM base ORDER BY sub_deadline NULLS LAST, opened_at DESC LIMIT _ps OFFSET _off) b JOIN sub_companies c ON c.id = b.company_id), '[]'::jsonb),
      'total', (SELECT count(*) FROM base),
      'summary', (SELECT jsonb_build_object('abertas', count(*) FILTER (WHERE status IN ('aberta','defesa')), 'defesa', count(*) FILTER (WHERE status = 'defesa'),
          'vencendo24h', count(*) FILTER (WHERE status IN ('aberta','defesa') AND sub_deadline <= now() + interval '24 hours'),
          'bloqueado_cents', coalesce(sum(blocked_cents) FILTER (WHERE status IN ('aberta','defesa')), 0),
          'decididas30d', count(*) FILTER (WHERE status IN ('aceita','rejeitada','cancelada') AND finalized_at >= now() - interval '30 days'))
          FROM sub_med_infractions WHERE environment = 'producao' AND (_company IS NULL OR company_id = _company))));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_admin_settlements_page(_status text DEFAULT 'prevista', _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 25), 1), 100);
BEGIN
  PERFORM app_private.assert_admin();
  RETURN (WITH base AS (
      SELECT st.* FROM sub_settlements st
       WHERE st.environment = 'producao' AND (_company IS NULL OR st.company_id = _company) AND (_status = 'todas' OR st.status = _status))
    SELECT jsonb_build_object(
      'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'company', jsonb_build_object('id', c.id, 'name', coalesce(c.trade_name, c.legal_name), 'owner_user_id', c.owner_user_id),
                                  'subconta', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id', s.public_id, 'name', s.name) END,
                                  'bucket', b.bucket, 'reason', b.reason, 'amount_cents', b.amount_cents, 'release_at', b.release_at, 'status', b.status,
                                  'hold_reason', b.hold_reason, 'released_at', b.released_at, 'e2e', r.e2e_id, 'created_at', b.created_at) ORDER BY b.release_at NULLS LAST, b.created_at)
                          FROM (SELECT * FROM base ORDER BY release_at NULLS LAST, created_at LIMIT _ps OFFSET _off) b JOIN sub_companies c ON c.id = b.company_id
                          LEFT JOIN sub_subaccounts s ON s.id = b.subaccount_id LEFT JOIN sub_pix_received r ON r.id = b.received_id), '[]'::jsonb),
      'total', (SELECT count(*) FROM base),
      'summary', (SELECT jsonb_build_object('prevista_cents', coalesce(sum(amount_cents) FILTER (WHERE status = 'prevista'), 0), 'prevista', count(*) FILTER (WHERE status = 'prevista'),
          'retida_cents', coalesce(sum(amount_cents) FILTER (WHERE status = 'retida'), 0), 'retida', count(*) FILTER (WHERE status = 'retida'),
          'liberada30d_cents', coalesce(sum(amount_cents) FILTER (WHERE status = 'liberada' AND released_at >= now() - interval '30 days'), 0),
          'proxima_at', min(release_at) FILTER (WHERE status = 'prevista'))
          FROM sub_settlements WHERE environment = 'producao' AND (_company IS NULL OR company_id = _company)),
      -- Soma dos saldos das gateways por balde (produção): o lado "clientes" da conciliação.
      'balances', (SELECT jsonb_object_agg(k.bucket, coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.environment = 'producao' AND (_company IS NULL OR b.company_id = _company) AND b.bucket = k.bucket), 0))
                     FROM unnest(ARRAY['disponivel','a_liberar','reserva','bloqueado_med','bloqueado_judicial','reservado_envio']) k(bucket))));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_admin_transfers_page(_status text DEFAULT 'todos', _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ps int := least(greatest(coalesce(_page_size, 25), 1), 100); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 25), 1), 100);
BEGIN
  PERFORM app_private.assert_admin();
  RETURN (WITH base AS (
      SELECT t.* FROM sub_pix_transfers t
       WHERE t.environment = 'producao' AND (_company IS NULL OR t.company_id = _company)
         AND (_status = 'todos' OR (_status = 'aprovacao' AND t.status = 'aguardando_aprovacao') OR (_status = 'andamento' AND t.status IN ('pronto','enviando','em_processamento'))
              OR (_status = 'concluidos' AND t.status = 'concluido') OR (_status = 'falhas' AND t.status IN ('falhou','recusado','expirado','cancelado'))))
    SELECT jsonb_build_object(
      'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'public_id', b.public_id, 'company', jsonb_build_object('id', c.id, 'name', coalesce(c.trade_name, c.legal_name), 'owner_user_id', c.owner_user_id),
                                  'subconta', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id', s.public_id, 'name', s.name) END,
                                  'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents, 'dest_key_type', b.dest_key_type, 'dest_key_masked', b.dest_key_masked,
                                  'recipient_name', b.recipient_name, 'status', b.status, 'failure_reason', b.failure_reason, 'e2e', b.e2e_id, 'origin', b.origin,
                                  'batch', bt.public_id, 'required_approvals', b.required_approvals, 'approvals_count', b.approvals_count,
                                  'created_at', b.created_at, 'completed_at', b.completed_at) ORDER BY b.created_at DESC)
                          FROM (SELECT * FROM base ORDER BY created_at DESC LIMIT _ps OFFSET _off) b JOIN sub_companies c ON c.id = b.company_id
                          LEFT JOIN sub_subaccounts s ON s.id = b.subaccount_id LEFT JOIN sub_pix_batches bt ON bt.id = b.batch_id), '[]'::jsonb),
      'total', (SELECT count(*) FROM base),
      'summary', (SELECT jsonb_build_object('aprovacao', count(*) FILTER (WHERE status = 'aguardando_aprovacao'), 'andamento', count(*) FILTER (WHERE status IN ('pronto','enviando','em_processamento')),
          'concluidos_hoje', count(*) FILTER (WHERE status = 'concluido' AND completed_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'),
          'concluidos_hoje_cents', coalesce(sum(amount_cents) FILTER (WHERE status = 'concluido' AND completed_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'), 0),
          'falhas_hoje', count(*) FILTER (WHERE status = 'falhou' AND updated_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          FROM sub_pix_transfers WHERE environment = 'producao' AND (_company IS NULL OR company_id = _company)),
      'batches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', bt.id, 'public_id', bt.public_id, 'company', coalesce(c.trade_name, c.legal_name), 'file_name', bt.file_name,
                                  'total_items', bt.total_items, 'valid_count', bt.valid_count, 'invalid_count', bt.invalid_count, 'total_cents', bt.total_cents,
                                  'status', bt.status, 'created_at', bt.created_at) ORDER BY bt.created_at DESC)
                            FROM (SELECT * FROM sub_pix_batches WHERE environment = 'producao' AND (_company IS NULL OR company_id = _company) ORDER BY created_at DESC LIMIT 20) bt
                            JOIN sub_companies c ON c.id = bt.company_id), '[]'::jsonb)));
END $$;

-- ── permissões e embrulhos públicos (SECURITY INVOKER, mesma assinatura) ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'sub_admin_decide_company(uuid, text, text)', 'sub_admin_set_company_rules(uuid, jsonb, text)',
    'sub_admin_review_subaccount(uuid, text, text[], boolean, text)', 'sub_admin_block_subaccount(uuid, boolean, text, text)',
    'sub_admin_hold_settlement(uuid, boolean, text)', 'sub_admin_companies_page(text, text, integer, integer)', 'sub_admin_company_detail(uuid)',
    'sub_admin_subaccounts_page(text, text, integer, integer, uuid)', 'sub_admin_med_page(text, integer, integer, uuid)',
    'sub_admin_settlements_page(text, integer, integer, uuid)', 'sub_admin_transfers_page(text, integer, integer, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION app_private.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION app_private.%s TO authenticated, service_role', f);
  END LOOP;
  REVOKE ALL ON FUNCTION app_private.sub_admin_company_json(sub_companies) FROM PUBLIC, anon, authenticated;
END $$;

CREATE OR REPLACE FUNCTION public.sub_admin_decide_company(_company uuid, _decision text, _reason text)
RETURNS jsonb LANGUAGE sql SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_decide_company(_company, _decision, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_set_company_rules(_company uuid, _rules jsonb, _reason text)
RETURNS jsonb LANGUAGE sql SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_set_company_rules(_company, _rules, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_review_subaccount(_id uuid, _kyc_status text, _pending text[], _activate boolean, _reason text)
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_review_subaccount(_id, _kyc_status, _pending, _activate, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_block_subaccount(_id uuid, _block boolean, _scope text, _reason text)
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_block_subaccount(_id, _block, _scope, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_hold_settlement(_id uuid, _hold boolean, _reason text)
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_hold_settlement(_id, _hold, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_companies_page(_status text DEFAULT 'fila', _search text DEFAULT NULL, _page integer DEFAULT 1, _page_size integer DEFAULT 25)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_companies_page(_status, _search, _page, _page_size); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_company_detail(_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_company_detail(_id); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_subaccounts_page(_status text DEFAULT 'todas', _search text DEFAULT NULL, _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_subaccounts_page(_status, _search, _page, _page_size, _company); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_med_page(_status text DEFAULT 'abertas', _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_med_page(_status, _page, _page_size, _company); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_settlements_page(_status text DEFAULT 'prevista', _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_settlements_page(_status, _page, _page_size, _company); $$;
CREATE OR REPLACE FUNCTION public.sub_admin_transfers_page(_status text DEFAULT 'todos', _page integer DEFAULT 1, _page_size integer DEFAULT 25, _company uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT app_private.sub_admin_transfers_page(_status, _page, _page_size, _company); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'sub_admin_decide_company(uuid, text, text)', 'sub_admin_set_company_rules(uuid, jsonb, text)',
    'sub_admin_review_subaccount(uuid, text, text[], boolean, text)', 'sub_admin_block_subaccount(uuid, boolean, text, text)',
    'sub_admin_hold_settlement(uuid, boolean, text)', 'sub_admin_companies_page(text, text, integer, integer)', 'sub_admin_company_detail(uuid)',
    'sub_admin_subaccounts_page(text, text, integer, integer, uuid)', 'sub_admin_med_page(text, integer, integer, uuid)',
    'sub_admin_settlements_page(text, integer, integer, uuid)', 'sub_admin_transfers_page(text, integer, integer, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
