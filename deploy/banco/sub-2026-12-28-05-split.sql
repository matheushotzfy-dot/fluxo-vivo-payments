-- CoinPag Sub, banco 1, item 3: split (divisão de cada Pix recebido entre a dona da cobrança, subcontas e a conta principal).
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * Regras com revisões: `sub_split_rules` (nome, situação, revisão atual) + `sub_split_revisions` (quem paga a
--    tarifa) + `sub_split_destinations` (até 20 por revisão: dona da cobrança, conta principal ou subconta; percentual
--    ou valor fixo). Editar = revisão nova; a cobrança guarda a revisão (`sub_pix_charges.split_revision`) e, se não
--    guardar, vale a revisão atual na hora do pagamento.
--  * Conta pura `app_private.sub_split_compute` (IMMUTABLE), a MESMA de `src/features/sub/ops/splitModel.ts`
--    (fixos primeiro, percentuais sobre o resto, centavo que sobra para a dona, tarifa da dona/rateada/da principal).
--  * Gancho `app_private.sub_split_on_received(_received_id)`: o banco 2 chama dentro do crédito do Pix (que já pôs o
--    valor cheio na dona e tirou a tarifa dela). O split move o líquido de cada destino da dona para ele com
--    `sub_ledger_post` (idempotente por chave `split:<recebido>:<n>`). NUNCA levanta erro para fora: se algo falhar
--    (saldo da principal para pagar a tarifa, subconta encerrada), desfaz só o split, grava a execução como "falhou"
--    e o dinheiro fica com a dona.
--  * Tarifa: `app_private.sub_fee_cents` (do banco 2, devolvia 0) passa a ler as MESMAS fontes da tela Taxas e
--    limites: `custom_user_fees` do dono da empresa, senão a linha da plataforma em `fees` ("Taxa PIX" % e
--    "Taxa Fixa PIX"; Pix enviado = "Taxa de Saque"). Sem nada configurado, continua 0.

BEGIN;

