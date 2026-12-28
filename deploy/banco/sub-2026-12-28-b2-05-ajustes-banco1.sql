-- Sub, banco 2: pendências do banco 1 (28/12/2026).
-- 1) Cobrança com split: regra da empresa e do ambiente, ativa; grava split_revision = current_revision (aceita id ou public_id).
-- 2) Crédito do Pix já chamava sub_split_on_received e sub_settlement_on_received (sem mudança).
-- 3) MED da parceira: wrappers de serviço para a varredura (sub-pix-sweeper) chamar sub_med_open / sub_med_decide e
--    marcar a defesa como encaminhada.
-- 4) Limite noturno: janela e limite próprios das Configurações (night_start, night_end, night_limit_cents), sem passar do contratado.
-- 5) Tarifas: cobrança usa sub_fee_cents('pix_in'), envio usa sub_fee_cents('pix_out') (sem mudança).
-- Funções substituídas com a mesma assinatura, SECURITY DEFINER e search_path (definição anterior lida com pg_get_functiondef).

CREATE OR REPLACE FUNCTION app_private.sub_pix_charge_open(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _in jsonb)
 RETURNS sub_pix_charges
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _row public.sub_pix_charges; _sub uuid := nullif(_in->>'subaccount_id','')::uuid; _doc text := regexp_replace(coalesce(_in->>'debtor_doc',''), '\D', '', 'g');
  _pa uuid; _st text; _split text := nullif(_in->>'split_rule_id',''); _rule record; _rule_id uuid; _rule_rev int;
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
  -- Split: a regra é da empresa e do ambiente, está ativa, e a cobrança guarda a revisão de agora (o banco 1 usa essa revisão no crédito).
  IF _split IS NOT NULL THEN
    SELECT id, status, current_revision INTO _rule FROM public.sub_split_rules
     WHERE company_id = _company AND environment = _env
       AND (id::text = lower(_split) OR public_id = _split);
    IF NOT FOUND THEN RAISE EXCEPTION 'split_invalido' USING ERRCODE = '22023'; END IF;
    IF _rule.status <> 'ativa' THEN RAISE EXCEPTION 'split_pausado' USING ERRCODE = '22023'; END IF;
    _rule_id := _rule.id; _rule_rev := _rule.current_revision;
  END IF;
  SELECT id INTO _pa FROM public.sub_partner_accounts
   WHERE provider = 'efi' AND environment = _env AND status = 'ativa' AND (company_id = _company OR company_id IS NULL)
   ORDER BY (company_id IS NULL) LIMIT 1;
  INSERT INTO public.sub_pix_charges (company_id, subaccount_id, environment, partner_account_id, kind, txid, external_id, amount_cents,
    expires_in_seconds, expires_at, due_date, valid_after_due_days, charges, debtor_name, debtor_doc_enc, debtor_doc_masked, payer_message,
    extra_info, split_rule_id, split_revision, metadata, origin, created_by_user, created_by_credential)
  VALUES (_company, _sub, _env, _pa, coalesce(_in->>'kind','imediata'), _in->>'txid', _in->>'external_id', (_in->>'amount_cents')::bigint,
    CASE WHEN coalesce(_in->>'kind','imediata') = 'imediata' THEN coalesce((_in->>'expires_in_seconds')::int, 3600) END,
    CASE WHEN coalesce(_in->>'kind','imediata') = 'imediata' THEN now() + make_interval(secs => coalesce((_in->>'expires_in_seconds')::int, 3600)) END,
    (_in->>'due_date')::date, (_in->>'valid_after_due_days')::int, _in->'charges', nullif(_in->>'debtor_name',''),
    app_private.sub_encrypt(nullif(_doc,'')),
    CASE WHEN length(_doc) = 11 THEN '***.' || substr(_doc,4,3) || '.' || substr(_doc,7,3) || '-**'
         WHEN length(_doc) = 14 THEN '**.' || substr(_doc,3,3) || '.' || substr(_doc,6,3) || '/' || substr(_doc,9,4) || '-**' END,
    nullif(_in->>'payer_message',''), _in->'extra_info', _rule_id, _rule_rev, _in->'metadata', _origin, _user, _credential)
  RETURNING * INTO _row;
  PERFORM app_private.sub_audit(_company, 'pix_cobranca_criar', 'pix_cobranca', _row.id::text,
    jsonb_build_object('valor', _row.amount_cents, 'ambiente', _env, 'origem', _origin, 'credencial', _credential));
  RETURN _row;
