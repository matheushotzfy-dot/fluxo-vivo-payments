-- CoinPag Sub, banco 1, item 4: MED da Sub (infrações Pix ligadas à cobrança/Pix recebido, bloqueio do valor, prazo,
-- defesa com texto e anexos em bucket privado, decisão e histórico).
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * `sub_med_infractions` liga a infração ao Pix recebido (`sub_pix_received`) e à cobrança (`sub_pix_charges`),
--    guarda o valor da infração, o valor BLOQUEADO (o que deu para prender do saldo da subconta dona), o devolvido,
--    o prazo da parceira e o prazo da Sub (24 h antes, para a defesa chegar a tempo de ser encaminhada).
--  * Quem abre e decide é o banco 2, quando a parceira avisa (`app_private.sub_med_open` / `sub_med_decide`, só
--    service role). O bloqueio usa o razão do banco 2: `sub_ledger_move` disponivel → bloqueado_med (kind
--    bloqueio_med); na decisão: devolvido sai de bloqueado_med (devolucao_med) e o resto volta (desbloqueio_med).
--  * Defesa do cliente (`sub_submit_med_defense`): texto de 50 a 4000 caracteres e até 5 anexos (PDF/JPG/PNG, 10 MB)
--    no bucket privado novo `sub-med`, pasta `<empresa>/<infração>/`. Versões ficam em `sub_med_defenses`.
--    A API da parceira só recebe texto: o banco 2 encaminha o texto; anexos vão por chamado (fica marcado).
--  * Histórico em `sub_med_events` (só inserção). As disputas antigas (`disputes`) continuam visíveis na tela.

BEGIN;

-- ───────────── bucket privado dos anexos ─────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sub-med', 'sub-med', false, 10485760, ARRAY['application/pdf','image/jpeg','image/png'])
ON CONFLICT (id) DO NOTHING;

-- ───────────── tabelas ─────────────
CREATE TABLE public.sub_med_infractions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('med_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  subaccount_id uuid,
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  received_id uuid REFERENCES public.sub_pix_received(id) ON DELETE RESTRICT,
  charge_id uuid REFERENCES public.sub_pix_charges(id) ON DELETE RESTRICT,
  e2e_id text NOT NULL CHECK (char_length(e2e_id) <= 40),
  partner_infraction_id text NOT NULL CHECK (char_length(partner_infraction_id) <= 80),
  protocol text CHECK (protocol IS NULL OR char_length(protocol) <= 80),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  blocked_cents bigint NOT NULL DEFAULT 0 CHECK (blocked_cents >= 0),
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 300),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','defesa','aceita','rejeitada','cancelada')),
  partner_status text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  partner_deadline timestamptz,
  sub_deadline timestamptz,
  finalized_at timestamptz,
  partner_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ledger_group_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (environment, partner_infraction_id),
  FOREIGN KEY (company_id, subaccount_id) REFERENCES public.sub_subaccounts (company_id, id),
  CHECK (refunded_cents <= amount_cents)
);
CREATE INDEX sub_med_infractions_company ON public.sub_med_infractions (company_id, environment, status, opened_at DESC);
CREATE INDEX sub_med_infractions_received ON public.sub_med_infractions (received_id);
CREATE TRIGGER sub_med_infractions_touch BEFORE UPDATE ON public.sub_med_infractions FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();

CREATE TABLE public.sub_med_defenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  infraction_id uuid NOT NULL REFERENCES public.sub_med_infractions(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  version int NOT NULL CHECK (version >= 1),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 4000),
  files jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_by uuid,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  forwarded_at timestamptz,
  files_forwarded_at timestamptz,
  UNIQUE (infraction_id, version)
);

