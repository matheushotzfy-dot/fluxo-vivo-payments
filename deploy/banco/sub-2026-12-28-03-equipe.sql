-- CoinPag Sub, banco 1, item 6: equipe e permissões do cliente.
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * A empresa tem várias pessoas (`sub_company_members`, criado no item 1). Aqui entram os convites
--    (`sub_company_invites`), a troca de papel/alçada, desativar/reativar e a regra de aprovação da empresa.
--  * Convite = e-mail + papel + alçada. Fica PENDENTE até a pessoa ter conta com aquele e-mail CONFIRMADO:
--    o gatilho `sub_on_auth_user_confirmed` (em auth.users) aceita sozinho quando o e-mail é confirmado (conta nova)
--    e `sub_accept_my_invites()` aceita para quem já tinha conta (a tela chama ao entrar). Validade de 72 h,
--    "reenviar" renova. O e-mail em si ainda não é enviado pelo servidor (não há envio de e-mail próprio nesta cópia):
--    a tela mostra o link para a pessoa abrir.
--  * Cadastro de convidado: `secure-signup` aceita CPF só quando existe convite pendente para o e-mail
--    (`public.sub_signup_invite_allowed`, só service role).
--  * Toda mudança de equipe pede senha recente (`assert_recent_auth`) e vai para `sub_audit_log`.
--  * RLS: as políticas novas usam `app_private.sub_company_of(auth.uid())` (membro vê os dados da EMPRESA).

BEGIN;

