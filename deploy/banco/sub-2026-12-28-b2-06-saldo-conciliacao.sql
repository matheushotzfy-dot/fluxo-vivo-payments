-- Sub, banco 2, item 5: saldo e conciliação.
-- 1) Conciliação diária da conta na parceira: saldo da Efí x o que a Sub deve (soma do razão de produção de todas as
--    empresas da conta consolidada + tarifas da Sub + Pix sem dono − envios que a Efí já debitou e a Sub ainda segura).
--    Uma linha por conta, ambiente e dia (a última conferência do dia vale; `checks` conta quantas houve).
-- 2) Conferência interna: saldo de cada caixinha (sub_balances) = soma dos lançamentos (sub_ledger).
-- 3) Situação da conta na parceira (token, webhook) em sub_partner_accounts.
-- 4) Extrato da empresa a partir do razão da Sub e conciliação por dia para a aba Extrato → Conciliação.

CREATE TABLE IF NOT EXISTS public.sub_partner_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_account_id uuid REFERENCES public.sub_partner_accounts(id),
  account_key uuid GENERATED ALWAYS AS (coalesce(partner_account_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  environment text NOT NULL DEFAULT 'producao' CHECK (environment IN ('producao','teste')),
  day date NOT NULL,
  status text NOT NULL CHECK (status IN ('ok','divergente','com_pendencias','sem_parceira','erro')),
  efi_available_cents bigint,
  efi_blocked_cents bigint,
  efi_total_cents bigint,
  clients_cents bigint NOT NULL DEFAULT 0,
  sub_fees_cents bigint NOT NULL DEFAULT 0,
  unidentified_cents bigint NOT NULL DEFAULT 0,
  transfers_in_flight_cents bigint NOT NULL DEFAULT 0,
  refunds_in_flight_cents bigint NOT NULL DEFAULT 0,
  expected_cents bigint NOT NULL DEFAULT 0,
  diff_cents bigint,
  ledger_mismatches integer NOT NULL DEFAULT 0,
  pending_events integer NOT NULL DEFAULT 0,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  checks integer NOT NULL DEFAULT 1,
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_key, environment, day)
);
ALTER TABLE public.sub_partner_reconciliations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_partner_reconciliations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sub_partner_reconciliations TO service_role;
COMMENT ON TABLE public.sub_partner_reconciliations IS 'Conciliação diária saldo da parceira x razão da Sub. Leitura só por RPC (admin) ou por dia/status (empresa).';