-- ───────────── tarifa ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_fee_cents(_company uuid, _op text, _amount bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _owner uuid; _pct numeric; _fixed numeric; _out numeric;
BEGIN
  IF _amount IS NULL OR _amount <= 0 THEN RETURN 0; END IF;
  SELECT owner_user_id INTO _owner FROM sub_companies WHERE id = _company;
  IF _op = 'pix_in' THEN
    SELECT c.pix_percentage, c.pix_fixed INTO _pct, _fixed FROM custom_user_fees c WHERE c.user_id = _owner;
    _pct := coalesce(_pct, (SELECT f.value FROM fees f WHERE f.name = 'Taxa PIX' LIMIT 1), 0);
    _fixed := coalesce(_fixed, (SELECT f.value FROM fees f WHERE f.name = 'Taxa Fixa PIX' LIMIT 1), 0);
    RETURN least(greatest(round(_amount * _pct / 100.0) + round(_fixed * 100), 0), _amount)::bigint;
  ELSIF _op = 'pix_out' THEN
    SELECT c.withdrawal_fee INTO _out FROM custom_user_fees c WHERE c.user_id = _owner;
    _out := coalesce(_out, (SELECT f.value FROM fees f WHERE f.name = 'Taxa de Saque' LIMIT 1), 0);
    RETURN greatest(round(_out * 100), 0)::bigint;
  END IF;
  RETURN 0;
END $function$;

-- Para a tela (simulador): a tarifa do Pix recebido da empresa de quem chama.
CREATE OR REPLACE FUNCTION app_private.sub_my_fees() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require(NULL); _owner uuid; _pct numeric; _fixed numeric;
BEGIN
  SELECT owner_user_id INTO _owner FROM sub_companies WHERE id = _c;
  SELECT c.pix_percentage, c.pix_fixed INTO _pct, _fixed FROM custom_user_fees c WHERE c.user_id = _owner;
  RETURN jsonb_build_object('pix_in_pct', coalesce(_pct, (SELECT f.value FROM fees f WHERE f.name = 'Taxa PIX' LIMIT 1), 0),
                            'pix_in_fixed', coalesce(_fixed, (SELECT f.value FROM fees f WHERE f.name = 'Taxa Fixa PIX' LIMIT 1), 0));
END $$;

-- ───────────── tabelas ─────────────
CREATE TABLE public.sub_split_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('sr_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  environment text NOT NULL DEFAULT 'producao' CHECK (environment IN ('producao','teste')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 60),
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa','pausada')),
  current_revision int NOT NULL DEFAULT 1 CHECK (current_revision >= 1),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
CREATE INDEX sub_split_rules_company ON public.sub_split_rules (company_id, environment, status);
CREATE TRIGGER sub_split_rules_touch BEFORE UPDATE ON public.sub_split_rules FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();

CREATE TABLE public.sub_split_revisions (
  rule_id uuid NOT NULL REFERENCES public.sub_split_rules(id) ON DELETE RESTRICT,
  revision int NOT NULL CHECK (revision >= 1),
  fee_payer text NOT NULL CHECK (fee_payer IN ('dono','rateado','principal')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rule_id, revision)
);
CREATE TRIGGER sub_split_revisions_immutable BEFORE UPDATE OR DELETE ON public.sub_split_revisions FOR EACH ROW EXECUTE FUNCTION app_private.sub_audit_guard();

CREATE TABLE public.sub_split_destinations (
  rule_id uuid NOT NULL,
  revision int NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 20),
  target_type text NOT NULL CHECK (target_type IN ('dona','principal','subconta')),
  subaccount_id uuid REFERENCES public.sub_subaccounts(id) ON DELETE RESTRICT,
  mode text NOT NULL CHECK (mode IN ('pct','fixed')),
  pct numeric(5,2) CHECK (pct IS NULL OR (pct > 0 AND pct <= 100)),
  fixed_cents bigint CHECK (fixed_cents IS NULL OR fixed_cents > 0),
  PRIMARY KEY (rule_id, revision, position),
  FOREIGN KEY (rule_id, revision) REFERENCES public.sub_split_revisions (rule_id, revision) ON DELETE RESTRICT,
  CHECK ((target_type = 'subconta') = (subaccount_id IS NOT NULL)),
  CHECK ((mode = 'pct') = (pct IS NOT NULL) AND (mode = 'fixed') = (fixed_cents IS NOT NULL))
);
CREATE TRIGGER sub_split_destinations_immutable BEFORE UPDATE OR DELETE ON public.sub_split_destinations FOR EACH ROW EXECUTE FUNCTION app_private.sub_audit_guard();

CREATE TABLE public.sub_split_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE DEFAULT ('sx_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  environment text NOT NULL,
  rule_id uuid NOT NULL REFERENCES public.sub_split_rules(id) ON DELETE RESTRICT,
  revision int NOT NULL,
  charge_id uuid,
  received_id uuid NOT NULL UNIQUE,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  fee_cents bigint NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  parts jsonb NOT NULL DEFAULT '[]'::jsonb,
  group_id uuid,
  status text NOT NULL CHECK (status IN ('executado','falhou')),
  error text,
  executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sub_split_executions_company ON public.sub_split_executions (company_id, executed_at DESC);
CREATE INDEX sub_split_executions_rule ON public.sub_split_executions (rule_id, executed_at DESC);

ALTER TABLE public.sub_split_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_split_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_split_destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_split_executions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_split_rules, public.sub_split_revisions, public.sub_split_destinations, public.sub_split_executions FROM anon, authenticated, public;
GRANT ALL ON public.sub_split_rules, public.sub_split_revisions, public.sub_split_destinations, public.sub_split_executions TO service_role;
GRANT SELECT ON public.sub_split_rules, public.sub_split_revisions, public.sub_split_destinations, public.sub_split_executions TO authenticated;
CREATE POLICY "sub: membro vê as regras de split" ON public.sub_split_rules FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));
CREATE POLICY "sub: membro vê as revisões de split" ON public.sub_split_revisions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sub_split_rules r WHERE r.id = rule_id AND app_private.sub_can(r.company_id, 'ver')));
CREATE POLICY "sub: membro vê os destinos de split" ON public.sub_split_destinations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sub_split_rules r WHERE r.id = rule_id AND app_private.sub_can(r.company_id, 'ver')));
CREATE POLICY "sub: membro vê os splits executados" ON public.sub_split_executions FOR SELECT TO authenticated USING (app_private.sub_can(company_id, 'ver'));

-- Regra padrão da subconta e regra da cobrança: da mesma empresa.
ALTER TABLE public.sub_subaccounts ADD CONSTRAINT sub_subaccounts_split_rule_fk FOREIGN KEY (company_id, split_rule_id) REFERENCES public.sub_split_rules (company_id, id);
ALTER TABLE public.sub_pix_charges ADD CONSTRAINT sub_pix_charges_split_rule_fk FOREIGN KEY (company_id, split_rule_id) REFERENCES public.sub_split_rules (company_id, id);