CREATE TABLE public.sub_company_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  email text NOT NULL CHECK (email = lower(email) AND email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' AND char_length(email) <= 254),
  role text NOT NULL CHECK (role IN ('admin','financeiro','operador','dev','leitura')),
  approval_limit_cents bigint CHECK (approval_limit_cents IS NULL OR approval_limit_cents >= 0),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aceito','cancelado')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '72 hours'),
  invited_by uuid NOT NULL,
  accepted_user_id uuid,
  accepted_at timestamptz,
  cancelled_by uuid,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sub_company_invites_open_uq ON public.sub_company_invites (company_id, email) WHERE status = 'pendente';
CREATE INDEX sub_company_invites_email ON public.sub_company_invites (email) WHERE status = 'pendente';
CREATE TRIGGER sub_company_invites_touch BEFORE UPDATE ON public.sub_company_invites FOR EACH ROW EXECUTE FUNCTION app_private.sub_touch();
ALTER TABLE public.sub_company_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_company_invites FROM anon, authenticated, public;
GRANT ALL ON public.sub_company_invites TO service_role;
GRANT SELECT ON public.sub_company_invites TO authenticated;
CREATE POLICY "sub: admin da empresa vê os convites" ON public.sub_company_invites FOR SELECT TO authenticated
  USING (company_id = app_private.sub_company_of(auth.uid()) AND app_private.sub_can(company_id, 'equipe'));

-- Papéis que aprovam envios (os outros não têm alçada).
CREATE OR REPLACE FUNCTION app_private.sub_role_approves(_role text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$ SELECT _role IN ('admin','financeiro','operador'); $$;

-- ───────────── aceitar convites ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_accept_invites_for(_uid uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE _email text; _confirmed timestamptz; _inv sub_company_invites;
BEGIN
  SELECT lower(u.email), u.email_confirmed_at INTO _email, _confirmed FROM auth.users u WHERE u.id = _uid;
  IF _email IS NULL OR _confirmed IS NULL THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM sub_company_members WHERE user_id = _uid AND status = 'ativo') THEN RETURN NULL; END IF;
  SELECT * INTO _inv FROM sub_company_invites
   WHERE email = _email AND status = 'pendente' AND expires_at > now()
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO sub_company_members (company_id, user_id, role, approval_limit_cents, invited_by, invite_id, status)
  VALUES (_inv.company_id, _uid, _inv.role, CASE WHEN app_private.sub_role_approves(_inv.role) THEN _inv.approval_limit_cents END, _inv.invited_by, _inv.id, 'ativo')
  ON CONFLICT (company_id, user_id) DO UPDATE SET status = 'ativo', role = EXCLUDED.role, approval_limit_cents = EXCLUDED.approval_limit_cents,
    invite_id = EXCLUDED.invite_id, joined_at = now(), deactivated_at = NULL, deactivated_by = NULL, deactivated_reason = NULL;
  UPDATE sub_company_invites SET status = 'aceito', accepted_user_id = _uid, accepted_at = now() WHERE id = _inv.id;
  INSERT INTO sub_audit_log (company_id, actor_user_id, action, object_type, object_id, details)
  VALUES (_inv.company_id, _uid, 'equipe.convite_aceito', 'convite', _inv.id::text, jsonb_build_object('papel', _inv.role));
  RETURN _inv.company_id;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_on_auth_user_confirmed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Nunca derruba o cadastro nem a confirmação do e-mail.
  BEGIN
    PERFORM app_private.sub_accept_invites_for(NEW.id);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'sub_on_auth_user_confirmed: convite não aceito (%)', SQLERRM;
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sub_on_auth_user_confirmed_ins ON auth.users;
DROP TRIGGER IF EXISTS sub_on_auth_user_confirmed_upd ON auth.users;
CREATE TRIGGER sub_on_auth_user_confirmed_ins AFTER INSERT ON auth.users FOR EACH ROW
  WHEN (NEW.email_confirmed_at IS NOT NULL) EXECUTE FUNCTION app_private.sub_on_auth_user_confirmed();
CREATE TRIGGER sub_on_auth_user_confirmed_upd AFTER UPDATE OF email_confirmed_at ON auth.users FOR EACH ROW
  WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL) EXECUTE FUNCTION app_private.sub_on_auth_user_confirmed();

CREATE OR REPLACE FUNCTION app_private.sub_accept_my_invites() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501'; END IF;
  RETURN app_private.sub_accept_invites_for(auth.uid());
END $$;

-- Para o secure-signup (service role): CPF só entra se houver convite pendente para o e-mail.
CREATE OR REPLACE FUNCTION app_private.sub_signup_invite_allowed(_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM sub_company_invites WHERE email = lower(btrim(_email)) AND status = 'pendente' AND expires_at > now());
$$;

-- ───────────── leitura da equipe ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_list_team() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE _c uuid := app_private.sub_require(NULL); _me sub_company_members; _co sub_companies;
BEGIN
  SELECT * INTO _me FROM sub_company_members WHERE company_id = _c AND user_id = auth.uid() AND status = 'ativo';
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  RETURN jsonb_build_object(
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'user_id', m.user_id, 'name', coalesce(nullif(p.full_name, ''), split_part(u.email, '@', 1)), 'email', u.email,
        'role', m.role, 'is_owner', m.is_owner, 'approval_limit_cents', m.approval_limit_cents, 'status', m.status,
        'two_factor', EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = m.user_id AND f.status = 'verified'),
        'last_access', u.last_sign_in_at, 'joined_at', m.joined_at, 'deactivated_reason', m.deactivated_reason)
        ORDER BY m.is_owner DESC, m.status, m.joined_at)
      FROM sub_company_members m JOIN auth.users u ON u.id = m.user_id LEFT JOIN profiles p ON p.user_id = m.user_id
      WHERE m.company_id = _c), '[]'::jsonb),
    'invites', CASE WHEN 'equipe' = ANY (app_private.sub_role_permissions(_me.role)) THEN coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', i.id, 'email', i.email, 'role', i.role, 'approval_limit_cents', i.approval_limit_cents, 'created_at', i.created_at, 'expires_at', i.expires_at)
        ORDER BY i.created_at DESC) FROM sub_company_invites i WHERE i.company_id = _c AND i.status = 'pendente'), '[]'::jsonb) ELSE '[]'::jsonb END,
    'rule', jsonb_build_object('one_cents', _co.approval_one_cents, 'two_cents', _co.approval_two_cents),
    'me', jsonb_build_object('member_id', _me.id, 'role', _me.role, 'is_owner', _me.is_owner, 'approval_limit_cents', _me.approval_limit_cents,
                             'permissions', to_jsonb(app_private.sub_role_permissions(_me.role))));
END $$;

