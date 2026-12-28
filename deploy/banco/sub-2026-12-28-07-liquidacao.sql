-- CoinPag Sub, banco 1, item 5: liquidação (agenda do que libera quando, a partir dos Pix recebidos e das regras
-- de prazo e reserva).
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * Regras: `sub_companies.settlement_days` (prazo de liberação, D+N), `reserve_pct` e `reserve_days` (reserva de
--    segurança); a subconta pode ter as suas (`sub_subaccounts.*`, nulo = a da empresa). Padrão 0: tudo cai na hora,
--    como hoje. Quem define é a CoinPag Sub (admin).
--  * Gancho `app_private.sub_settlement_on_received(_received_id)`, chamado pelo banco 2 depois do crédito (e do
--    split): para cada conta que ficou com dinheiro desse Pix (soma do disponível lançado com ref = o recebido),
--    move a reserva para o balde `reserva` (kind reserva_retida) e o resto, se houver prazo, para `a_liberar`
--    (kind liquidacao), e grava a agenda em `sub_settlements`. Nunca derruba o crédito do Pix.
--  * `app_private.sub_release_due_settlements()` (pg_cron de 5 em 5 min) solta o que venceu de volta para o
--    disponível (kinds liquidacao / reserva_liberada), com chave idempotente por item.
--  * MED: `sub_med_open` agora, se o disponível não cobre, prende também o que ainda está a liberar daquele Pix
--    (itens viram `usada_med`).
--  * Retenção cautelar da equipe da Sub: `app_private.sub_staff_hold_settlement` (item fica `retida`, sem data).

BEGIN;

ALTER TABLE public.sub_companies
  ADD COLUMN IF NOT EXISTS settlement_days int NOT NULL DEFAULT 0 CHECK (settlement_days BETWEEN 0 AND 60),
  ADD COLUMN IF NOT EXISTS reserve_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (reserve_pct >= 0 AND reserve_pct <= 50),
  ADD COLUMN IF NOT EXISTS reserve_days int NOT NULL DEFAULT 0 CHECK (reserve_days BETWEEN 0 AND 180);
GRANT SELECT (settlement_days, reserve_pct, reserve_days) ON public.sub_companies TO authenticated;
ALTER TABLE public.sub_subaccounts
  ADD COLUMN IF NOT EXISTS settlement_days int CHECK (settlement_days IS NULL OR settlement_days BETWEEN 0 AND 60),
  ADD COLUMN IF NOT EXISTS reserve_pct numeric(5,2) CHECK (reserve_pct IS NULL OR (reserve_pct >= 0 AND reserve_pct <= 50)),
  ADD COLUMN IF NOT EXISTS reserve_days int CHECK (reserve_days IS NULL OR reserve_days BETWEEN 0 AND 180);
GRANT SELECT (settlement_days, reserve_pct, reserve_days) ON public.sub_subaccounts TO authenticated;

CREATE TABLE public.sub_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  subaccount_id uuid,
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  received_id uuid REFERENCES public.sub_pix_received(id) ON DELETE RESTRICT,
  bucket text NOT NULL CHECK (bucket IN ('a_liberar','reserva')),
  reason text NOT NULL CHECK (reason IN ('prazo_cliente','reserva','retencao_cautelar')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  release_at timestamptz,
  status text NOT NULL DEFAULT 'prevista' CHECK (status IN ('prevista','liberada','retida','usada_med','cancelada')),
  hold_reason text CHECK (hold_reason IS NULL OR char_length(hold_reason) <= 300),
  released_at timestamptz,
  ledger_group_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, subaccount_id) REFERENCES public.sub_subaccounts (company_id, id)
);
CREATE INDEX sub_settlements_received ON public.sub_settlements (received_id);
CREATE INDEX sub_settlements_due ON public.sub_settlements (release_at) WHERE status = 'prevista';
CREATE INDEX sub_settlements_company ON public.sub_settlements (company_id, environment, status, release_at);
CREATE TRIGGER sub_settlements_touch BEFORE UPDATE ON public.sub_settlements FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
ALTER TABLE public.sub_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_settlements FROM anon, authenticated, public;
GRANT ALL ON public.sub_settlements TO service_role;
GRANT SELECT (id, company_id, subaccount_id, environment, received_id, bucket, reason, amount_cents, release_at, status, released_at, created_at, updated_at)
  ON public.sub_settlements TO authenticated;
CREATE POLICY "sub: membro vê a agenda" ON public.sub_settlements FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));