-- ───────────── conta pura (igual a splitModel.ts) ─────────────
-- _dests: [{target:'dona'|'principal'|'subconta', subaccount_id, label, mode:'pct'|'fixed', pct, cents}]
CREATE OR REPLACE FUNCTION app_private.sub_split_compute(_amount bigint, _fee bigint, _payer text, _dests jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  n int := jsonb_array_length(coalesce(_dests, '[]'::jsonb));
  gross bigint[]; fees bigint[]; i int; d jsonb; fixed_sum bigint := 0; rest bigint; owner_idx int := 0; leftover bigint;
  pct_sum numeric := 0; has_fixed boolean := false; has_pct boolean := false; who int; given bigint := 0; big int := 1; lines jsonb := '[]'::jsonb;
  targets text[] := '{}'; key text;
BEGIN
  IF n = 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'adicione pelo menos um destino'); END IF;
  IF n > 20 THEN RETURN jsonb_build_object('ok', false, 'error', 'no máximo 20 destinos por regra'); END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'valor da cobrança inválido'); END IF;
  gross := array_fill(0::bigint, ARRAY[n]); fees := array_fill(0::bigint, ARRAY[n]);
  FOR i IN 1..n LOOP
    d := _dests->(i - 1);
    key := (d->>'target') || ':' || coalesce(d->>'subaccount_id', '');
    IF key = ANY (targets) THEN RETURN jsonb_build_object('ok', false, 'error', 'o mesmo destino aparece duas vezes'); END IF;
    targets := targets || key;
    IF d->>'target' = 'dona' THEN
      IF owner_idx > 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'só um destino pode ser a dona da cobrança'); END IF;
      owner_idx := i;
    END IF;
    IF d->>'mode' = 'fixed' THEN
      IF coalesce((d->>'cents')::bigint, 0) <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'todo destino precisa de um valor maior que zero'); END IF;
      has_fixed := true; gross[i] := (d->>'cents')::bigint; fixed_sum := fixed_sum + gross[i];
    ELSE
      IF coalesce((d->>'pct')::numeric, 0) <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'todo destino precisa de um valor maior que zero'); END IF;
      IF (d->>'pct')::numeric > 100 THEN RETURN jsonb_build_object('ok', false, 'error', 'um percentual não pode passar de 100%'); END IF;
      has_pct := true; pct_sum := pct_sum + (d->>'pct')::numeric;
    END IF;
  END LOOP;
  pct_sum := round(pct_sum, 2);
  IF NOT has_fixed AND has_pct AND pct_sum <> 100 THEN RETURN jsonb_build_object('ok', false, 'error', format('a soma dos percentuais é %s%%; precisa fechar em 100%%', pct_sum)); END IF;
  IF has_fixed AND pct_sum > 100 THEN RETURN jsonb_build_object('ok', false, 'error', 'a soma dos percentuais não pode passar de 100%'); END IF;
  IF has_fixed AND pct_sum < 100 AND owner_idx = 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'escolha a dona da cobrança: ela recebe o que sobrar'); END IF;
  IF fixed_sum > _amount THEN RETURN jsonb_build_object('ok', false, 'error', 'os valores fixos somam mais que a cobrança'); END IF;
  rest := _amount - fixed_sum;
  FOR i IN 1..n LOOP
    d := _dests->(i - 1);
    IF d->>'mode' = 'pct' THEN gross[i] := floor(rest * (d->>'pct')::numeric / 100); END IF;
  END LOOP;
  leftover := _amount - (SELECT sum(x) FROM unnest(gross) x);
  gross[CASE WHEN owner_idx > 0 THEN owner_idx ELSE n END] := gross[CASE WHEN owner_idx > 0 THEN owner_idx ELSE n END] + leftover;

  _fee := greatest(coalesce(_fee, 0), 0);
  IF _payer = 'rateado' THEN
    FOR i IN 1..n LOOP fees[i] := floor(_fee * gross[i]::numeric / _amount); given := given + fees[i]; IF gross[i] > gross[big] THEN big := i; END IF; END LOOP;
    fees[big] := fees[big] + (_fee - given);
  ELSE
    who := NULL;
    IF _payer = 'principal' THEN
      FOR i IN 1..n LOOP IF (_dests->(i - 1))->>'target' = 'principal' THEN who := i; EXIT; END IF; END LOOP;
    ELSE
      who := CASE WHEN owner_idx > 0 THEN owner_idx ELSE 1 END;
    END IF;
    IF who IS NOT NULL THEN fees[who] := fees[who] + _fee; END IF;
  END IF;
  FOR i IN 1..n LOOP
    d := _dests->(i - 1);
    IF gross[i] - fees[i] < 0 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'um destino recebe menos que a tarifa desta cobrança');
    END IF;
    lines := lines || jsonb_build_object('position', i, 'target', d->>'target', 'subaccount_id', d->'subaccount_id', 'label', d->>'label',
      'owner', i = owner_idx, 'gross', gross[i], 'fee', fees[i], 'net', gross[i] - fees[i]);
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'lines', lines, 'fee', _fee, 'amount', _amount,
    'fee_outside', _payer = 'principal' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_dests) e WHERE e->>'target' = 'principal'));
