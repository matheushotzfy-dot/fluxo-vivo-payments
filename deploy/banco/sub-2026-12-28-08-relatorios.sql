-- CoinPag Sub, banco 1, item 8: relatórios (fila de pedidos + linhas paginadas para o CSV ser montado no navegador,
-- e os números do topo da tela).
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * `sub_report_jobs` é a fila e o histórico (quem pediu, tipo, período, escopo, situação, linhas, tamanho,
--    validade de 7 dias). O arquivo NÃO fica guardado: o navegador pede as linhas em páginas de até 1.000
--    (`sub_report_rows`), monta o CSV e registra o fim (`sub_finish_report`). "Baixar" de novo remonta do banco
--    enquanto o pedido vale; depois de 7 dias o pedido expira (dá para gerar de novo).
--  * Tipos: extrato (razão do disponível), cobrancas (cobranças do período), envios (Pix enviados), med (infrações),
--    tarifas (tarifas e estornos do razão), subcontas (posição de cada subconta). Escopo: todas, conta principal ou
--    uma subconta. Só CSV (PDF/OFX não existem ainda).
--  * `sub_report_overview(_days)`: entradas, saídas, cobranças pagas e tarifas por dia (horário de São Paulo) e
--    quem mais recebeu, para os gráficos da tela.
--  * Papel com `relatorios`; no máximo 30 pedidos por hora por empresa.

BEGIN;

CREATE TABLE public.sub_report_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('rp_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  environment text NOT NULL DEFAULT 'producao' CHECK (environment IN ('producao','teste')),
  kind text NOT NULL CHECK (kind IN ('extrato','cobrancas','envios','med','tarifas','subcontas')),
  format text NOT NULL DEFAULT 'csv' CHECK (format = 'csv'),
  date_from timestamptz NOT NULL,
  date_to timestamptz NOT NULL,
  scope text NOT NULL DEFAULT 'todas' CHECK (scope IN ('todas','principal','subconta')),
  scope_subaccount_id uuid,
  scope_label text,
  status text NOT NULL DEFAULT 'gerando' CHECK (status IN ('gerando','pronto','falhou')),
  rows_count int CHECK (rows_count IS NULL OR rows_count >= 0),
  size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  error text CHECK (error IS NULL OR char_length(error) <= 300),
  requested_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  FOREIGN KEY (company_id, scope_subaccount_id) REFERENCES public.sub_subaccounts (company_id, id),
  CHECK (date_to >= date_from AND date_to - date_from <= interval '366 days'),
  CHECK ((scope = 'subconta') = (scope_subaccount_id IS NOT NULL))
);
CREATE INDEX sub_report_jobs_company ON public.sub_report_jobs (company_id, created_at DESC);
ALTER TABLE public.sub_report_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_report_jobs FROM anon, authenticated, public;
GRANT ALL ON public.sub_report_jobs TO service_role;
GRANT SELECT ON public.sub_report_jobs TO authenticated;
CREATE POLICY "sub: membro vê os relatórios" ON public.sub_report_jobs FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'relatorios'));

CREATE OR REPLACE FUNCTION app_private.sub_report_json(_j public.sub_report_jobs) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', _j.id, 'public_id', _j.public_id, 'kind', _j.kind, 'format', _j.format, 'from', _j.date_from, 'to', _j.date_to,
    'scope', coalesce(_j.scope_label, CASE _j.scope WHEN 'principal' THEN 'conta principal' ELSE 'todas as subcontas' END),
    -- escopo em forma de máquina, para o "Gerar de novo" pedir o mesmo relatório
    'scope_kind', _j.scope, 'subaccount_id', _j.scope_subaccount_id,
    'status', CASE WHEN _j.status = 'pronto' AND _j.expires_at < now() THEN 'expirado' ELSE _j.status END,
    'requested_at', _j.created_at, 'by', (SELECT coalesce(nullif(p.full_name, ''), 'Sua equipe') FROM profiles p WHERE p.user_id = _j.requested_by),
    'rows', _j.rows_count, 'size', _j.size_bytes, 'expires_at', CASE WHEN _j.status = 'pronto' THEN _j.expires_at END, 'error', _j.error);
$$;