-- ───────────── gancho do Pix recebido (banco 2) ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_settlement_on_received(_received_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r sub_pix_received; _co sub_companies; _acc record; _days int; _pct numeric; _rdays int; _res bigint; _rest bigint; _g uuid := gen_random_uuid(); _base timestamptz;
BEGIN
  SELECT * INTO _r FROM sub_pix_received WHERE id = _received_id;
  IF NOT FOUND OR _r.company_id IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM sub_settlements WHERE received_id = _received_id) THEN RETURN; END IF; -- idempotente
  SELECT * INTO _co FROM sub_companies WHERE id = _r.company_id;
  _base := coalesce(_r.paid_at, now());
  BEGIN
    FOR _acc IN
      SELECT l.subaccount_id, sum(l.amount_cents) AS net FROM sub_ledger l
       WHERE l.company_id = _r.company_id AND l.environment = _r.environment AND l.bucket = 'disponivel'
         AND l.ref_id = _r.id AND l.ref_type IN ('recebido','split')
       GROUP BY l.subaccount_id HAVING sum(l.amount_cents) > 0
    LOOP
      SELECT coalesce(s.settlement_days, _co.settlement_days), coalesce(s.reserve_pct, _co.reserve_pct), coalesce(s.reserve_days, _co.reserve_days)
        INTO _days, _pct, _rdays FROM (SELECT 1) x LEFT JOIN sub_subaccounts s ON s.id = _acc.subaccount_id;
      _res := CASE WHEN _pct > 0 AND _rdays > 0 THEN floor(_acc.net * _pct / 100)::bigint ELSE 0 END;
      _rest := CASE WHEN _days > 0 THEN _acc.net - _res ELSE 0 END;
      IF _res > 0 THEN
        PERFORM app_private.sub_ledger_move(_r.company_id, _acc.subaccount_id, _r.environment, 'disponivel', 'reserva', _res, 'reserva_retida', 'liquidacao', _r.id, _g,
          'settle_res:' || _r.id || ':' || coalesce(_acc.subaccount_id::text, 'principal'), 'Reserva de segurança');
        INSERT INTO sub_settlements (company_id, subaccount_id, environment, received_id, bucket, reason, amount_cents, release_at, ledger_group_id)
        VALUES (_r.company_id, _acc.subaccount_id, _r.environment, _r.id, 'reserva', 'reserva', _res, _base + make_interval(days => _rdays), _g);
      END IF;
      IF _rest > 0 THEN
        PERFORM app_private.sub_ledger_move(_r.company_id, _acc.subaccount_id, _r.environment, 'disponivel', 'a_liberar', _rest, 'liquidacao', 'liquidacao', _r.id, _g,
          'settle_hold:' || _r.id || ':' || coalesce(_acc.subaccount_id::text, 'principal'), 'A liberar em D+' || _days);
        INSERT INTO sub_settlements (company_id, subaccount_id, environment, received_id, bucket, reason, amount_cents, release_at, ledger_group_id)
        VALUES (_r.company_id, _acc.subaccount_id, _r.environment, _r.id, 'a_liberar', 'prazo_cliente', _rest, _base + make_interval(days => _days), _g);
      END IF;
    END LOOP;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'sub_settlement_on_received: agenda não criada para % (%)', _received_id, SQLERRM;
  END;
END $$;

-- ───────────── liberação (pg_cron) ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_release_due_settlements(_limit int DEFAULT 500) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s sub_settlements; _n int := 0;
BEGIN
  FOR _s IN SELECT * FROM sub_settlements WHERE status = 'prevista' AND release_at <= now() ORDER BY release_at LIMIT greatest(_limit, 1) FOR UPDATE SKIP LOCKED LOOP
    BEGIN
      PERFORM app_private.sub_ledger_move(_s.company_id, _s.subaccount_id, _s.environment, _s.bucket, 'disponivel', _s.amount_cents,
        CASE WHEN _s.bucket = 'reserva' THEN 'reserva_liberada' ELSE 'liquidacao' END, 'liquidacao', _s.id, _s.ledger_group_id,
        'settle_release:' || _s.id, CASE WHEN _s.bucket = 'reserva' THEN 'Reserva liberada' ELSE 'Valor liberado' END);
      UPDATE sub_settlements SET status = 'liberada', released_at = now() WHERE id = _s.id;
      _n := _n + 1;
    EXCEPTION WHEN others THEN
      RAISE WARNING 'sub_release_due_settlements: % não liberado (%)', _s.id, SQLERRM;
    END;
  END LOOP;
  RETURN _n;
END $$;