END $$;

-- Destinos de uma revisão, no formato da conta pura.
CREATE OR REPLACE FUNCTION app_private.sub_split_dests_json(_rule uuid, _revision int) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('target', d.target_type, 'subaccount_id', d.subaccount_id,
           'label', CASE d.target_type WHEN 'dona' THEN 'Subconta dona da cobrança' WHEN 'principal' THEN 'Conta principal' ELSE coalesce(s.name, 'Subconta') END,
           'subaccount_ref', s.public_id, 'mode', d.mode, 'pct', d.pct, 'cents', d.fixed_cents) ORDER BY d.position), '[]'::jsonb)
    FROM sub_split_destinations d LEFT JOIN sub_subaccounts s ON s.id = d.subaccount_id
   WHERE d.rule_id = _rule AND d.revision = _revision;
$$;

-- ───────────── gancho do Pix recebido (chamado pelo banco 2) ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_split_on_received(_received_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _r sub_pix_received; _c sub_pix_charges; _rule sub_split_rules; _rev int; _payer text; _calc jsonb; _line jsonb;
  _owner uuid; _dest uuid; _g uuid := gen_random_uuid(); _fee bigint; _err text; _parts jsonb;
BEGIN
  SELECT * INTO _r FROM sub_pix_received WHERE id = _received_id;
  IF NOT FOUND OR _r.charge_id IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM sub_split_executions WHERE received_id = _received_id) THEN RETURN; END IF; -- idempotente
  SELECT * INTO _c FROM sub_pix_charges WHERE id = _r.charge_id;
  IF _c.split_rule_id IS NULL THEN RETURN; END IF;
  SELECT * INTO _rule FROM sub_split_rules WHERE id = _c.split_rule_id AND company_id = _r.company_id;
  IF NOT FOUND THEN RETURN; END IF;
  _rev := coalesce(_c.split_revision, _rule.current_revision);
  SELECT fee_payer INTO _payer FROM sub_split_revisions WHERE rule_id = _rule.id AND revision = _rev;
  _owner := _r.subaccount_id;
  -- A tarifa que o banco 2 já tirou da dona por este Pix.
  _fee := coalesce((SELECT -sum(amount_cents) FROM sub_ledger WHERE ref_type = 'recebido' AND ref_id = _r.id AND kind = 'tarifa'), 0);
  _calc := app_private.sub_split_compute(_r.amount_cents, _fee, _payer, app_private.sub_split_dests_json(_rule.id, _rev));
  IF NOT coalesce((_calc->>'ok')::boolean, false) THEN
    INSERT INTO sub_split_executions (company_id, environment, rule_id, revision, charge_id, received_id, amount_cents, fee_cents, status, error)
    VALUES (_r.company_id, _r.environment, _rule.id, _rev, _c.id, _r.id, _r.amount_cents, _fee, 'falhou', _calc->>'error');
    RETURN;
  END IF;
  _parts := '[]'::jsonb;
  BEGIN
    -- Tarifa paga pela principal que não é destino: a principal devolve a tarifa à dona antes da divisão.
    IF (_calc->>'fee_outside')::boolean AND _fee > 0 AND _owner IS NOT NULL THEN
      PERFORM app_private.sub_ledger_post(_r.company_id, NULL, _r.environment, 'disponivel', -_fee, 'split_debito', 'split', _r.id, _g,
        'split:' || _r.id || ':tarifa:de', 'Tarifa do split paga pela conta principal', _r.e2e_id);
      PERFORM app_private.sub_ledger_post(_r.company_id, _owner, _r.environment, 'disponivel', _fee, 'split_credito', 'split', _r.id, _g,
        'split:' || _r.id || ':tarifa:para', 'Tarifa do split paga pela conta principal', _r.e2e_id);
    END IF;
    FOR _line IN SELECT value FROM jsonb_array_elements(_calc->'lines') LOOP
      _dest := CASE _line->>'target' WHEN 'dona' THEN _owner WHEN 'principal' THEN NULL ELSE (_line->>'subaccount_id')::uuid END;
      IF _line->>'target' = 'subconta' AND NOT EXISTS (SELECT 1 FROM sub_subaccounts WHERE id = _dest AND company_id = _r.company_id AND status <> 'encerrada') THEN
        RAISE EXCEPTION 'subconta de destino encerrada ou de outra empresa';
      END IF;
      _parts := _parts || (_line || jsonb_build_object('account', _dest));
      CONTINUE WHEN _dest IS NOT DISTINCT FROM _owner OR (_line->>'net')::bigint = 0;
      PERFORM app_private.sub_ledger_post(_r.company_id, _owner, _r.environment, 'disponivel', -(_line->>'net')::bigint, 'split_debito', 'split', _r.id, _g,
        'split:' || _r.id || ':' || (_line->>'position') || ':de', 'Split para ' || (_line->>'label'), _r.e2e_id);
      PERFORM app_private.sub_ledger_post(_r.company_id, _dest, _r.environment, 'disponivel', (_line->>'net')::bigint, 'split_credito', 'split', _r.id, _g,
        'split:' || _r.id || ':' || (_line->>'position') || ':para', 'Split de cobrança ' || coalesce(_c.public_id, ''), _r.e2e_id);
    END LOOP;
    INSERT INTO sub_split_executions (company_id, environment, rule_id, revision, charge_id, received_id, amount_cents, fee_cents, parts, group_id, status)
    VALUES (_r.company_id, _r.environment, _rule.id, _rev, _c.id, _r.id, _r.amount_cents, _fee, _parts, _g, 'executado');
    UPDATE sub_pix_charges SET split_applied = jsonb_build_object('regra', _rule.public_id, 'revisao', _rev, 'partes', _parts) WHERE id = _c.id;
  EXCEPTION WHEN others THEN
    _err := SQLERRM;
    INSERT INTO sub_split_executions (company_id, environment, rule_id, revision, charge_id, received_id, amount_cents, fee_cents, status, error)
    VALUES (_r.company_id, _r.environment, _rule.id, _rev, _c.id, _r.id, _r.amount_cents, _fee, 'falhou', left(_err, 300));
  END;