CREATE OR REPLACE FUNCTION app_private.sub_list_reports(_env text DEFAULT 'producao') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('relatorios');
BEGIN
  RETURN coalesce((SELECT jsonb_agg(app_private.sub_report_json(j) ORDER BY j.created_at DESC)
    FROM (SELECT * FROM sub_report_jobs WHERE company_id = _c AND environment = _env ORDER BY created_at DESC LIMIT 50) j), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_request_report(_kind text, _from timestamptz, _to timestamptz, _scope text DEFAULT 'todas', _subaccount uuid DEFAULT NULL, _env text DEFAULT 'producao')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('relatorios'); _j sub_report_jobs; _label text;
BEGIN
  IF _kind NOT IN ('extrato','cobrancas','envios','med','tarifas','subcontas') THEN RAISE EXCEPTION 'tipo de relatório inválido'; END IF;
  IF _scope NOT IN ('todas','principal','subconta') THEN RAISE EXCEPTION 'escopo inválido'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > interval '366 days' THEN RAISE EXCEPTION 'período de até 366 dias'; END IF;
  IF _scope = 'subconta' THEN
    SELECT 'subconta ' || name INTO _label FROM sub_subaccounts WHERE id = _subaccount AND company_id = _c;
    IF NOT FOUND THEN RAISE EXCEPTION 'subconta não encontrada'; END IF;
  ELSE _subaccount := NULL;
  END IF;
  IF (SELECT count(*) FROM sub_report_jobs WHERE company_id = _c AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'muitos relatórios na última hora; tente daqui a pouco';
  END IF;
  INSERT INTO sub_report_jobs (company_id, environment, kind, date_from, date_to, scope, scope_subaccount_id, scope_label, requested_by)
  VALUES (_c, _env, _kind, _from, _to, _scope, _subaccount, _label, auth.uid()) RETURNING * INTO _j;
  PERFORM app_private.sub_audit(_c, 'relatorio.pedido', 'relatorio', _j.id::text, jsonb_build_object('tipo', _kind, 'de', _from, 'ate', _to, 'escopo', _scope));
  RETURN app_private.sub_report_json(_j);
END $$;

-- Linhas do relatório, em páginas. Cabeçalho na primeira página.
CREATE OR REPLACE FUNCTION app_private.sub_report_rows(_job uuid, _page int DEFAULT 1, _page_size int DEFAULT 1000) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c uuid := app_private.sub_require('relatorios'); _j sub_report_jobs;
  _size int := least(greatest(coalesce(_page_size, 1000), 1), 1000); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 1000), 1), 1000);
  _head jsonb; _rows jsonb; _total int;