-- ───────────── convites ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_invite_member(_email text, _role text, _approval_limit_cents bigint) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE _c uuid := app_private.sub_require('equipe'); _me sub_company_members; _e text := lower(btrim(coalesce(_email, ''))); _uid uuid; _id uuid;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF NOT (_e ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$') OR char_length(_e) > 254 THEN RAISE EXCEPTION 'e-mail inválido'; END IF;
  IF _role NOT IN ('admin','financeiro','operador','dev','leitura') THEN RAISE EXCEPTION 'papel inválido'; END IF;
  SELECT * INTO _me FROM sub_company_members WHERE company_id = _c AND user_id = auth.uid() AND status = 'ativo';
  IF app_private.sub_role_approves(_role) THEN
    IF _approval_limit_cents IS NULL OR _approval_limit_cents < 0 THEN RAISE EXCEPTION 'informe a alçada (pode ser R$ 0,00 para não aprovar nada)'; END IF;
    IF NOT _me.is_owner AND _me.approval_limit_cents IS NOT NULL AND _approval_limit_cents > _me.approval_limit_cents THEN
      RAISE EXCEPTION 'a alçada não pode passar a sua';
    END IF;
  ELSE
    _approval_limit_cents := NULL;
  END IF;
  SELECT id INTO _uid FROM auth.users WHERE lower(email) = _e;
  IF _uid IS NOT NULL AND EXISTS (SELECT 1 FROM sub_company_members WHERE company_id = _c AND user_id = _uid AND status = 'ativo') THEN
    RAISE EXCEPTION 'esta pessoa já faz parte da equipe';
  END IF;
  IF _uid IS NOT NULL AND EXISTS (SELECT 1 FROM sub_company_members WHERE company_id = _c AND user_id = _uid AND status = 'desativado') THEN
    RAISE EXCEPTION 'esta pessoa foi desativada; reative pelo menu dela';
  END IF;
  IF EXISTS (SELECT 1 FROM sub_company_invites WHERE company_id = _c AND email = _e AND status = 'pendente') THEN
    RAISE EXCEPTION 'já existe um convite aberto para este e-mail';
  END IF;
  IF (SELECT count(*) FROM sub_company_invites WHERE company_id = _c AND created_at > now() - interval '24 hours') >= 30 THEN
    RAISE EXCEPTION 'muitos convites em 24 horas; tente mais tarde';
  END IF;
  INSERT INTO sub_company_invites (company_id, email, role, approval_limit_cents, invited_by)
  VALUES (_c, _e, _role, _approval_limit_cents, auth.uid()) RETURNING id INTO _id;
  PERFORM app_private.sub_audit(_c, 'equipe.convite_criado', 'convite', _id::text, jsonb_build_object('email', _e, 'papel', _role, 'alcada', _approval_limit_cents));
  -- Quem já tem conta confirmada (e não é de outra empresa) entra na próxima vez que abrir o painel (sub_accept_my_invites).
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_cancel_invite(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('equipe');
BEGIN
  UPDATE sub_company_invites SET status = 'cancelado', cancelled_by = auth.uid(), cancelled_at = now()
   WHERE id = _id AND company_id = _c AND status = 'pendente';
  IF NOT FOUND THEN RAISE EXCEPTION 'convite não encontrado'; END IF;
  PERFORM app_private.sub_audit(_c, 'equipe.convite_cancelado', 'convite', _id::text, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_renew_invite(_id uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('equipe'); _until timestamptz;
BEGIN
  UPDATE sub_company_invites SET expires_at = now() + interval '72 hours'
   WHERE id = _id AND company_id = _c AND status = 'pendente' RETURNING expires_at INTO _until;
  IF NOT FOUND THEN RAISE EXCEPTION 'convite não encontrado'; END IF;
  PERFORM app_private.sub_audit(_c, 'equipe.convite_renovado', 'convite', _id::text, '{}'::jsonb);
  RETURN _until;
END $$;

-- ───────────── membros ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_update_member(_member uuid, _role text, _approval_limit_cents bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('equipe'); _me sub_company_members; _m sub_company_members;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF _role NOT IN ('admin','financeiro','operador','dev','leitura') THEN RAISE EXCEPTION 'papel inválido'; END IF;
  SELECT * INTO _me FROM sub_company_members WHERE company_id = _c AND user_id = auth.uid() AND status = 'ativo';
  SELECT * INTO _m FROM sub_company_members WHERE id = _member AND company_id = _c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'pessoa não encontrada na equipe'; END IF;
  IF _m.is_owner AND _role <> 'admin' THEN RAISE EXCEPTION 'o dono da conta é sempre Administrador'; END IF;
  IF _m.is_owner AND NOT _me.is_owner THEN RAISE EXCEPTION 'só o dono muda a própria alçada'; END IF;
  IF app_private.sub_role_approves(_role) THEN
    IF _approval_limit_cents IS NULL OR _approval_limit_cents < 0 THEN RAISE EXCEPTION 'informe a alçada (pode ser R$ 0,00)'; END IF;
    IF NOT _me.is_owner AND _me.approval_limit_cents IS NOT NULL AND _approval_limit_cents > _me.approval_limit_cents THEN RAISE EXCEPTION 'a alçada não pode passar a sua'; END IF;
  ELSE
    _approval_limit_cents := NULL;
  END IF;
  UPDATE sub_company_members SET role = _role, approval_limit_cents = _approval_limit_cents WHERE id = _member;
  PERFORM app_private.sub_audit(_c, 'equipe.papel_alterado', 'membro', _member::text,
    jsonb_build_object('de', _m.role, 'para', _role, 'alcada_antes', _m.approval_limit_cents, 'alcada', _approval_limit_cents));
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_set_member_active(_member uuid, _active boolean, _reason text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('equipe'); _m sub_company_members; _r text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  PERFORM app_private.assert_recent_auth();
  SELECT * INTO _m FROM sub_company_members WHERE id = _member AND company_id = _c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'pessoa não encontrada na equipe'; END IF;
  IF _active THEN
    IF _m.status = 'ativo' THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM sub_company_members WHERE user_id = _m.user_id AND status = 'ativo') THEN RAISE EXCEPTION 'esta pessoa já está ativa em outra empresa'; END IF;
    UPDATE sub_company_members SET status = 'ativo', deactivated_at = NULL, deactivated_by = NULL, deactivated_reason = NULL WHERE id = _member;
    PERFORM app_private.sub_audit(_c, 'equipe.reativado', 'membro', _member::text, '{}'::jsonb);
  ELSE
    IF _m.status <> 'ativo' THEN RETURN; END IF;
    IF _m.user_id = auth.uid() THEN RAISE EXCEPTION 'você não pode desativar a si mesmo'; END IF;
    IF _m.is_owner AND (SELECT count(*) FROM sub_company_members WHERE company_id = _c AND is_owner AND status = 'ativo') <= 1 THEN
      RAISE EXCEPTION 'é o único dono da conta: não dá para desativar';
    END IF;
    IF _r IS NOT NULL AND char_length(_r) > 300 THEN RAISE EXCEPTION 'motivo com no máximo 300 caracteres'; END IF;
    UPDATE sub_company_members SET status = 'desativado', deactivated_at = now(), deactivated_by = auth.uid(), deactivated_reason = _r WHERE id = _member;
    PERFORM app_private.sub_audit(_c, 'equipe.desativado', 'membro', _member::text, jsonb_build_object('motivo', _r));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_set_approval_rule(_one_cents bigint, _two_cents bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('equipe');
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF (_one_cents IS NOT NULL AND _one_cents < 0) OR (_two_cents IS NOT NULL AND _two_cents < 0) THEN RAISE EXCEPTION 'valores não podem ser negativos'; END IF;
  IF _one_cents IS NOT NULL AND _two_cents IS NOT NULL AND _two_cents < _one_cents THEN RAISE EXCEPTION 'a segunda aprovação começa num valor maior que a primeira'; END IF;
  UPDATE sub_companies SET approval_one_cents = _one_cents, approval_two_cents = _two_cents WHERE id = _c;
  PERFORM app_private.sub_audit(_c, 'equipe.regra_aprovacao', 'empresa', _c::text, jsonb_build_object('uma_acima_de', _one_cents, 'duas_acima_de', _two_cents));
END $$;

-- wrappers
CREATE OR REPLACE FUNCTION public.sub_list_team() RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_list_team(); $$;
CREATE OR REPLACE FUNCTION public.sub_invite_member(_email text, _role text, _approval_limit_cents bigint) RETURNS uuid LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_invite_member(_email, _role, _approval_limit_cents); $$;
CREATE OR REPLACE FUNCTION public.sub_cancel_invite(_id uuid) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_cancel_invite(_id); $$;
CREATE OR REPLACE FUNCTION public.sub_renew_invite(_id uuid) RETURNS timestamptz LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_renew_invite(_id); $$;
CREATE OR REPLACE FUNCTION public.sub_update_member(_member uuid, _role text, _approval_limit_cents bigint) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_update_member(_member, _role, _approval_limit_cents); $$;
CREATE OR REPLACE FUNCTION public.sub_set_member_active(_member uuid, _active boolean, _reason text DEFAULT NULL) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_set_member_active(_member, _active, _reason); $$;
CREATE OR REPLACE FUNCTION public.sub_set_approval_rule(_one_cents bigint, _two_cents bigint) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_set_approval_rule(_one_cents, _two_cents); $$;
CREATE OR REPLACE FUNCTION public.sub_accept_my_invites() RETURNS uuid LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_accept_my_invites(); $$;
CREATE OR REPLACE FUNCTION public.sub_signup_invite_allowed(_email text) RETURNS boolean LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_signup_invite_allowed(_email); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_list_team()', 'public.sub_list_team()',
    'app_private.sub_invite_member(text,text,bigint)', 'public.sub_invite_member(text,text,bigint)',
    'app_private.sub_cancel_invite(uuid)', 'public.sub_cancel_invite(uuid)',
    'app_private.sub_renew_invite(uuid)', 'public.sub_renew_invite(uuid)',
    'app_private.sub_update_member(uuid,text,bigint)', 'public.sub_update_member(uuid,text,bigint)',
    'app_private.sub_set_member_active(uuid,boolean,text)', 'public.sub_set_member_active(uuid,boolean,text)',
    'app_private.sub_set_approval_rule(bigint,bigint)', 'public.sub_set_approval_rule(bigint,bigint)',
    'app_private.sub_accept_my_invites()', 'public.sub_accept_my_invites()', 'app_private.sub_role_approves(text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app_private.sub_accept_invites_for(uuid)', 'app_private.sub_on_auth_user_confirmed()',
    'app_private.sub_signup_invite_allowed(text)', 'public.sub_signup_invite_allowed(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;