END $$;

-- ───────────── RPCs da tela ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_split_rule_json(_r public.sub_split_rules) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', _r.id, 'public_id', _r.public_id, 'name', _r.name, 'status', _r.status, 'revision', _r.current_revision,
    'payer', (SELECT fee_payer FROM sub_split_revisions WHERE rule_id = _r.id AND revision = _r.current_revision),
    'destinations', app_private.sub_split_dests_json(_r.id, _r.current_revision),
    'uses', (SELECT count(*) FROM sub_split_executions e WHERE e.rule_id = _r.id AND e.status = 'executado'),
    'created_at', _r.created_at, 'updated_at', _r.updated_at);
$$;

CREATE OR REPLACE FUNCTION app_private.sub_list_split_rules(_env text DEFAULT 'producao') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('ver');
BEGIN
  RETURN coalesce((SELECT jsonb_agg(app_private.sub_split_rule_json(r) ORDER BY r.status, r.updated_at DESC)
                     FROM sub_split_rules r WHERE r.company_id = _c AND r.environment = _env), '[]'::jsonb);
END $$;

-- Cria a regra (_rule nulo) ou a revisão seguinte. _destinations: [{target, subaccount_id, mode, value}] (value = % ou reais).
CREATE OR REPLACE FUNCTION app_private.sub_save_split_rule(_rule uuid, _name text, _payer text, _destinations jsonb, _env text DEFAULT 'producao') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c uuid := app_private.sub_require('split'); _n text := regexp_replace(btrim(coalesce(_name, '')), '\s+', ' ', 'g');
  _r sub_split_rules; _rev int; _d jsonb; _i int := 0; _dests jsonb := '[]'::jsonb; _calc jsonb; _sub uuid;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF char_length(_n) < 3 OR char_length(_n) > 60 THEN RAISE EXCEPTION 'dê um nome à regra (3 a 60 caracteres)'; END IF;
  IF _payer NOT IN ('dono','rateado','principal') THEN RAISE EXCEPTION 'escolha quem paga a tarifa'; END IF;
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido'; END IF;
  IF jsonb_typeof(_destinations) <> 'array' THEN RAISE EXCEPTION 'destinos inválidos'; END IF;
  FOR _d IN SELECT value FROM jsonb_array_elements(_destinations) LOOP
    _i := _i + 1;
    IF _d->>'target' NOT IN ('dona','principal','subconta') OR _d->>'mode' NOT IN ('pct','fixed') OR jsonb_typeof(_d->'value') <> 'number' THEN
      RAISE EXCEPTION 'destino % inválido', _i;
    END IF;
    _sub := NULL;
    IF _d->>'target' = 'subconta' THEN
      _sub := (_d->>'subaccount_id')::uuid;
      IF NOT EXISTS (SELECT 1 FROM sub_subaccounts WHERE id = _sub AND company_id = _c AND environment = _env AND status <> 'encerrada') THEN
        RAISE EXCEPTION 'a subconta do destino % não existe ou está encerrada', _i;
      END IF;
    END IF;
    IF _d->>'mode' = 'pct' AND (_d->>'value')::numeric <> round((_d->>'value')::numeric, 2) THEN RAISE EXCEPTION 'percentual com no máximo 2 casas'; END IF;
    _dests := _dests || jsonb_build_object('target', _d->>'target', 'subaccount_id', _sub, 'label', 'Destino ' || _i, 'mode', _d->>'mode',
      'pct', CASE WHEN _d->>'mode' = 'pct' THEN (_d->>'value')::numeric END,
      'cents', CASE WHEN _d->>'mode' = 'fixed' THEN round((_d->>'value')::numeric * 100)::bigint END);
  END LOOP;
  -- Mesma conferência da tela, com uma cobrança grande de referência (R$ 1.000.000,00) e sem tarifa.
  _calc := app_private.sub_split_compute(100000000, 0, _payer, _dests);
  IF NOT (_calc->>'ok')::boolean THEN RAISE EXCEPTION '%', _calc->>'error'; END IF;

  IF _rule IS NULL THEN
    INSERT INTO sub_split_rules (company_id, environment, name, created_by) VALUES (_c, _env, _n, auth.uid()) RETURNING * INTO _r;
    _rev := 1;
  ELSE
    SELECT * INTO _r FROM sub_split_rules WHERE id = _rule AND company_id = _c FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'regra não encontrada'; END IF;
    _rev := _r.current_revision + 1;
    UPDATE sub_split_rules SET name = _n, current_revision = _rev WHERE id = _r.id RETURNING * INTO _r;
  END IF;
  INSERT INTO sub_split_revisions (rule_id, revision, fee_payer, created_by) VALUES (_r.id, _rev, _payer, auth.uid());
  INSERT INTO sub_split_destinations (rule_id, revision, position, target_type, subaccount_id, mode, pct, fixed_cents)
  SELECT _r.id, _rev, ord, e->>'target', nullif(e->>'subaccount_id', '')::uuid, e->>'mode', (e->>'pct')::numeric, (e->>'cents')::bigint
    FROM jsonb_array_elements(_dests) WITH ORDINALITY AS x(e, ord);
  PERFORM app_private.sub_audit(_c, CASE WHEN _rev = 1 THEN 'split.regra_criada' ELSE 'split.revisao' END, 'split', _r.id::text,
    jsonb_build_object('revisao', _rev, 'tarifa', _payer, 'destinos', jsonb_array_length(_dests)));
  RETURN app_private.sub_split_rule_json(_r);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_set_split_rule_status(_rule uuid, _active boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('split');
BEGIN
  PERFORM app_private.assert_recent_auth();
  UPDATE sub_split_rules SET status = CASE WHEN _active THEN 'ativa' ELSE 'pausada' END WHERE id = _rule AND company_id = _c;
  IF NOT FOUND THEN RAISE EXCEPTION 'regra não encontrada'; END IF;
  PERFORM app_private.sub_audit(_c, CASE WHEN _active THEN 'split.regra_reativada' ELSE 'split.regra_pausada' END, 'split', _rule::text, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_list_split_executions(_rule uuid DEFAULT NULL, _search text DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 12, _env text DEFAULT 'producao')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c uuid := app_private.sub_require('ver'); _q text := nullif(btrim(coalesce(_search, '')), '');
  _size int := least(greatest(coalesce(_page_size, 12), 1), 100); _off int := (greatest(coalesce(_page, 1), 1) - 1) * least(greatest(coalesce(_page_size, 12), 1), 100);
  _total int; _items jsonb; _sum jsonb; _day timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
BEGIN
  WITH base AS (
    SELECT e.*, r.name AS rule_name, ch.public_id AS charge_ref FROM sub_split_executions e
      JOIN sub_split_rules r ON r.id = e.rule_id LEFT JOIN sub_pix_charges ch ON ch.id = e.charge_id
     WHERE e.company_id = _c AND e.environment = _env AND (_rule IS NULL OR e.rule_id = _rule)
       AND (_q IS NULL OR e.public_id ILIKE '%' || _q || '%' OR ch.public_id ILIKE '%' || _q || '%' OR ch.txid ILIKE '%' || _q || '%')
  )
  SELECT (SELECT count(*) FROM base),
         coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'public_id', b.public_id, 'at', b.executed_at, 'charge_ref', coalesce(b.charge_ref, '—'),
           'rule_id', b.rule_id, 'rule_name', b.rule_name, 'revision', b.revision, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents,
           'parts', b.parts, 'status', b.status, 'error', b.error) ORDER BY b.executed_at DESC)
           FROM (SELECT * FROM base ORDER BY executed_at DESC LIMIT _size OFFSET _off) b), '[]'::jsonb)
    INTO _total, _items;
  SELECT jsonb_build_object(
    'today_cents', coalesce(sum(amount_cents) FILTER (WHERE status = 'executado' AND executed_at >= _day), 0),
    'today_count', count(*) FILTER (WHERE status = 'executado' AND executed_at >= _day),
    'today_principal_cents', coalesce((SELECT sum((p->>'net')::bigint) FROM sub_split_executions e2, jsonb_array_elements(e2.parts) p
        WHERE e2.company_id = _c AND e2.environment = _env AND e2.status = 'executado' AND e2.executed_at >= _day AND p->>'account' IS NULL), 0),
    'failed', count(*) FILTER (WHERE status = 'falhou'),
    'total', count(*) FILTER (WHERE status = 'executado'))
    INTO _sum FROM sub_split_executions WHERE company_id = _c AND environment = _env;
  RETURN jsonb_build_object('items', _items, 'total', _total, 'summary', _sum);