-- Números internos de um ambiente para a conta consolidada (empresas sem conta própria na parceira).
CREATE OR REPLACE FUNCTION app_private.sub_reconcile_snapshot(_env text, _partner_account uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH co AS (
    SELECT id FROM public.sub_companies
     WHERE (_partner_account IS NULL AND partner_account_id IS NULL) OR partner_account_id = _partner_account
  ), bal AS (
    SELECT b.bucket, sum(b.amount_cents) s FROM public.sub_balances b JOIN co ON co.id = b.company_id
     WHERE b.environment = _env GROUP BY b.bucket
  ), fees AS (
    SELECT coalesce(-sum(l.amount_cents), 0) s FROM public.sub_ledger l JOIN co ON co.id = l.company_id
     WHERE l.environment = _env AND l.kind IN ('tarifa','tarifa_estorno')
  ), mism AS (
    SELECT count(*) n FROM (
      SELECT coalesce(l.company_id, b.company_id) c FROM
        (SELECT company_id, coalesce(subaccount_id, '00000000-0000-0000-0000-000000000000'::uuid) k, bucket, sum(amount_cents) s
           FROM public.sub_ledger WHERE environment = _env GROUP BY 1, 2, 3) l
        FULL JOIN (SELECT company_id, subaccount_key k, bucket, amount_cents s FROM public.sub_balances WHERE environment = _env) b
          ON b.company_id = l.company_id AND b.k = l.k AND b.bucket = l.bucket
       WHERE coalesce(l.s, 0) <> coalesce(b.s, 0)) x
     WHERE x.c IN (SELECT id FROM co)
  )
  SELECT jsonb_build_object(
    'clientes', coalesce((SELECT sum(s) FROM bal), 0),
    'por_caixinha', coalesce((SELECT jsonb_object_agg(bucket, s) FROM bal), '{}'::jsonb),
    'tarifas_sub', (SELECT s FROM fees),
    'sem_dono', coalesce((SELECT sum(r.amount_cents) FROM public.sub_pix_received r WHERE r.environment = _env AND r.status = 'sem_dono'), 0),
    'envios_em_andamento', coalesce((SELECT sum(t.amount_cents) FROM public.sub_pix_transfers t JOIN co ON co.id = t.company_id
       WHERE t.environment = _env AND t.status IN ('enviando','em_processamento')), 0),
    'envios_em_andamento_qtd', (SELECT count(*) FROM public.sub_pix_transfers t JOIN co ON co.id = t.company_id
       WHERE t.environment = _env AND t.status IN ('enviando','em_processamento')),
    'devolucoes_em_andamento', coalesce((SELECT sum(d.amount_cents) FROM public.sub_pix_refunds d JOIN co ON co.id = d.company_id
       WHERE d.environment = _env AND d.status = 'em_processamento'), 0),
    'tarifas_parceira_conhecidas', coalesce((SELECT sum(r.provider_fee_cents) FROM public.sub_pix_received r JOIN co ON co.id = r.company_id
       WHERE r.environment = _env), 0),
    'avisos_pendentes', (SELECT count(*) FROM public.sub_partner_events WHERE processed_at IS NULL),
    'razao_divergente', (SELECT n FROM mism));
$$;

-- Grava a conferência do dia (São Paulo). _efi: {saldo, bloqueado} em centavos, ou nulo sem parceira / com erro.
CREATE OR REPLACE FUNCTION app_private.sub_reconcile_record(_env text, _partner_account uuid, _efi jsonb, _error text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s jsonb := app_private.sub_reconcile_snapshot(_env, _partner_account); _avail bigint; _blocked bigint; _total bigint;
  _expected bigint; _diff bigint; _status text; _note text; _row public.sub_partner_reconciliations;
  _day date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  _expected := (_s->>'clientes')::bigint + (_s->>'tarifas_sub')::bigint + (_s->>'sem_dono')::bigint - (_s->>'envios_em_andamento')::bigint;
  _avail := (_efi->>'saldo')::bigint; _blocked := coalesce((_efi->>'bloqueado')::bigint, 0);
  IF _avail IS NOT NULL THEN
    _total := _avail + CASE WHEN coalesce((_efi->>'saldo_inclui_bloqueios')::boolean, false) THEN 0 ELSE _blocked END;
    _diff := _total - _expected;
  END IF;
  _status := CASE
    WHEN _error IS NOT NULL THEN 'erro'
    WHEN _avail IS NULL THEN 'sem_parceira'
    WHEN _diff = 0 AND (_s->>'razao_divergente')::int = 0 THEN 'ok'
    WHEN (_s->>'envios_em_andamento_qtd')::int > 0 OR (_s->>'avisos_pendentes')::int > 0 OR (_s->>'devolucoes_em_andamento')::bigint > 0 THEN 'com_pendencias'
    ELSE 'divergente' END;
  _note := CASE _status
    WHEN 'erro' THEN left('Não foi possível ler o saldo na parceira: ' || _error, 500)
    WHEN 'sem_parceira' THEN 'Instituição parceira não configurada: só a conferência interna do razão.'
    WHEN 'com_pendencias' THEN 'Há envios, devoluções ou avisos da parceira em andamento; a diferença pode ser deles. Conferir de novo depois.'
    WHEN 'divergente' THEN 'Saldo da parceira diferente do que a Sub deve, sem nada em andamento. Investigar.'
    ELSE NULL END;
  IF (_s->>'razao_divergente')::int > 0 THEN _note := left(coalesce(_note || ' ', '') || 'Saldo de alguma caixinha não bate com a soma dos lançamentos.', 500); END IF;
  INSERT INTO public.sub_partner_reconciliations AS r (partner_account_id, environment, day, status, efi_available_cents, efi_blocked_cents, efi_total_cents,
    clients_cents, sub_fees_cents, unidentified_cents, transfers_in_flight_cents, refunds_in_flight_cents, expected_cents, diff_cents,
    ledger_mismatches, pending_events, note, details)
  VALUES (_partner_account, _env, _day, _status, _avail, _blocked, _total, (_s->>'clientes')::bigint, (_s->>'tarifas_sub')::bigint,
    (_s->>'sem_dono')::bigint, (_s->>'envios_em_andamento')::bigint, (_s->>'devolucoes_em_andamento')::bigint, _expected, _diff,
    (_s->>'razao_divergente')::int, (_s->>'avisos_pendentes')::int, _note, _s)
  ON CONFLICT (account_key, environment, day) DO UPDATE SET status = EXCLUDED.status, efi_available_cents = EXCLUDED.efi_available_cents,
    efi_blocked_cents = EXCLUDED.efi_blocked_cents, efi_total_cents = EXCLUDED.efi_total_cents, clients_cents = EXCLUDED.clients_cents,
    sub_fees_cents = EXCLUDED.sub_fees_cents, unidentified_cents = EXCLUDED.unidentified_cents, transfers_in_flight_cents = EXCLUDED.transfers_in_flight_cents,
    refunds_in_flight_cents = EXCLUDED.refunds_in_flight_cents, expected_cents = EXCLUDED.expected_cents, diff_cents = EXCLUDED.diff_cents,
    ledger_mismatches = EXCLUDED.ledger_mismatches, pending_events = EXCLUDED.pending_events, note = EXCLUDED.note, details = EXCLUDED.details,
    checks = r.checks + 1, checked_at = now()
  RETURNING * INTO _row;
  RETURN to_jsonb(_row);
END $$;

-- Conta principal na parceira (empresa nula = a conta consolidada da Sub, configurada pelos EFI_*). Cria se faltar.
CREATE OR REPLACE FUNCTION app_private.sub_partner_account_touch(_env text, _pix_key_masked text, _token_ok boolean, _webhook_ok boolean,
  _webhook_error text, _error text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  SELECT id INTO _id FROM public.sub_partner_accounts WHERE provider = 'efi' AND environment = _env AND company_id IS NULL ORDER BY created_at LIMIT 1;
  IF _id IS NULL THEN
    INSERT INTO public.sub_partner_accounts (provider, environment, status, pix_key_masked) VALUES ('efi', _env, 'ativa', left(_pix_key_masked, 80)) RETURNING id INTO _id;
  END IF;
  UPDATE public.sub_partner_accounts SET
    pix_key_masked = coalesce(left(_pix_key_masked, 80), pix_key_masked),
    last_token_ok_at = CASE WHEN _token_ok THEN now() ELSE last_token_ok_at END,
    last_error = left(_error, 300),
    webhook_checked_at = CASE WHEN _webhook_ok IS NOT NULL THEN now() ELSE webhook_checked_at END,
    webhook_registered_at = CASE WHEN _webhook_ok AND webhook_registered_at IS NULL THEN now() WHEN _webhook_ok = false THEN NULL ELSE webhook_registered_at END,
    webhook_last_error = CASE WHEN _webhook_ok IS NOT NULL THEN left(_webhook_error, 300) ELSE webhook_last_error END,
    updated_at = now()
   WHERE id = _id;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.sub_svc_reconcile_record(_env text, _partner_account uuid, _efi jsonb, _error text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT app_private.sub_reconcile_record(_env, _partner_account, _efi, _error) $$;
CREATE OR REPLACE FUNCTION public.sub_svc_partner_account_touch(_env text, _pix_key_masked text, _token_ok boolean, _webhook_ok boolean, _webhook_error text, _error text)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT app_private.sub_partner_account_touch(_env, _pix_key_masked, _token_ok, _webhook_ok, _webhook_error, _error) $$;

-- Admin da Sub (papel admin da plataforma): últimas conferências + situação da conta na parceira + números de agora.
CREATE OR REPLACE FUNCTION app_private.sub_admin_reconciliations(_days integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'dias', coalesce((SELECT jsonb_agg(to_jsonb(r) - 'details' ORDER BY r.day DESC) FROM public.sub_partner_reconciliations r
       WHERE r.day >= (now() AT TIME ZONE 'America/Sao_Paulo')::date - least(greatest(coalesce(_days, 30), 1), 366)), '[]'::jsonb),
    'conta', (SELECT to_jsonb(a) FROM public.sub_partner_accounts a WHERE a.provider = 'efi' AND a.environment = 'producao' AND a.company_id IS NULL ORDER BY a.created_at LIMIT 1),
    'agora', app_private.sub_reconcile_snapshot('producao', NULL));
END $$;
CREATE OR REPLACE FUNCTION public.sub_admin_reconciliations(_days integer DEFAULT 30)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_admin_reconciliations(_days) $$;

-- Extrato da empresa (painel, papel com 'ver'): lançamentos do disponível no período, saldo antes e depois de cada um.
CREATE OR REPLACE FUNCTION app_private.sub_extrato(_env text, _from timestamptz, _to timestamptz, _limit integer DEFAULT 5000)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _ini bigint; _n int; _lim int := least(greatest(coalesce(_limit, 5000), 1), 5000);
BEGIN
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido' USING ERRCODE = '22023'; END IF;
  IF _to < _from OR _to - _from > interval '367 days' THEN RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(sum(amount_cents), 0) INTO _ini FROM public.sub_ledger
   WHERE company_id = _c AND environment = _env AND bucket = 'disponivel' AND created_at < _from;
  SELECT count(*) INTO _n FROM public.sub_ledger
   WHERE company_id = _c AND environment = _env AND bucket = 'disponivel' AND created_at >= _from AND created_at <= _to;
  RETURN jsonb_build_object('saldo_inicial', _ini, 'total', _n, 'limitado', _n > _lim,
    'linhas', coalesce((SELECT jsonb_agg(x ORDER BY x.at DESC, x.id DESC) FROM (
      SELECT l.id, l.created_at AS at, l.kind, l.amount_cents, l.description, l.e2e_id, l.ref_type, l.ref_id, l.subaccount_id,
             s.name AS subconta_nome,
             _ini + sum(l.amount_cents) OVER (ORDER BY l.created_at, l.id) AS saldo_apos,
             CASE l.ref_type
               WHEN 'cobranca' THEN (SELECT jsonb_build_object('nome', ch.payer_name, 'doc', ch.payer_doc_masked, 'externo', ch.external_id, 'publico', ch.public_id) FROM public.sub_pix_charges ch WHERE ch.id = l.ref_id)
               WHEN 'recebido' THEN (SELECT jsonb_build_object('nome', r.payer_name, 'doc', r.payer_doc_masked) FROM public.sub_pix_received r WHERE r.id = l.ref_id)
               WHEN 'envio' THEN (SELECT jsonb_build_object('nome', t.recipient_name, 'chave', t.dest_key_masked, 'externo', t.external_id, 'publico', t.public_id) FROM public.sub_pix_transfers t WHERE t.id = l.ref_id)
             END AS contraparte
        FROM public.sub_ledger l LEFT JOIN public.sub_subaccounts s ON s.id = l.subaccount_id
       WHERE l.company_id = _c AND l.environment = _env AND l.bucket = 'disponivel' AND l.created_at >= _from AND l.created_at <= _to
       ORDER BY l.created_at DESC, l.id DESC LIMIT _lim) x), '[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION public.sub_extrato(_env text, _from timestamptz, _to timestamptz, _limit integer DEFAULT 5000)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_extrato(_env, _from, _to, _limit) $$;

-- Conciliação por dia para a empresa: o razão do dia fecha (início + movimentos = fim) e a conferência da conta
-- na parceira naquele dia (só a situação; os números da conta consolidada não aparecem para a empresa).
CREATE OR REPLACE FUNCTION app_private.sub_conciliacao_dias(_env text, _from date, _to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _pa uuid;
BEGIN
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido' USING ERRCODE = '22023'; END IF;
  IF _to < _from OR _to - _from > 92 THEN RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023'; END IF;
  SELECT partner_account_id INTO _pa FROM public.sub_companies WHERE id = _c;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'dia', d.day,
      'saldo_inicio', d.ini, 'entradas', d.ent, 'saidas', d.sai, 'saldo_fim', d.ini + d.ent + d.sai, 'lancamentos', d.n,
      'razao_fecha', true,
      'parceira', CASE WHEN _env = 'teste' THEN 'teste' ELSE coalesce((SELECT r.status FROM public.sub_partner_reconciliations r
         WHERE r.account_key = coalesce(_pa, '00000000-0000-0000-0000-000000000000'::uuid) AND r.environment = _env AND r.day = d.day), 'nao_conferido') END,
      'conferido_em', (SELECT r.checked_at FROM public.sub_partner_reconciliations r
         WHERE r.account_key = coalesce(_pa, '00000000-0000-0000-0000-000000000000'::uuid) AND r.environment = _env AND r.day = d.day))
      ORDER BY d.day DESC)
    FROM (
      SELECT g.day::date AS day,
        (SELECT coalesce(sum(amount_cents), 0) FROM public.sub_ledger WHERE company_id = _c AND environment = _env AND bucket = 'disponivel'
          AND created_at < (g.day::timestamp AT TIME ZONE 'America/Sao_Paulo')) AS ini,
        coalesce(sum(l.amount_cents) FILTER (WHERE l.amount_cents > 0), 0) AS ent,
        coalesce(sum(l.amount_cents) FILTER (WHERE l.amount_cents < 0), 0) AS sai,
        count(l.id) AS n
      FROM generate_series(_from, _to, interval '1 day') g(day)
      LEFT JOIN public.sub_ledger l ON l.company_id = _c AND l.environment = _env AND l.bucket = 'disponivel'
        AND l.created_at >= (g.day::timestamp AT TIME ZONE 'America/Sao_Paulo') AND l.created_at < ((g.day + interval '1 day')::timestamp AT TIME ZONE 'America/Sao_Paulo')
      GROUP BY g.day) d), '[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.sub_conciliacao_dias(_env text, _from date, _to date)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_conciliacao_dias(_env, _from, _to) $$;

REVOKE ALL ON FUNCTION app_private.sub_reconcile_snapshot(text, uuid), app_private.sub_reconcile_record(text, uuid, jsonb, text),
  app_private.sub_partner_account_touch(text, text, boolean, boolean, text, text), public.sub_svc_reconcile_record(text, uuid, jsonb, text),
  public.sub_svc_partner_account_touch(text, text, boolean, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sub_svc_reconcile_record(text, uuid, jsonb, text), public.sub_svc_partner_account_touch(text, text, boolean, boolean, text, text) TO service_role;
REVOKE ALL ON FUNCTION app_private.sub_admin_reconciliations(integer), public.sub_admin_reconciliations(integer),
  app_private.sub_extrato(text, timestamptz, timestamptz, integer), public.sub_extrato(text, timestamptz, timestamptz, integer),
  app_private.sub_conciliacao_dias(text, date, date), public.sub_conciliacao_dias(text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_admin_reconciliations(integer), public.sub_admin_reconciliations(integer),
  app_private.sub_extrato(text, timestamptz, timestamptz, integer), public.sub_extrato(text, timestamptz, timestamptz, integer),
  app_private.sub_conciliacao_dias(text, date, date), public.sub_conciliacao_dias(text, date, date) TO authenticated;