END $function$;

CREATE OR REPLACE FUNCTION app_private.sub_transfer_check(_company uuid, _sub uuid, _env text, _amount bigint)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _co record; _s record; _now_sp timestamp := (now() AT TIME ZONE 'America/Sao_Paulo'); _day_start timestamptz; _night_start timestamptz;
  _night boolean; _day_sum bigint; _night_sum bigint; _per_tx bigint; _daily bigint; _nightly bigint; _t time; _ns time; _ne time;
BEGIN
  SELECT status, limit_per_tx_cents, limit_daily_cents, limit_nightly_cents, night_start, night_end, night_limit_cents INTO _co
    FROM public.sub_companies WHERE id = _company;
  IF _co.status IS NULL THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  IF _co.status IN ('bloqueada','encerrada') THEN RAISE EXCEPTION 'conta_bloqueada' USING ERRCODE = '42501'; END IF;
  IF _env = 'producao' AND _co.status <> 'ativa' THEN RAISE EXCEPTION 'empresa_nao_aprovada' USING ERRCODE = '42501'; END IF;
  _per_tx := _co.limit_per_tx_cents; _daily := _co.limit_daily_cents;
  -- Noturno: o menor entre o contratado (limit_nightly_cents) e o que a empresa escolheu em Configurações (night_limit_cents).
  _nightly := least(coalesce(_co.limit_nightly_cents, _co.night_limit_cents), coalesce(_co.night_limit_cents, _co.limit_nightly_cents));
  IF _sub IS NOT NULL THEN
    SELECT status, block_scope, limit_per_tx_cents, limit_daily_cents, limit_nightly_cents INTO _s
      FROM public.sub_subaccounts WHERE id = _sub AND company_id = _company AND environment = _env;
    IF NOT FOUND THEN RAISE EXCEPTION 'subconta_invalida' USING ERRCODE = '22023'; END IF;
    IF _s.status = 'bloqueada' AND _s.block_scope IN ('envios','tudo') THEN RAISE EXCEPTION 'subconta_bloqueada' USING ERRCODE = '42501'; END IF;
    IF _s.status <> 'ativa' AND _s.status <> 'bloqueada' THEN RAISE EXCEPTION 'subconta_invalida' USING ERRCODE = '22023'; END IF;
    _per_tx := least(coalesce(_s.limit_per_tx_cents, _per_tx), coalesce(_per_tx, _s.limit_per_tx_cents));
    _daily := least(coalesce(_s.limit_daily_cents, _daily), coalesce(_daily, _s.limit_daily_cents));
    _nightly := least(coalesce(_s.limit_nightly_cents, _nightly), coalesce(_nightly, _s.limit_nightly_cents));
  END IF;
  IF _per_tx IS NOT NULL AND _amount > _per_tx THEN RAISE EXCEPTION 'limite_transacao_excedido' USING ERRCODE = 'P0001'; END IF;
  _day_start := date_trunc('day', _now_sp) AT TIME ZONE 'America/Sao_Paulo';
  IF _daily IS NOT NULL THEN
    SELECT coalesce(sum(amount_cents), 0) INTO _day_sum FROM public.sub_pix_transfers
     WHERE company_id = _company AND environment = _env AND subaccount_id IS NOT DISTINCT FROM _sub AND created_at >= _day_start
       AND status NOT IN ('falhou','cancelado','recusado','expirado');
    IF _day_sum + _amount > _daily THEN RAISE EXCEPTION 'limite_diario_excedido' USING ERRCODE = 'P0001', DETAIL = (_daily - _day_sum)::text; END IF;
  END IF;
  -- Janela da noite das Configurações (padrão 20:00 às 06:00, horário de São Paulo; pode cruzar a meia-noite ou não).
  _t := _now_sp::time; _ns := coalesce(_co.night_start, '20:00'); _ne := coalesce(_co.night_end, '06:00');
  _night := CASE WHEN _ns = _ne THEN false WHEN _ns < _ne THEN _t >= _ns AND _t < _ne ELSE _t >= _ns OR _t < _ne END;
  IF _night AND _nightly IS NOT NULL THEN
    _night_start := (CASE WHEN _ns > _ne AND _t < _ne THEN date_trunc('day', _now_sp) - interval '1 day' ELSE date_trunc('day', _now_sp) END + _ns) AT TIME ZONE 'America/Sao_Paulo';
    SELECT coalesce(sum(amount_cents), 0) INTO _night_sum FROM public.sub_pix_transfers
     WHERE company_id = _company AND environment = _env AND subaccount_id IS NOT DISTINCT FROM _sub AND created_at >= _night_start
       AND status NOT IN ('falhou','cancelado','recusado','expirado');
    IF _night_sum + _amount > _nightly THEN RAISE EXCEPTION 'limite_noturno_excedido' USING ERRCODE = 'P0001', DETAIL = (_nightly - _night_sum)::text; END IF;
  END IF;