CREATE TABLE public.sub_med_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  infraction_id uuid NOT NULL REFERENCES public.sub_med_infractions(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  kind text NOT NULL,
  label text NOT NULL CHECK (char_length(label) <= 300),
  tone text NOT NULL DEFAULT 'neutral' CHECK (tone IN ('ok','warn','bad','run','neutral')),
  actor_user_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sub_med_events_inf ON public.sub_med_events (infraction_id, created_at);
CREATE TRIGGER sub_med_events_immutable BEFORE UPDATE OR DELETE ON public.sub_med_events FOR EACH ROW EXECUTE FUNCTION app_private.sub_audit_guard();

ALTER TABLE public.sub_med_infractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_med_defenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_med_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_med_infractions, public.sub_med_defenses, public.sub_med_events FROM anon, authenticated, public;
GRANT ALL ON public.sub_med_infractions, public.sub_med_defenses, public.sub_med_events TO service_role;
GRANT SELECT (id, public_id, company_id, subaccount_id, environment, received_id, charge_id, e2e_id, protocol, amount_cents, blocked_cents,
  refunded_cents, reason, status, opened_at, partner_deadline, sub_deadline, finalized_at, created_at, updated_at) ON public.sub_med_infractions TO authenticated;
GRANT SELECT ON public.sub_med_defenses, public.sub_med_events TO authenticated;
CREATE POLICY "sub: membro vê as infrações MED" ON public.sub_med_infractions FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
CREATE POLICY "sub: membro vê as defesas MED" ON public.sub_med_defenses FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
CREATE POLICY "sub: membro vê o histórico MED" ON public.sub_med_events FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));

-- Storage: <empresa>/<infração>/<token>_<nome>.pdf|jpg|jpeg|png
CREATE OR REPLACE FUNCTION app_private.sub_med_path_ok(_name text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid; _i uuid;
BEGIN
  IF split_part(_name, '/', 1) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR split_part(_name, '/', 2) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR split_part(_name, '/', 3) !~ '^[A-Za-z0-9]{6,20}_[A-Za-z0-9._ -]{1,120}\.(pdf|jpg|jpeg|png)$'
     OR split_part(_name, '/', 4) <> '' THEN RETURN false; END IF;
  _c := split_part(_name, '/', 1)::uuid; _i := split_part(_name, '/', 2)::uuid;
  RETURN _c = app_private.sub_company_of(auth.uid()) AND app_private.sub_can(_c, 'med')
     AND EXISTS (SELECT 1 FROM sub_med_infractions m WHERE m.id = _i AND m.company_id = _c AND m.status IN ('aberta','defesa'));
END $$;
CREATE OR REPLACE FUNCTION app_private.sub_med_path_company(_name text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN split_part(_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN split_part(_name, '/', 1)::uuid END;
$$;
CREATE POLICY "MED sub: quem cuida de MED anexa" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'sub-med' AND app_private.sub_med_path_ok(name));
CREATE POLICY "MED sub: membro e equipe da Sub leem" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'sub-med' AND (app_private.sub_can(app_private.sub_med_path_company(name), 'med') OR app_private.has_role(auth.uid(), 'admin')));
-- A regra restritiva `block_dangerous_uploads_all_user_buckets` não foi mexida: o próprio bucket só aceita PDF/JPEG/PNG
-- (allowed_mime_types) e a política de envio só aceita nome terminado em .pdf/.jpg/.jpeg/.png.

-- ───────────── apoio ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_balance(_company uuid, _sub uuid, _env text, _bucket text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT amount_cents FROM sub_balances WHERE company_id = _company AND subaccount_key = coalesce(_sub, '00000000-0000-0000-0000-000000000000'::uuid)
    AND environment = _env AND bucket = _bucket), 0);
$$;

