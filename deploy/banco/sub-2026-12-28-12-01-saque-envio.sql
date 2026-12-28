-- CoinPag Sub, rodada final, item 1: o "Sacar" do painel passa a ser um ENVIO PIX DA SUB.
--
-- Antes: a tela Sacar pedia saque pela função antiga `sensitive-financial-action` (tabela `withdrawals` e razão
-- antigo `financial_ledger`), que não conversa com o razão da Sub (`sub_ledger` / `sub_balances`).
-- Agora: o saque é uma linha de `sub_pix_transfers` com `purpose = 'saque'`, criada pela função `sub-pix`
-- (ação `withdraw_create`) com os MESMOS limites (`sub_transfer_check`), alçada (`sub_required_approvals`),
-- senha recente (conferida na função) e idempotência (`idempotency_key`) de qualquer envio. O dinheiro sai do balde
-- `disponivel` da conta principal (valor + tarifa reservados na criação, como todo envio).
--
-- Destino: só uma chave Pix cadastrada pelo DONO da empresa em Dados bancários (`pix_keys`), lida e decifrada no
-- banco (`sub_withdraw_destination`, só service_role). Chave CPF é recusada (o saque é para a conta da EMPRESA);
-- chave CNPJ tem de ser o CNPJ da empresa; nas outras (e-mail, telefone, aleatória) o envio leva o CNPJ da empresa
-- como documento exigido do favorecido (a Efí recusa se a chave não for daquele CNPJ; confirmar na homologação).
--
-- Nenhum dado é apagado. Aplicado pela ferramenta query_database (papel postgres), numa transação.