-- Retenção cautelar (equipe da Sub; o admin embrulha com senha e auditoria).
CREATE OR REPLACE FUNCTION app_private.sub_staff_hold_settlement(_id uuid, _hold boolean, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _hold THEN
    UPDATE sub_settlements SET status = 'retida', reason = 'retencao_cautelar', hold_reason = left(_reason, 300) WHERE id = _id AND status = 'prevista';
  ELSE
    UPDATE sub_settlements SET status = 'prevista', reason = CASE WHEN bucket = 'reserva' THEN 'reserva' ELSE 'prazo_cliente' END, hold_reason = NULL,
      release_at = greatest(coalesce(release_at, now()), now()) WHERE id = _id AND status = 'retida';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'item da agenda não encontrado nessa situação'; END IF;
END $$;

-- ───────────── MED também prende o que ainda está a liberar ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_med_open(_env text, _partner_id text, _e2e text, _amount_cents bigint, _reason text,
  _partner_deadline timestamptz, _protocol text DEFAULT NULL, _data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r sub_pix_received; _m sub_med_infractions; _avail bigint; _take bigint; _more bigint; _need bigint; _g uuid := gen_random_uuid(); _s sub_settlements;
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
  PERFORM 1 FROM sub_balances WHERE company_id = _r.company_id AND subaccount_key = coalesce(_r.subaccount_id, '00000000-0000-0000-0000-000000000000'::uuid)
    AND environment = _env FOR UPDATE;
  _avail := app_private.sub_balance(_r.company_id, _r.subaccount_id, _env, 'disponivel');
  _take := least(_avail, _amount_cents);
  IF _take > 0 THEN
    PERFORM app_private.sub_ledger_move(_r.company_id, _r.subaccount_id, _env, 'disponivel', 'bloqueado_med', _take, 'bloqueio_med', 'med', _m.id, _g,
      'med_block:' || _m.id, 'Bloqueio MED ' || _m.public_id);
  END IF;
  -- Faltou: usa o que ainda está a liberar deste mesmo Pix (prazo e reserva), na ordem de liberação.
  _need := _amount_cents - _take;
  FOR _s IN SELECT * FROM sub_settlements WHERE received_id = _r.id AND subaccount_id IS NOT DISTINCT FROM _r.subaccount_id AND status IN ('prevista','retida')
             ORDER BY release_at NULLS LAST FOR UPDATE LOOP
    EXIT WHEN _need <= 0;
    _more := least(_s.amount_cents, _need);
    PERFORM app_private.sub_ledger_move(_r.company_id, _r.subaccount_id, _env, _s.bucket, 'bloqueado_med', _more, 'bloqueio_med', 'med', _m.id, _g,
      'med_block:' || _m.id || ':' || _s.id, 'Bloqueio MED ' || _m.public_id || ' (a liberar)');
    IF _more = _s.amount_cents THEN
      UPDATE sub_settlements SET status = 'usada_med' WHERE id = _s.id;
    ELSE
      UPDATE sub_settlements SET amount_cents = amount_cents - _more WHERE id = _s.id;
      INSERT INTO sub_settlements (company_id, subaccount_id, environment, received_id, bucket, reason, amount_cents, release_at, status, ledger_group_id)
      VALUES (_s.company_id, _s.subaccount_id, _s.environment, _s.received_id, _s.bucket, _s.reason, _more, _s.release_at, 'usada_med', _g);
    END IF;
    _take := _take + _more; _need := _need - _more;
  END LOOP;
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

-- ───────────── tela ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_list_settlements(_env text DEFAULT 'producao', _limit int DEFAULT 3000) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver'); _co sub_companies; _lim int := least(greatest(coalesce(_limit, 3000), 1), 5000); _items jsonb; _n int;
BEGIN
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  WITH base AS (
    SELECT st.*, s.public_id AS sub_ref, s.name AS sub_name, r.payer_name FROM sub_settlements st
      LEFT JOIN sub_subaccounts s ON s.id = st.subaccount_id LEFT JOIN sub_pix_received r ON r.id = st.received_id
     WHERE st.company_id = _c AND st.environment = _env
       AND (st.status IN ('prevista','retida') OR coalesce(st.released_at, st.updated_at) >= now() - interval '90 days')
     ORDER BY st.release_at NULLS LAST LIMIT _lim + 1
  )
  SELECT count(*), coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'data', CASE WHEN b.status = 'retida' THEN NULL ELSE b.release_at END,
           'valor_cents', b.amount_cents, 'motivo', b.reason, 'status', b.status,
           'subconta', CASE WHEN b.subaccount_id IS NOT NULL THEN jsonb_build_object('id', b.sub_ref, 'nome', b.sub_name) END,
           'origem', CASE WHEN b.payer_name IS NOT NULL THEN 'Pix de ' || b.payer_name ELSE 'Pix recebido' END)), '[]'::jsonb)
    INTO _n, _items FROM (SELECT * FROM base LIMIT _lim) b;
  RETURN jsonb_build_object('items', _items, 'capped', (SELECT count(*) FROM sub_settlements st WHERE st.company_id = _c AND st.environment = _env AND (st.status IN ('prevista','retida') OR coalesce(st.released_at, st.updated_at) >= now() - interval '90 days')) > _lim,
    'policy', jsonb_build_object('settlement_days', _co.settlement_days, 'reserve_pct', _co.reserve_pct, 'reserve_days', _co.reserve_days));
END $$;

CREATE OR REPLACE FUNCTION public.sub_list_settlements(_env text DEFAULT 'producao', _limit int DEFAULT 3000) RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_settlements(_env, _limit); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app_private.sub_list_settlements(text,integer)', 'public.sub_list_settlements(text,integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app_private.sub_settlement_on_received(uuid)', 'app_private.sub_release_due_settlements(integer)', 'app_private.sub_staff_hold_settlement(uuid,boolean,text)',
    'app_private.sub_med_open(text,text,text,bigint,text,timestamptz,text,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- de 5 em 5 minutos
SELECT cron.schedule('sub-release-settlements', '*/5 * * * *', $cron$SELECT app_private.sub_release_due_settlements(500)$cron$)
 WHERE NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sub-release-settlements');

COMMIT;