BEGIN
  SELECT * INTO _j FROM sub_report_jobs WHERE id = _job AND company_id = _c;
  IF NOT FOUND THEN RAISE EXCEPTION 'relatório não encontrado'; END IF;
  IF _j.status = 'falhou' OR (_j.status = 'pronto' AND _j.expires_at < now()) THEN RAISE EXCEPTION 'este pedido expirou; gere de novo'; END IF;

  IF _j.kind IN ('extrato','tarifas') THEN
    _head := '["data","tipo","descricao","subconta","entrada","saida","saldo_apos","e2e"]';
    SELECT count(*) INTO _total FROM sub_ledger l WHERE l.company_id = _c AND l.environment = _j.environment AND l.bucket = 'disponivel'
      AND l.created_at BETWEEN _j.date_from AND _j.date_to
      AND (_j.kind = 'extrato' OR l.kind IN ('tarifa','tarifa_estorno'))
      AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND l.subaccount_id IS NULL) OR l.subaccount_id = _j.scope_subaccount_id);
    SELECT coalesce(jsonb_agg(jsonb_build_array(to_char(x.created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), x.kind, coalesce(x.description, ''),
             coalesce(x.sub_ref, 'principal'), CASE WHEN x.amount_cents > 0 THEN x.amount_cents ELSE 0 END, CASE WHEN x.amount_cents < 0 THEN -x.amount_cents ELSE 0 END,
             x.balance_after_cents, coalesce(x.e2e_id, '')) ORDER BY x.created_at, x.id), '[]'::jsonb) INTO _rows
      FROM (SELECT l.*, s.public_id AS sub_ref FROM sub_ledger l LEFT JOIN sub_subaccounts s ON s.id = l.subaccount_id
             WHERE l.company_id = _c AND l.environment = _j.environment AND l.bucket = 'disponivel' AND l.created_at BETWEEN _j.date_from AND _j.date_to
               AND (_j.kind = 'extrato' OR l.kind IN ('tarifa','tarifa_estorno'))
               AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND l.subaccount_id IS NULL) OR l.subaccount_id = _j.scope_subaccount_id)
             ORDER BY l.created_at, l.id LIMIT _size OFFSET _off) x;
  ELSIF _j.kind = 'cobrancas' THEN
    _head := '["criada_em","cobranca_id","txid","id_externo","subconta","valor","pago","devolvido","tarifa","situacao","pago_em","pagador"]';
    SELECT count(*) INTO _total FROM sub_pix_charges ch WHERE ch.company_id = _c AND ch.environment = _j.environment AND ch.created_at BETWEEN _j.date_from AND _j.date_to
      AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND ch.subaccount_id IS NULL) OR ch.subaccount_id = _j.scope_subaccount_id);
    SELECT coalesce(jsonb_agg(jsonb_build_array(to_char(x.created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), x.public_id, coalesce(x.txid, ''), coalesce(x.external_id, ''),
             coalesce(x.sub_ref, 'principal'), x.amount_cents, x.paid_cents, x.refunded_cents, x.fee_cents, x.status,
             coalesce(to_char(x.paid_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), ''), coalesce(x.payer_name, '')) ORDER BY x.created_at, x.id), '[]'::jsonb) INTO _rows
      FROM (SELECT ch.*, s.public_id AS sub_ref FROM sub_pix_charges ch LEFT JOIN sub_subaccounts s ON s.id = ch.subaccount_id
             WHERE ch.company_id = _c AND ch.environment = _j.environment AND ch.created_at BETWEEN _j.date_from AND _j.date_to
               AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND ch.subaccount_id IS NULL) OR ch.subaccount_id = _j.scope_subaccount_id)
             ORDER BY ch.created_at, ch.id LIMIT _size OFFSET _off) x;
  ELSIF _j.kind = 'envios' THEN
    _head := '["criado_em","envio_id","id_externo","subconta","favorecido","documento","chave","valor","tarifa","situacao","concluido_em","e2e","motivo_falha"]';
    SELECT count(*) INTO _total FROM sub_pix_transfers t WHERE t.company_id = _c AND t.environment = _j.environment AND t.created_at BETWEEN _j.date_from AND _j.date_to
      AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND t.subaccount_id IS NULL) OR t.subaccount_id = _j.scope_subaccount_id);
    SELECT coalesce(jsonb_agg(jsonb_build_array(to_char(x.created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), x.public_id, coalesce(x.external_id, ''),
             coalesce(x.sub_ref, 'principal'), coalesce(x.recipient_name, ''), coalesce(x.recipient_doc_masked, ''), coalesce(x.dest_key_masked, ''), x.amount_cents, x.fee_cents, x.status,
             coalesce(to_char(x.completed_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), ''), coalesce(x.e2e_id, ''), coalesce(x.failure_reason, '')) ORDER BY x.created_at, x.id), '[]'::jsonb) INTO _rows
      FROM (SELECT t.*, s.public_id AS sub_ref FROM sub_pix_transfers t LEFT JOIN sub_subaccounts s ON s.id = t.subaccount_id
             WHERE t.company_id = _c AND t.environment = _j.environment AND t.created_at BETWEEN _j.date_from AND _j.date_to
               AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND t.subaccount_id IS NULL) OR t.subaccount_id = _j.scope_subaccount_id)
             ORDER BY t.created_at, t.id LIMIT _size OFFSET _off) x;
  ELSIF _j.kind = 'med' THEN
    _head := '["aberta_em","infracao_id","e2e","subconta","motivo","valor","bloqueado","devolvido","situacao","prazo_sub","decidida_em"]';
    SELECT count(*) INTO _total FROM sub_med_infractions m WHERE m.company_id = _c AND m.environment = _j.environment AND m.opened_at BETWEEN _j.date_from AND _j.date_to
      AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND m.subaccount_id IS NULL) OR m.subaccount_id = _j.scope_subaccount_id);
    SELECT coalesce(jsonb_agg(jsonb_build_array(to_char(x.opened_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), x.public_id, x.e2e_id, coalesce(x.sub_ref, 'principal'),
             coalesce(x.reason, ''), x.amount_cents, x.blocked_cents, x.refunded_cents, x.status,
             coalesce(to_char(x.sub_deadline AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), ''),
             coalesce(to_char(x.finalized_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), '')) ORDER BY x.opened_at, x.id), '[]'::jsonb) INTO _rows
      FROM (SELECT m.*, s.public_id AS sub_ref FROM sub_med_infractions m LEFT JOIN sub_subaccounts s ON s.id = m.subaccount_id
             WHERE m.company_id = _c AND m.environment = _j.environment AND m.opened_at BETWEEN _j.date_from AND _j.date_to
               AND (_j.scope = 'todas' OR (_j.scope = 'principal' AND m.subaccount_id IS NULL) OR m.subaccount_id = _j.scope_subaccount_id)
             ORDER BY m.opened_at, m.id LIMIT _size OFFSET _off) x;
  ELSE -- subcontas: posição atual de cada uma
    _head := '["subconta_id","id_externo","nome","tipo","documento","situacao","cadastro","disponivel","a_liberar","bloqueado","criada_em"]';
    SELECT count(*) INTO _total FROM sub_subaccounts s WHERE s.company_id = _c AND s.environment = _j.environment
      AND (_j.scope <> 'subconta' OR s.id = _j.scope_subaccount_id);
    SELECT coalesce(jsonb_agg(jsonb_build_array(x.public_id, coalesce(x.external_id, ''), x.name, x.person_type, x.doc_masked, x.status, x.kyc_status,
             coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _c AND b.subaccount_id = x.id AND b.environment = x.environment AND b.bucket = 'disponivel'), 0),
             coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _c AND b.subaccount_id = x.id AND b.environment = x.environment AND b.bucket IN ('a_liberar','reserva')), 0),
             coalesce((SELECT sum(b.amount_cents) FROM sub_balances b WHERE b.company_id = _c AND b.subaccount_id = x.id AND b.environment = x.environment AND b.bucket IN ('bloqueado_med','bloqueado_judicial','reservado_envio')), 0),
             to_char(x.created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')) ORDER BY x.created_at, x.id), '[]'::jsonb) INTO _rows
      FROM (SELECT * FROM sub_subaccounts s WHERE s.company_id = _c AND s.environment = _j.environment AND (_j.scope <> 'subconta' OR s.id = _j.scope_subaccount_id)
             ORDER BY s.created_at, s.id LIMIT _size OFFSET _off) x;
  END IF;
  RETURN jsonb_build_object('header', _head, 'rows', _rows, 'total', _total, 'has_more', _off + jsonb_array_length(_rows) < _total,
    -- colunas em centavos (o navegador formata em reais)
    'money_columns', CASE _j.kind WHEN 'extrato' THEN '[4,5,6]'::jsonb WHEN 'tarifas' THEN '[4,5,6]'::jsonb WHEN 'cobrancas' THEN '[5,6,7,8]'::jsonb
                       WHEN 'envios' THEN '[7,8]'::jsonb WHEN 'med' THEN '[5,6,7]'::jsonb ELSE '[7,8,9]'::jsonb END);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_finish_report(_job uuid, _ok boolean, _rows int, _size bigint, _error text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('relatorios'); _j sub_report_jobs;
BEGIN
  UPDATE sub_report_jobs SET status = CASE WHEN _ok THEN 'pronto' ELSE 'falhou' END, rows_count = greatest(coalesce(_rows, 0), 0), size_bytes = greatest(coalesce(_size, 0), 0),
    error = CASE WHEN _ok THEN NULL ELSE left(coalesce(_error, 'falhou'), 300) END, finished_at = now(), expires_at = now() + interval '7 days'
   WHERE id = _job AND company_id = _c AND status = 'gerando' RETURNING * INTO _j;
  IF NOT FOUND THEN
    SELECT * INTO _j FROM sub_report_jobs WHERE id = _job AND company_id = _c;
    IF NOT FOUND THEN RAISE EXCEPTION 'relatório não encontrado'; END IF;
  END IF;
  RETURN app_private.sub_report_json(_j);
END $$;

-- Números do topo da tela: por dia (São Paulo) e quem mais recebeu.
CREATE OR REPLACE FUNCTION app_private.sub_report_overview(_days int DEFAULT 30, _env text DEFAULT 'producao') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _d int := least(greatest(coalesce(_days, 30), 1), 90);
  _start date := (now() AT TIME ZONE 'America/Sao_Paulo')::date - (least(greatest(coalesce(_days, 30), 1), 90) - 1);
BEGIN
  RETURN jsonb_build_object(
    'daily', (SELECT jsonb_agg(jsonb_build_object('day', to_char(g.day, 'YYYY-MM-DD'),
        'in_cents', coalesce((SELECT sum(r.amount_cents) FROM sub_pix_received r WHERE r.company_id = _c AND r.environment = _env AND r.status <> 'sem_dono' AND (r.paid_at AT TIME ZONE 'America/Sao_Paulo')::date = g.day::date), 0),
        'in_count', (SELECT count(*) FROM sub_pix_received r WHERE r.company_id = _c AND r.environment = _env AND r.status <> 'sem_dono' AND (r.paid_at AT TIME ZONE 'America/Sao_Paulo')::date = g.day::date),
        'out_cents', coalesce((SELECT sum(t.amount_cents) FROM sub_pix_transfers t WHERE t.company_id = _c AND t.environment = _env AND t.completed_at IS NOT NULL AND (t.completed_at AT TIME ZONE 'America/Sao_Paulo')::date = g.day::date), 0),
        'fee_cents', coalesce((SELECT -sum(l.amount_cents) FROM sub_ledger l WHERE l.company_id = _c AND l.environment = _env AND l.bucket = 'disponivel' AND l.kind IN ('tarifa','tarifa_estorno') AND (l.created_at AT TIME ZONE 'America/Sao_Paulo')::date = g.day::date), 0)
      ) ORDER BY g.day) FROM generate_series(_start::timestamp, (_start + (_d - 1))::timestamp, interval '1 day') AS g(day)),
    'by_sub', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'volume_cents', x.v) ORDER BY x.v DESC)
        FROM (SELECT s.id, s.name, sum(r.amount_cents) AS v FROM sub_pix_received r JOIN sub_subaccounts s ON s.id = r.subaccount_id
               WHERE r.company_id = _c AND r.environment = _env AND r.status <> 'sem_dono' AND r.paid_at >= now() - interval '30 days'
               GROUP BY s.id, s.name ORDER BY v DESC LIMIT 10) x), '[]'::jsonb),
    'subaccounts', (SELECT count(*) FROM sub_subaccounts WHERE company_id = _c AND environment = _env));