END $function$;


-- MED: chamadas da varredura (só service_role).
CREATE OR REPLACE FUNCTION public.sub_svc_med_open(_env text, _partner_id text, _e2e text, _amount_cents bigint, _reason text,
  _partner_deadline timestamptz, _protocol text DEFAULT NULL, _data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT app_private.sub_med_open(_env, _partner_id, _e2e, _amount_cents, _reason, _partner_deadline, _protocol, _data) $$;

CREATE OR REPLACE FUNCTION public.sub_svc_med_decide(_env text, _partner_id text, _result text, _refunded_cents bigint DEFAULT 0, _partner_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT app_private.sub_med_decide(_env, _partner_id, _result, _refunded_cents, _partner_status) $$;

-- Infrações abertas (para a varredura saber o que consultar) e defesas ainda não encaminhadas à parceira.
CREATE OR REPLACE FUNCTION public.sub_svc_med_pending(_env text, _limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'abertas', coalesce((SELECT jsonb_agg(jsonb_build_object('id_parceira', m.partner_infraction_id, 'aberta_em', m.opened_at))
       FROM (SELECT * FROM public.sub_med_infractions WHERE environment = _env AND status IN ('aberta','defesa')
              ORDER BY opened_at LIMIT least(greatest(coalesce(_limit, 50), 1), 200)) m), '[]'::jsonb),
    'defesas', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'id_parceira', m.partner_infraction_id, 'texto', d.text,
         'anexos', coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(d.files) = 'array' THEN d.files END), 0)))
       FROM public.sub_med_defenses d JOIN public.sub_med_infractions m ON m.id = d.infraction_id
      WHERE m.environment = _env AND d.forwarded_at IS NULL AND m.status IN ('aberta','defesa')
        AND (m.partner_deadline IS NULL OR m.partner_deadline > now())
        AND d.version = (SELECT max(version) FROM public.sub_med_defenses x WHERE x.infraction_id = d.infraction_id)), '[]'::jsonb));
$$;

CREATE OR REPLACE FUNCTION public.sub_svc_med_defense_forwarded(_defense_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.sub_med_defenses SET forwarded_at = now() WHERE id = _defense_id AND forwarded_at IS NULL RETURNING true $$;

REVOKE ALL ON FUNCTION public.sub_svc_med_open(text, text, text, bigint, text, timestamptz, text, jsonb), public.sub_svc_med_decide(text, text, text, bigint, text),
  public.sub_svc_med_pending(text, integer), public.sub_svc_med_defense_forwarded(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sub_svc_med_open(text, text, text, bigint, text, timestamptz, text, jsonb), public.sub_svc_med_decide(text, text, text, bigint, text),
  public.sub_svc_med_pending(text, integer), public.sub_svc_med_defense_forwarded(uuid) TO service_role;