END $$;

CREATE OR REPLACE FUNCTION public.sub_my_fees() RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_my_fees(); $$;
CREATE OR REPLACE FUNCTION public.sub_list_split_rules(_env text DEFAULT 'producao') RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_split_rules(_env); $$;
CREATE OR REPLACE FUNCTION public.sub_save_split_rule(_rule uuid, _name text, _payer text, _destinations jsonb, _env text DEFAULT 'producao') RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_save_split_rule(_rule, _name, _payer, _destinations, _env); $$;
CREATE OR REPLACE FUNCTION public.sub_set_split_rule_status(_rule uuid, _active boolean) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_set_split_rule_status(_rule, _active); $$;
CREATE OR REPLACE FUNCTION public.sub_list_split_executions(_rule uuid DEFAULT NULL, _search text DEFAULT NULL, _page int DEFAULT 1, _page_size int DEFAULT 12, _env text DEFAULT 'producao') RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_split_executions(_rule, _search, _page, _page_size, _env); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_my_fees()', 'public.sub_my_fees()',
    'app_private.sub_list_split_rules(text)', 'public.sub_list_split_rules(text)',
    'app_private.sub_save_split_rule(uuid,text,text,jsonb,text)', 'public.sub_save_split_rule(uuid,text,text,jsonb,text)',
    'app_private.sub_set_split_rule_status(uuid,boolean)', 'public.sub_set_split_rule_status(uuid,boolean)',
    'app_private.sub_list_split_executions(uuid,text,integer,integer,text)', 'public.sub_list_split_executions(uuid,text,integer,integer,text)',
    'app_private.sub_split_compute(bigint,bigint,text,jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app_private.sub_split_on_received(uuid)', 'app_private.sub_split_dests_json(uuid,integer)', 'app_private.sub_split_rule_json(public.sub_split_rules)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;