CREATE OR REPLACE FUNCTION app_private.sub_med_event(_inf uuid, _company uuid, _kind text, _label text, _tone text, _details jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO sub_med_events (infraction_id, company_id, kind, label, tone, actor_user_id, details) VALUES (_inf, _company, _kind, left(_label, 300), _tone, auth.uid(), coalesce(_details, '{}'::jsonb));
$$;

-- ───────────── abrir e decidir (banco 2, quando a parceira avisa) ─────────────
-- Prende o valor da infração do saldo DISPONÍVEL da dona (o que der). O item 5 (liquidação) completa com o "a liberar".
CREATE OR REPLACE FUNCTION app_private.sub_med_open(_env text, _partner_id text, _e2e text, _amount_cents bigint, _reason text,
  _partner_deadline timestamptz, _protocol text DEFAULT NULL, _data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r sub_pix_received; _m sub_med_infractions; _avail bigint; _take bigint; _g uuid := gen_random_uuid();
BEGIN
  SELECT * INTO _m FROM sub_med_infractions WHERE environment = _env AND partner_infraction_id = _partner_id;
  IF FOUND THEN RETURN jsonb_build_object('result', 'repetido', 'infraction_id', _m.id); END IF;
  SELECT * INTO _r FROM sub_pix_received WHERE environment = _env AND e2e_id = _e2e;
  IF NOT FOUND OR _r.company_id IS NULL THEN RETURN jsonb_build_object('result', 'sem_pix'); END IF;
  INSERT INTO sub_med_infractions (company_id, subaccount_id, environment, received_id, charge_id, e2e_id, partner_infraction_id, protocol,
    amount_cents, reason, partner_deadline, sub_deadline, partner_data, ledger_group_id, status, partner_status)
  VALUES (_r.company_id, _r.subaccount_id, _env, _r.id, _r.charge_id, _e2e, _partner_id, _protocol, _amount_cents, left(_reason, 300),
    _partner_deadline, CASE WHEN _partner_deadline IS NOT NULL THEN _partner_deadline - interval '24 hours' END, coalesce(_data, '{}'::jsonb), _g, 'aberta', 'ABERTA')
  RETURNING * INTO _m;
  -- trava o saldo e prende o que houver
  PERFORM 1 FROM sub_balances WHERE company_id = _r.company_id AND subaccount_key = coalesce(_r.subaccount_id, '00000000-0000-0000-0000-000000000000'::uuid)
    AND environment = _env AND bucket = 'disponivel' FOR UPDATE;
  _avail := app_private.sub_balance(_r.company_id, _r.subaccount_id, _env, 'disponivel');
  _take := least(_avail, _amount_cents);
  IF _take > 0 THEN
    PERFORM app_private.sub_ledger_move(_r.company_id, _r.subaccount_id, _env, 'disponivel', 'bloqueado_med', _take, 'bloqueio_med', 'med', _m.id, _g,
      'med_block:' || _m.id, 'Bloqueio MED ' || _m.public_id);
  END IF;
  UPDATE sub_med_infractions SET blocked_cents = _take WHERE id = _m.id RETURNING * INTO _m;
  UPDATE sub_pix_received SET status = 'em_med' WHERE id = _r.id;
  PERFORM app_private.sub_med_event(_m.id, _m.company_id, 'aberta', 'Infração aberta pela instituição do pagador' || coalesce(': ' || _reason, ''), 'bad');
  PERFORM app_private.sub_med_event(_m.id, _m.company_id, 'bloqueio',
    CASE WHEN _take >= _amount_cents THEN 'Valor bloqueado no saldo' WHEN _take > 0 THEN 'Bloqueio parcial: o saldo não cobria o valor inteiro' ELSE 'Sem saldo para bloquear' END,
    CASE WHEN _take >= _amount_cents THEN 'warn' ELSE 'bad' END, jsonb_build_object('bloqueado', _take, 'valor', _amount_cents));
  PERFORM app_private.sub_emit_event(_m.company_id, _env, 'med.aberta', 'med', _m.id, jsonb_build_object('id', _m.public_id, 'e2e_id', _e2e, 'valor', _amount_cents,
    'bloqueado', _take, 'prazo', _m.sub_deadline, 'subconta_id', _m.subaccount_id), 'med.aberta:' || _m.id);
  RETURN jsonb_build_object('result', 'aberta', 'infraction_id', _m.id, 'blocked', _take);
END $$;

-- _result: aceita (devolve _refunded_cents ao pagador), rejeitada (a favor do cliente) ou cancelada.
CREATE OR REPLACE FUNCTION app_private.sub_med_decide(_env text, _partner_id text, _result text, _refunded_cents bigint DEFAULT 0, _partner_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _m sub_med_infractions; _ref bigint := 0; _rest bigint;
BEGIN
  IF _result NOT IN ('aceita','rejeitada','cancelada') THEN RAISE EXCEPTION 'resultado inválido'; END IF;
  SELECT * INTO _m FROM sub_med_infractions WHERE environment = _env AND partner_infraction_id = _partner_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'nao_encontrada'); END IF;
  IF _m.status IN ('aceita','rejeitada','cancelada') THEN RETURN jsonb_build_object('result', 'repetido'); END IF;
  IF _result = 'aceita' THEN _ref := least(greatest(coalesce(_refunded_cents, _m.amount_cents), 0), _m.blocked_cents); END IF;
  _rest := _m.blocked_cents - _ref;
  IF _ref > 0 THEN
    PERFORM app_private.sub_ledger_post(_m.company_id, _m.subaccount_id, _env, 'bloqueado_med', -_ref, 'devolucao_med', 'med', _m.id, _m.ledger_group_id,
      'med_refund:' || _m.id, 'Devolução MED ' || _m.public_id, _m.e2e_id);
  END IF;
  IF _rest > 0 THEN
    PERFORM app_private.sub_ledger_move(_m.company_id, _m.subaccount_id, _env, 'bloqueado_med', 'disponivel', _rest, 'desbloqueio_med', 'med', _m.id, _m.ledger_group_id,
      'med_unblock:' || _m.id, 'Desbloqueio MED ' || _m.public_id);
  END IF;
  UPDATE sub_med_infractions SET status = _result, refunded_cents = _ref, finalized_at = now(), partner_status = coalesce(_partner_status, partner_status) WHERE id = _m.id RETURNING * INTO _m;
  IF _m.received_id IS NOT NULL THEN
    UPDATE sub_pix_received SET status = CASE WHEN _ref > 0 AND _ref >= amount_cents THEN 'devolvido' WHEN _ref > 0 THEN 'devolvido_parcial' ELSE 'creditado' END,
      refunded_cents = refunded_cents + _ref WHERE id = _m.received_id;
  END IF;
  PERFORM app_private.sub_med_event(_m.id, _m.company_id, 'decisao',
    CASE _result WHEN 'aceita' THEN 'Decidida a favor do pagador: valor devolvido' WHEN 'rejeitada' THEN 'Decidida a seu favor: valor desbloqueado' ELSE 'Infração cancelada: valor desbloqueado' END,
    CASE _result WHEN 'aceita' THEN 'bad' ELSE 'ok' END, jsonb_build_object('devolvido', _ref, 'desbloqueado', _rest));
  PERFORM app_private.sub_emit_event(_m.company_id, _env, 'med.decidida', 'med', _m.id, jsonb_build_object('id', _m.public_id, 'resultado', _result, 'devolvido', _ref), 'med.decidida:' || _m.id);
  RETURN jsonb_build_object('result', _result, 'refunded', _ref, 'unblocked', _rest);
END $$;

-- ───────────── tela ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_med_json(_m public.sub_med_infractions) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', _m.id, 'public_id', _m.public_id, 'e2e', _m.e2e_id, 'txid', ch.txid, 'charge_ref', ch.public_id,
    'subconta', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id', s.public_id, 'name', s.name) END,
    'payer', r.payer_name, 'amount_cents', _m.amount_cents, 'blocked_cents', CASE WHEN _m.status IN ('aberta','defesa') THEN _m.blocked_cents ELSE 0 END,
    'reason', _m.reason, 'status', _m.status, 'opened_at', _m.opened_at, 'sub_deadline', _m.sub_deadline, 'partner_deadline', _m.partner_deadline,
    'paid_at', r.paid_at, 'finalized_at', _m.finalized_at, 'refunded_cents', _m.refunded_cents,
    'timeline', coalesce((SELECT jsonb_agg(jsonb_build_object('at', e.created_at, 'label', e.label, 'tone', e.tone) ORDER BY e.created_at) FROM sub_med_events e WHERE e.infraction_id = _m.id), '[]'::jsonb),
    'defense', (SELECT jsonb_build_object('text', string_agg(d.text, E'\n\nComplemento: ' ORDER BY d.version),
                  'files', coalesce(jsonb_agg(f) FILTER (WHERE f IS NOT NULL), '[]'::jsonb), 'at', max(d.submitted_at),
                  'by', (SELECT coalesce(nullif(p.full_name, ''), 'Sua equipe') FROM sub_med_defenses d2 LEFT JOIN profiles p ON p.user_id = d2.submitted_by
                          WHERE d2.infraction_id = _m.id ORDER BY d2.version DESC LIMIT 1))
                FROM sub_med_defenses d LEFT JOIN LATERAL jsonb_array_elements(d.files) f ON true WHERE d.infraction_id = _m.id HAVING count(*) > 0))
    FROM (SELECT 1) x LEFT JOIN sub_pix_charges ch ON ch.id = _m.charge_id LEFT JOIN sub_subaccounts s ON s.id = _m.subaccount_id LEFT JOIN sub_pix_received r ON r.id = _m.received_id;
$$;

CREATE OR REPLACE FUNCTION app_private.sub_list_med(_env text DEFAULT 'producao', _limit int DEFAULT 300) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver');
BEGIN
  RETURN jsonb_build_object(
    'items', coalesce((SELECT jsonb_agg(app_private.sub_med_json(m) ORDER BY m.opened_at DESC)
                         FROM (SELECT * FROM sub_med_infractions WHERE company_id = _c AND environment = _env ORDER BY opened_at DESC LIMIT least(greatest(_limit, 1), 500)) m), '[]'::jsonb),
    -- taxa de MED dos últimos 30 dias: infrações / Pix recebidos
    'rate30d', (SELECT CASE WHEN count(*) = 0 THEN 0 ELSE round(100.0 * (SELECT count(*) FROM sub_med_infractions WHERE company_id = _c AND environment = _env AND opened_at >= now() - interval '30 days') / count(*), 2) END
                  FROM sub_pix_received WHERE company_id = _c AND environment = _env AND paid_at >= now() - interval '30 days'));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_submit_med_defense(_id uuid, _text text, _files jsonb DEFAULT '[]'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _c uuid := app_private.sub_require('med'); _m sub_med_infractions; _t text := btrim(coalesce(_text, '')); _v int; _f jsonb; _clean jsonb := '[]'::jsonb; _obj record;
BEGIN
  SELECT * INTO _m FROM sub_med_infractions WHERE id = _id AND company_id = _c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'infração não encontrada'; END IF;
  IF _m.status NOT IN ('aberta','defesa') THEN RAISE EXCEPTION 'esta infração já foi decidida'; END IF;
  IF _m.sub_deadline IS NOT NULL AND now() > _m.sub_deadline THEN RAISE EXCEPTION 'o prazo da defesa passou; fale com o suporte'; END IF;
  SELECT coalesce(max(version), 0) + 1 INTO _v FROM sub_med_defenses WHERE infraction_id = _id;
  IF _v = 1 AND char_length(_t) < 50 THEN RAISE EXCEPTION 'escreva a defesa com pelo menos 50 caracteres'; END IF;
  IF char_length(_t) < 1 OR char_length(_t) > 4000 THEN RAISE EXCEPTION 'a defesa tem de 1 a 4000 caracteres'; END IF;
  IF jsonb_typeof(coalesce(_files, '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(_files, '[]'::jsonb)) > 5 THEN RAISE EXCEPTION 'no máximo 5 anexos'; END IF;
  IF (SELECT count(*) FROM sub_med_defenses d, jsonb_array_elements(d.files) x WHERE d.infraction_id = _id) + jsonb_array_length(coalesce(_files, '[]'::jsonb)) > 5 THEN
    RAISE EXCEPTION 'no máximo 5 anexos por infração';
  END IF;
  FOR _f IN SELECT value FROM jsonb_array_elements(coalesce(_files, '[]'::jsonb)) LOOP
    IF split_part(_f->>'path', '/', 1) <> _c::text OR split_part(_f->>'path', '/', 2) <> _id::text THEN RAISE EXCEPTION 'anexo fora da pasta da infração'; END IF;
    SELECT o.name, (o.metadata->>'size')::int AS size, o.metadata->>'mimetype' AS mime INTO _obj FROM storage.objects o WHERE o.bucket_id = 'sub-med' AND o.name = _f->>'path';
    IF NOT FOUND THEN RAISE EXCEPTION 'anexo não encontrado: %', left(_f->>'name', 60); END IF;
    _clean := _clean || jsonb_build_object('path', _obj.name, 'name', left(coalesce(_f->>'name', split_part(_obj.name, '/', 3)), 120), 'size', _obj.size, 'mime', _obj.mime);
  END LOOP;
  INSERT INTO sub_med_defenses (infraction_id, company_id, version, text, files, submitted_by) VALUES (_id, _c, _v, _t, _clean, auth.uid());
  UPDATE sub_med_infractions SET status = 'defesa' WHERE id = _id RETURNING * INTO _m;
  PERFORM app_private.sub_med_event(_id, _c, 'defesa', CASE WHEN _v = 1 THEN 'Defesa enviada' ELSE 'Defesa complementada' END || CASE WHEN jsonb_array_length(_clean) > 0 THEN format(' com %s anexo(s)', jsonb_array_length(_clean)) ELSE '' END, 'run');
  PERFORM app_private.sub_audit(_c, 'med.defesa', 'med', _id::text, jsonb_build_object('versao', _v, 'anexos', jsonb_array_length(_clean)));
  PERFORM app_private.sub_emit_event(_c, _m.environment, 'med.defesa_enviada', 'med', _id, jsonb_build_object('id', _m.public_id, 'versao', _v), 'med.defesa:' || _id || ':' || _v);
  RETURN app_private.sub_med_json(_m);
END $$;

CREATE OR REPLACE FUNCTION public.sub_list_med(_env text DEFAULT 'producao', _limit int DEFAULT 300) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_med(_env, _limit); $$;
CREATE OR REPLACE FUNCTION public.sub_submit_med_defense(_id uuid, _text text, _files jsonb DEFAULT '[]'::jsonb) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_submit_med_defense(_id, _text, _files); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app_private.sub_list_med(text,integer)', 'public.sub_list_med(text,integer)',
    'app_private.sub_submit_med_defense(uuid,text,jsonb)', 'public.sub_submit_med_defense(uuid,text,jsonb)',
    'app_private.sub_med_path_ok(text)', 'app_private.sub_med_path_company(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app_private.sub_med_open(text,text,text,bigint,text,timestamptz,text,jsonb)', 'app_private.sub_med_decide(text,text,text,bigint,text)',
    'app_private.sub_med_json(public.sub_med_infractions)', 'app_private.sub_med_event(uuid,uuid,text,text,text,jsonb)', 'app_private.sub_balance(uuid,uuid,text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;

-- Depois (mesmo dia): `app_private.sub_subaccount_json` passou a contar as infrações abertas (`med_open`) da subconta
-- em `sub_med_infractions` (status aberta|defesa); o resto da função ficou igual ao do item 2.