END $$;

CREATE OR REPLACE FUNCTION public.sub_list_reports(_env text DEFAULT 'producao') RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_reports(_env); $$;
CREATE OR REPLACE FUNCTION public.sub_request_report(_kind text, _from timestamptz, _to timestamptz, _scope text DEFAULT 'todas', _subaccount uuid DEFAULT NULL, _env text DEFAULT 'producao') RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_request_report(_kind, _from, _to, _scope, _subaccount, _env); $$;
CREATE OR REPLACE FUNCTION public.sub_report_rows(_job uuid, _page int DEFAULT 1, _page_size int DEFAULT 1000) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_report_rows(_job, _page, _page_size); $$;
CREATE OR REPLACE FUNCTION public.sub_finish_report(_job uuid, _ok boolean, _rows int, _size bigint, _error text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_finish_report(_job, _ok, _rows, _size, _error); $$;
CREATE OR REPLACE FUNCTION public.sub_report_overview(_days int DEFAULT 30, _env text DEFAULT 'producao') RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_report_overview(_days, _env); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_list_reports(text)', 'public.sub_list_reports(text)',
    'app_private.sub_request_report(text,timestamptz,timestamptz,text,uuid,text)', 'public.sub_request_report(text,timestamptz,timestamptz,text,uuid,text)',
    'app_private.sub_report_rows(uuid,integer,integer)', 'public.sub_report_rows(uuid,integer,integer)',
    'app_private.sub_finish_report(uuid,boolean,integer,bigint,text)', 'public.sub_finish_report(uuid,boolean,integer,bigint,text)',
    'app_private.sub_report_overview(integer,text)', 'public.sub_report_overview(integer,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  EXECUTE 'REVOKE ALL ON FUNCTION app_private.sub_report_json(public.sub_report_jobs) FROM public, anon, authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION app_private.sub_report_json(public.sub_report_jobs) TO service_role';
END $$;

COMMIT;