-- 1. Finalidade do envio (imutável).
ALTER TABLE public.sub_pix_transfers ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'envio';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sub_pix_transfers_purpose_check') THEN
    ALTER TABLE public.sub_pix_transfers ADD CONSTRAINT sub_pix_transfers_purpose_check CHECK (purpose IN ('envio','saque'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS sub_pix_transfers_saques_idx ON public.sub_pix_transfers (company_id, environment, created_at DESC) WHERE purpose = 'saque';

-- 2. Guarda: a finalidade também não muda depois de criada.
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfers_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF NEW.amount_cents <> OLD.amount_cents OR NEW.fee_cents <> OLD.fee_cents OR NEW.dest_enc <> OLD.dest_enc OR NEW.company_id <> OLD.company_id
     OR NEW.environment <> OLD.environment OR NEW.provider_id <> OLD.provider_id OR NEW.subaccount_id IS DISTINCT FROM OLD.subaccount_id
     OR NEW.purpose <> OLD.purpose THEN
    RAISE EXCEPTION 'envio não pode mudar valor, destino, dono, ambiente ou finalidade' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('concluido','falhou','cancelado','recusado','expirado') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'situação final do envio não muda' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;

-- 3. Criação do envio: mesma função de antes, agora grava `purpose` ('saque' só quando o chamador de serviço pede;
--    saque nunca nasce em lote nem em subconta). A auditoria registra a finalidade.
CREATE OR REPLACE FUNCTION app_private.sub_pix_transfer_open(_company uuid, _env text, _origin text, _user uuid, _credential uuid, _in jsonb, _idem text, _ip text, _ready boolean DEFAULT false, _batch uuid DEFAULT NULL::uuid, _line integer DEFAULT NULL::integer)
 RETURNS sub_pix_transfers
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _t public.sub_pix_transfers; _id uuid := gen_random_uuid(); _g uuid := gen_random_uuid(); _amount bigint := (_in->>'amount_cents')::bigint;
  _sub uuid := nullif(_in->>'subaccount_id','')::uuid; _fee bigint; _req smallint; _doc text := nullif(regexp_replace(coalesce(_in->>'required_doc',''), '\D', '', 'g'), '');
  _pa uuid; _kt text := nullif(_in->>'dest_key_type',''); _val text := _in->>'dest_value';
  _purpose text := CASE WHEN _in->>'purpose' = 'saque' THEN 'saque' ELSE 'envio' END;
BEGIN
  IF _idem IS NOT NULL THEN
    SELECT * INTO _t FROM public.sub_pix_transfers WHERE company_id = _company AND environment = _env AND idempotency_key = _idem;
    IF FOUND THEN RETURN _t; END IF;
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'valor inválido' USING ERRCODE = '22023'; END IF;
  IF _val IS NULL OR _val = '' OR _in->>'dest_type' NOT IN ('chave','qrcode') THEN RAISE EXCEPTION 'destino inválido' USING ERRCODE = '22023'; END IF;
  IF _purpose = 'saque' AND (_batch IS NOT NULL OR _sub IS NOT NULL OR _in->>'dest_type' <> 'chave' OR length(coalesce(_doc, '')) <> 14) THEN
    RAISE EXCEPTION 'saque_invalido' USING ERRCODE = '22023';
  END IF;
  IF _in->>'external_id' IS NOT NULL AND EXISTS (SELECT 1 FROM public.sub_pix_transfers WHERE company_id = _company AND environment = _env AND external_id = _in->>'external_id') THEN
    RAISE EXCEPTION 'id_externo_repetido' USING ERRCODE = '23505';
  END IF;
  PERFORM app_private.sub_transfer_check(_company, _sub, _env, _amount);
  _fee := least(greatest(coalesce(app_private.sub_fee_cents(_company, 'pix_out', _amount), 0), 0), 100000000);
  _req := CASE WHEN _ready THEN 0 ELSE app_private.sub_required_approvals(_company, _amount) END;
  SELECT id INTO _pa FROM public.sub_partner_accounts WHERE provider = 'efi' AND environment = _env AND status = 'ativa'
     AND (company_id = _company OR company_id IS NULL) ORDER BY (company_id IS NULL) LIMIT 1;
  INSERT INTO public.sub_pix_transfers (id, provider_id, company_id, subaccount_id, environment, partner_account_id, batch_id, batch_line, external_id,
    idempotency_key, amount_cents, fee_cents, description, dest_type, dest_key_type, dest_key_masked, dest_enc, required_doc_masked, required_doc_enc,
    status, required_approvals, approval_expires_at, origin, created_by_user, created_by_credential, ip_origin, ledger_group_id, purpose)
  VALUES (_id, replace(_id::text, '-', ''), _company, _sub, _env, _pa, _batch, _line, _in->>'external_id', _idem, _amount, _fee, left(_in->>'description', 140),
    _in->>'dest_type', _kt, CASE WHEN _in->>'dest_type' = 'chave' THEN app_private.sub_mask_pix_key(_kt, _val) ELSE 'QR Code' END,
    app_private.sub_encrypt(_val),
    CASE WHEN length(_doc) = 11 THEN '***.' || substr(_doc,4,3) || '.' || substr(_doc,7,3) || '-**' WHEN length(_doc) = 14 THEN '**.' || substr(_doc,3,3) || '.' || substr(_doc,6,3) || '/' || substr(_doc,9,4) || '-**' END,
    app_private.sub_encrypt(_doc),
    CASE WHEN _req > 0 THEN 'aguardando_aprovacao' ELSE 'pronto' END, _req, CASE WHEN _req > 0 THEN now() + interval '24 hours' END,
    CASE WHEN _batch IS NOT NULL THEN 'lote' ELSE _origin END, _user, _credential, left(_ip, 60), _g, _purpose)
  RETURNING * INTO _t;
  PERFORM app_private.sub_ledger_move(_company, _sub, _env, 'disponivel', 'reservado_envio', _amount + _fee, 'envio_reservado', 'envio', _id, _g,
    'transfer_reserve:' || _id, CASE WHEN _purpose = 'saque' THEN 'Saque reservado' ELSE 'Envio Pix reservado' END);
  PERFORM app_private.sub_audit(_company, CASE WHEN _purpose = 'saque' THEN 'pix_saque_criar' ELSE 'pix_envio_criar' END, 'pix_envio', _id::text,
    jsonb_build_object('valor', _amount, 'tarifa', _fee, 'destino', _t.dest_key_masked, 'aprovacoes', _req, 'origem', _origin, 'credencial', _credential, 'lote', _batch, 'finalidade', _purpose));
  IF _req > 0 THEN
    PERFORM app_private.sub_emit_event(_company, _env, 'envio.aguardando_aprovacao', 'envio', _id, app_private.sub_pix_transfer_json(_t), 'envio.aguardando:' || _id);
  END IF;
  RETURN _t;
END $function$;

-- 4. Destino do saque (só service_role): a chave do dono, decifrada, conferida contra o CNPJ da empresa.
CREATE OR REPLACE FUNCTION app_private.sub_withdraw_destination(_company uuid, _pix_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'extensions'
AS $function$
DECLARE _owner uuid; _cnpj text; _kt text; _raw text; _val text; _d text;
BEGIN
  SELECT owner_user_id, CASE WHEN cnpj_enc IS NOT NULL THEN extensions.pgp_sym_decrypt(cnpj_enc, encode(app_private.get_key('field_v1'), 'hex')) END
    INTO _owner, _cnpj FROM public.sub_companies WHERE id = _company;
  IF _owner IS NULL THEN RAISE EXCEPTION 'nao_encontrado' USING ERRCODE = 'P0002'; END IF;
  _cnpj := regexp_replace(coalesce(_cnpj, ''), '\D', '', 'g');
  IF length(_cnpj) <> 14 THEN RAISE EXCEPTION 'saque_sem_cnpj' USING ERRCODE = '22023'; END IF;
  SELECT lower(coalesce(p.key_type, '')),
         coalesce(CASE WHEN p.key_value_enc IS NOT NULL THEN extensions.pgp_sym_decrypt(p.key_value_enc, encode(app_private.get_key('field_v1'), 'hex')) END, p.key_value)
    INTO _kt, _raw FROM public.pix_keys p WHERE p.id = _pix_key AND p.user_id = _owner;
  IF NOT FOUND OR _raw IS NULL OR btrim(_raw) = '' THEN RAISE EXCEPTION 'saque_chave_invalida' USING ERRCODE = '22023'; END IF;
  IF _kt = 'cpf' THEN RAISE EXCEPTION 'saque_chave_cpf' USING ERRCODE = '22023'; END IF;
  IF _kt = 'cnpj' THEN
    _val := regexp_replace(_raw, '\D', '', 'g');
    IF _val <> _cnpj THEN RAISE EXCEPTION 'saque_chave_outro_cnpj' USING ERRCODE = '22023'; END IF;
  ELSIF _kt = 'email' THEN
    _val := lower(btrim(_raw));
  ELSIF _kt IN ('phone', 'telefone') THEN
    _d := regexp_replace(_raw, '\D', '', 'g'); _kt := 'telefone';
    _val := CASE WHEN length(_d) IN (10, 11) THEN '+55' || _d WHEN length(_d) IN (12, 13) AND left(_d, 2) = '55' THEN '+' || _d END;
  ELSIF _kt IN ('random', 'aleatoria', 'evp') THEN
    _val := lower(btrim(_raw)); _kt := 'aleatoria';
  END IF;
  IF _val IS NULL OR _val = '' THEN RAISE EXCEPTION 'saque_chave_invalida' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('chave', _val, 'tipo', _kt, 'cnpj', _cnpj, 'mascarada', app_private.sub_mask_pix_key(_kt, _val));
END $function$;
REVOKE ALL ON FUNCTION app_private.sub_withdraw_destination(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sub_withdraw_destination(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.sub_svc_withdraw_destination(_company uuid, _pix_key uuid)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$ SELECT app_private.sub_withdraw_destination(_company, _pix_key) $function$;
REVOKE ALL ON FUNCTION public.sub_svc_withdraw_destination(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sub_svc_withdraw_destination(uuid, uuid) TO service_role;

-- 5. Leitura da tela Sacar (membro com `ver`): saldo do razão da Sub, tarifa, chaves do dono (só máscara),
--    saques (envios com purpose = 'saque'), o pedido de hoje, limites e alçadas. Não escreve nada.
CREATE OR REPLACE FUNCTION app_private.sub_withdraw_overview(_env text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c uuid := app_private.sub_require('ver'); _co record; _res jsonb;
  _day timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
BEGIN
  IF _env NOT IN ('producao', 'teste') THEN RAISE EXCEPTION 'ambiente inválido' USING ERRCODE = '22023'; END IF;
  SELECT id, owner_user_id, status, approval_one_cents, approval_two_cents, cnpj_masked INTO _co FROM public.sub_companies WHERE id = _c;
  WITH s AS (SELECT * FROM public.sub_pix_transfers WHERE company_id = _c AND environment = _env AND purpose = 'saque' ORDER BY created_at DESC LIMIT 200),
  nxt AS (SELECT min(release_at) AS em FROM public.sub_settlements WHERE company_id = _c AND environment = _env AND subaccount_id IS NULL AND status = 'prevista')
  SELECT jsonb_build_object(
    'empresa', jsonb_build_object('status', _co.status, 'cnpj_mascarado', _co.cnpj_masked),
    'eu_dono', _co.owner_user_id = auth.uid(),
    'pode_sacar', app_private.sub_can(_c, 'envios'),
    'saldo', jsonb_build_object(
      'disponivel_cents', coalesce((SELECT amount_cents FROM public.sub_balances WHERE company_id = _c AND subaccount_id IS NULL AND environment = _env AND bucket = 'disponivel'), 0),
      'a_liberar_cents', coalesce((SELECT sum(amount_cents) FROM public.sub_balances WHERE company_id = _c AND subaccount_id IS NULL AND environment = _env AND bucket IN ('a_liberar', 'reserva')), 0)),
    'proxima_liberacao', (SELECT CASE WHEN nxt.em IS NULL THEN NULL ELSE jsonb_build_object('em', nxt.em,
        'valor_cents', (SELECT coalesce(sum(amount_cents), 0) FROM public.sub_settlements x WHERE x.company_id = _c AND x.environment = _env AND x.subaccount_id IS NULL
                          AND x.status = 'prevista' AND (x.release_at AT TIME ZONE 'America/Sao_Paulo')::date = (nxt.em AT TIME ZONE 'America/Sao_Paulo')::date)) END FROM nxt),
    'tarifa_cents', app_private.sub_fee_cents(_c, 'pix_out', 1),
    'destinos', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'tipo', lower(coalesce(p.key_type, '')), 'mascarada', p.key_value_masked, 'cadastrada_em', p.created_at,
        'aceita', CASE lower(coalesce(p.key_type, '')) WHEN 'cpf' THEN false WHEN 'cnpj' THEN p.key_value_masked IS NOT DISTINCT FROM _co.cnpj_masked ELSE true END)
        ORDER BY p.created_at) FROM public.pix_keys p WHERE p.user_id = _co.owner_user_id), '[]'::jsonb),
    'saques', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'public_id', t.public_id, 'amount_cents', t.amount_cents, 'fee_cents', t.fee_cents, 'status', t.status,
        'dest_key_masked', t.dest_key_masked, 'failure_reason', t.failure_reason, 'e2e_id', t.e2e_id, 'required_approvals', t.required_approvals,
        'approvals_count', t.approvals_count, 'approval_expires_at', t.approval_expires_at, 'mine', t.created_by_user = auth.uid(),
        'created_by_name', (SELECT nullif(btrim(p.full_name), '') FROM public.profiles p WHERE p.user_id = t.created_by_user LIMIT 1),
        'created_at', t.created_at, 'completed_at', t.completed_at) ORDER BY t.created_at DESC) FROM s t), '[]'::jsonb),
    'hoje', jsonb_build_object(
      'pedido_cents', (SELECT coalesce(sum(amount_cents), 0) FROM public.sub_pix_transfers WHERE company_id = _c AND environment = _env AND purpose = 'saque' AND created_at >= _day AND status NOT IN ('falhou','cancelado','recusado','expirado')),
      'quantidade', (SELECT count(*) FROM public.sub_pix_transfers WHERE company_id = _c AND environment = _env AND purpose = 'saque' AND created_at >= _day AND status NOT IN ('falhou','cancelado','recusado','expirado')),
      'envios_pedido_cents', (SELECT coalesce(sum(amount_cents), 0) FROM public.sub_pix_transfers WHERE company_id = _c AND environment = _env AND subaccount_id IS NULL AND created_at >= _day AND status NOT IN ('falhou','cancelado','recusado','expirado'))),
    'limites', app_private.sub_company_limits_json(_c),
    'alcadas', jsonb_build_object('uma', _co.approval_one_cents, 'duas', _co.approval_two_cents)
  ) INTO _res;
  RETURN _res;
END $function$;
REVOKE ALL ON FUNCTION app_private.sub_withdraw_overview(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.sub_withdraw_overview(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sub_withdraw_overview(_env text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$ SELECT app_private.sub_withdraw_overview(_env) $function$;
REVOKE ALL ON FUNCTION public.sub_withdraw_overview(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sub_withdraw_overview(text) TO authenticated, service_role;
