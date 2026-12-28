-- CoinPag Sub, banco 1, item 7: configurações da empresa (notificações, horário noturno, IPs liberados por ambiente).
-- Aplicado em 28/12/2026 no projeto "sub gateway".
--
-- Por quê:
--  * Notificações por e-mail: a empresa escolhe quais avisos quer (`sub_notification_prefs`) e para quais e-mails
--    (`sub_companies.notify_emails`). O ENVIO do e-mail ainda não existe nesta cópia (não há servidor de e-mail
--    próprio); a escolha fica gravada para quando existir. Webhooks de eventos são do banco 2.
--  * Horário noturno: início, fim e limite de envios no período em `sub_companies.night_*`. O limite nunca passa o
--    contratado (`limit_nightly_cents`, definido pela CoinPag Sub). O banco 2 lê ao validar um envio.
--  * IPs liberados por ambiente: `sub_ip_allowlist` (cidr, nome, `producao|teste`, `tudo|dinheiro`), até 20 por
--    empresa, sem rede interna. A edge da API (banco 2) confere com `app_private.sub_ip_allowed(empresa, ambiente,
--    ip, rota_de_dinheiro)`: lista vazia = rota de dinheiro em produção recusada, o resto liberado; com lista,
--    só IP de uma faixa da lista (faixa "dinheiro" vale só para rotas de dinheiro).
--  * Mudança de horário noturno e de IP pede senha recente; tudo vai para `sub_audit_log`.

BEGIN;

ALTER TABLE public.sub_companies
  ADD COLUMN IF NOT EXISTS night_start time NOT NULL DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS night_end time NOT NULL DEFAULT '06:00',
  ADD COLUMN IF NOT EXISTS night_limit_cents bigint CHECK (night_limit_cents IS NULL OR night_limit_cents > 0),
  ADD COLUMN IF NOT EXISTS notify_emails text[] NOT NULL DEFAULT '{}' CHECK (cardinality(notify_emails) <= 10);
GRANT SELECT (night_start, night_end, night_limit_cents, notify_emails) ON public.sub_companies TO authenticated;

-- Catálogo dos avisos (o mesmo da tela).
CREATE OR REPLACE FUNCTION app_private.sub_notify_catalog() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT '[
    {"id":"med","label":"MED aberta ou perto do prazo","desc":"Na abertura e 48 h e 12 h antes do prazo","event":"med.aberta","default":true},
    {"id":"out_ok","label":"Envio aprovado ou recusado","desc":"Cada Pix enviado que muda de situação","event":"envio.atualizado","default":false},
    {"id":"lote","label":"Lote esperando aprovação","desc":"Quando alguém monta um lote","event":null,"default":true},
    {"id":"webhook_fail","label":"Webhook falhando","desc":"Depois de 10 falhas seguidas no mesmo endereço","event":null,"default":true},
    {"id":"limit","label":"Limite perto do fim","desc":"Ao passar de 80% de um limite diário","event":"limite.proximo","default":true},
    {"id":"key","label":"Chave de API vencendo","desc":"14 dias e 2 dias antes de vencer","event":null,"default":true},
    {"id":"subconta","label":"Subconta mudou de situação","desc":"Aprovada, bloqueada ou encerrada","event":"subconta.atualizada","default":false}
  ]'::jsonb;
$$;

CREATE TABLE public.sub_notification_prefs (
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  event_key text NOT NULL CHECK (event_key IN ('med','out_ok','lote','webhook_fail','limit','key','subconta')),
  email boolean NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, event_key)
);
ALTER TABLE public.sub_notification_prefs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_notification_prefs FROM anon, authenticated, public;
GRANT ALL ON public.sub_notification_prefs TO service_role;
GRANT SELECT ON public.sub_notification_prefs TO authenticated;
CREATE POLICY "sub: membro vê os avisos da empresa" ON public.sub_notification_prefs FOR SELECT TO authenticated
  USING (company_id = app_private.sub_company_of(auth.uid()));

CREATE TABLE public.sub_ip_allowlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.sub_companies(id) ON DELETE RESTRICT,
  environment text NOT NULL CHECK (environment IN ('producao','teste')),
  cidr cidr NOT NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 3 AND 60),
  scope text NOT NULL DEFAULT 'tudo' CHECK (scope IN ('tudo','dinheiro')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, environment, cidr)
);
CREATE INDEX sub_ip_allowlist_lookup ON public.sub_ip_allowlist USING gist (cidr inet_ops);
CREATE INDEX sub_ip_allowlist_company ON public.sub_ip_allowlist (company_id, environment);
ALTER TABLE public.sub_ip_allowlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_ip_allowlist FROM anon, authenticated, public;
GRANT ALL ON public.sub_ip_allowlist TO service_role;
GRANT SELECT ON public.sub_ip_allowlist TO authenticated;
CREATE POLICY "sub: membro vê os IPs liberados" ON public.sub_ip_allowlist FOR SELECT TO authenticated
  USING (company_id = app_private.sub_company_of(auth.uid()));

-- Para a edge da API (banco 2).
CREATE OR REPLACE FUNCTION app_private.sub_ip_allowed(_company uuid, _env text, _ip inet, _money boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM sub_ip_allowlist WHERE company_id = _company AND environment = _env)
      THEN NOT (_money AND _env = 'producao')
    ELSE EXISTS (SELECT 1 FROM sub_ip_allowlist a WHERE a.company_id = _company AND a.environment = _env AND _ip <<= a.cidr
                  AND (a.scope = 'tudo' OR _money))
  END;
$$;

-- ───────────── leitura ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_get_settings() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require(NULL); _co sub_companies;
BEGIN
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  RETURN jsonb_build_object(
    'notify', (SELECT jsonb_agg(e || jsonb_build_object('email', coalesce(p.email, (e->>'default')::boolean)) ORDER BY ord)
                 FROM jsonb_array_elements(app_private.sub_notify_catalog()) WITH ORDINALITY AS x(e, ord)
                 LEFT JOIN sub_notification_prefs p ON p.company_id = _c AND p.event_key = e->>'id'),
    'notify_emails', to_jsonb(_co.notify_emails),
    'night', jsonb_build_object('start', to_char(_co.night_start, 'HH24:MI'), 'end', to_char(_co.night_end, 'HH24:MI'),
                                'limit_cents', _co.night_limit_cents, 'contracted_cents', _co.limit_nightly_cents),
    'ips', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'cidr', host(a.cidr) || CASE WHEN masklen(a.cidr) IN (32, 128) THEN '' ELSE '/' || masklen(a.cidr) END,
              'label', a.label, 'env', a.environment, 'scope', a.scope, 'created_at', a.created_at) ORDER BY a.created_at)
            FROM sub_ip_allowlist a WHERE a.company_id = _c), '[]'::jsonb));
END $$;

-- ───────────── notificações ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_save_notifications(_prefs jsonb, _emails text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('config'); _k text; _v jsonb; _clean text[];
BEGIN
  IF jsonb_typeof(_prefs) <> 'object' THEN RAISE EXCEPTION 'avisos inválidos'; END IF;
  SELECT coalesce(array_agg(DISTINCT lower(btrim(e))) FILTER (WHERE btrim(e) <> ''), '{}') INTO _clean FROM unnest(coalesce(_emails, '{}')) e;
  IF cardinality(_clean) > 10 THEN RAISE EXCEPTION 'no máximo 10 e-mails'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(_clean) e WHERE NOT (e ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$') OR char_length(e) > 254) THEN RAISE EXCEPTION 'um dos e-mails está inválido'; END IF;
  FOR _k, _v IN SELECT key, value FROM jsonb_each(_prefs) LOOP
    IF _k NOT IN ('med','out_ok','lote','webhook_fail','limit','key','subconta') OR jsonb_typeof(_v) <> 'boolean' THEN RAISE EXCEPTION 'aviso desconhecido: %', _k; END IF;
    INSERT INTO sub_notification_prefs (company_id, event_key, email, updated_by) VALUES (_c, _k, _v::text::boolean, auth.uid())
    ON CONFLICT (company_id, event_key) DO UPDATE SET email = EXCLUDED.email, updated_by = EXCLUDED.updated_by, updated_at = now();
  END LOOP;
  UPDATE sub_companies SET notify_emails = _clean WHERE id = _c;
  PERFORM app_private.sub_audit(_c, 'config.notificacoes', 'empresa', _c::text, jsonb_build_object('avisos', _prefs, 'emails', cardinality(_clean)));
END $$;

-- ───────────── horário noturno ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_set_night(_start text, _end text, _limit_cents bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('config'); _co sub_companies; _s time; _e time;
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF NOT (_start ~ '^([01]\d|2[0-3]):[0-5]\d$' AND _end ~ '^([01]\d|2[0-3]):[0-5]\d$') THEN RAISE EXCEPTION 'horário inválido'; END IF;
  _s := _start::time; _e := _end::time;
  IF _s = _e THEN RAISE EXCEPTION 'início e fim não podem ser iguais'; END IF;
  IF _limit_cents IS NULL OR _limit_cents <= 0 THEN RAISE EXCEPTION 'informe o limite do período'; END IF;
  SELECT * INTO _co FROM sub_companies WHERE id = _c;
  IF _co.limit_nightly_cents IS NOT NULL AND _limit_cents > _co.limit_nightly_cents THEN
    RAISE EXCEPTION 'acima do limite noturno contratado; peça o aumento em Taxas e limites';
  END IF;
  UPDATE sub_companies SET night_start = _s, night_end = _e, night_limit_cents = _limit_cents WHERE id = _c;
  PERFORM app_private.sub_audit(_c, 'config.horario_noturno', 'empresa', _c::text, jsonb_build_object('inicio', _start, 'fim', _end, 'limite', _limit_cents));
END $$;

-- ───────────── IPs ─────────────
CREATE OR REPLACE FUNCTION app_private.sub_add_ip(_cidr text, _label text, _env text, _scope text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('dev'); _net cidr; _id uuid; _l text := btrim(coalesce(_label, ''));
BEGIN
  PERFORM app_private.assert_recent_auth();
  IF _env NOT IN ('producao','teste') THEN RAISE EXCEPTION 'ambiente inválido'; END IF;
  IF _scope NOT IN ('tudo','dinheiro') THEN RAISE EXCEPTION 'escolha para quais rotas vale'; END IF;
  IF char_length(_l) < 3 OR char_length(_l) > 60 THEN RAISE EXCEPTION 'dê um nome de 3 a 60 caracteres'; END IF;
  BEGIN _net := btrim(_cidr)::cidr; EXCEPTION WHEN others THEN RAISE EXCEPTION 'IP ou faixa inválida'; END;
  IF family(_net) = 4 AND masklen(_net) < 8 THEN RAISE EXCEPTION 'faixa de /8 a /32'; END IF;
  IF family(_net) = 6 AND masklen(_net) < 32 THEN RAISE EXCEPTION 'faixa IPv6 de /32 a /128'; END IF;
  IF _net && ANY (ARRAY['10.0.0.0/8','127.0.0.0/8','172.16.0.0/12','192.168.0.0/16','169.254.0.0/16','100.64.0.0/10','0.0.0.0/8','::1/128','fc00::/7','fe80::/10']::cidr[]) THEN
    RAISE EXCEPTION 'IP de rede interna não chega à API; use o IP público do servidor';
  END IF;
  IF (SELECT count(*) FROM sub_ip_allowlist WHERE company_id = _c) >= 20 THEN RAISE EXCEPTION 'no máximo 20 entradas'; END IF;
  IF EXISTS (SELECT 1 FROM sub_ip_allowlist WHERE company_id = _c AND environment = _env AND cidr = _net) THEN RAISE EXCEPTION 'este IP já está na lista'; END IF;
  INSERT INTO sub_ip_allowlist (company_id, environment, cidr, label, scope, created_by) VALUES (_c, _env, _net, _l, _scope, auth.uid()) RETURNING id INTO _id;
  PERFORM app_private.sub_audit(_c, 'config.ip_liberado', 'ip', _id::text, jsonb_build_object('faixa', _net::text, 'ambiente', _env, 'vale_para', _scope));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION app_private.sub_remove_ip(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c uuid := app_private.sub_require('dev'); _row sub_ip_allowlist;
BEGIN
  PERFORM app_private.assert_recent_auth();
  DELETE FROM sub_ip_allowlist WHERE id = _id AND company_id = _c RETURNING * INTO _row;
  IF NOT FOUND THEN RAISE EXCEPTION 'IP não encontrado'; END IF;
  PERFORM app_private.sub_audit(_c, 'config.ip_removido', 'ip', _id::text, jsonb_build_object('faixa', _row.cidr::text, 'ambiente', _row.environment));
END $$;

CREATE OR REPLACE FUNCTION public.sub_get_settings() RETURNS jsonb LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_get_settings(); $$;
CREATE OR REPLACE FUNCTION public.sub_save_notifications(_prefs jsonb, _emails text[]) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_save_notifications(_prefs, _emails); $$;
CREATE OR REPLACE FUNCTION public.sub_set_night(_start text, _end text, _limit_cents bigint) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_set_night(_start, _end, _limit_cents); $$;
CREATE OR REPLACE FUNCTION public.sub_add_ip(_cidr text, _label text, _env text, _scope text) RETURNS uuid LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_add_ip(_cidr, _label, _env, _scope); $$;
CREATE OR REPLACE FUNCTION public.sub_remove_ip(_id uuid) RETURNS void LANGUAGE sql SET search_path = public AS $$ SELECT app_private.sub_remove_ip(_id); $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app_private.sub_get_settings()', 'public.sub_get_settings()',
    'app_private.sub_save_notifications(jsonb,text[])', 'public.sub_save_notifications(jsonb,text[])',
    'app_private.sub_set_night(text,text,bigint)', 'public.sub_set_night(text,text,bigint)',
    'app_private.sub_add_ip(text,text,text,text)', 'public.sub_add_ip(text,text,text,text)',
    'app_private.sub_remove_ip(uuid)', 'public.sub_remove_ip(uuid)', 'app_private.sub_notify_catalog()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  EXECUTE 'REVOKE ALL ON FUNCTION app_private.sub_ip_allowed(uuid,text,inet,boolean) FROM public, anon, authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION app_private.sub_ip_allowed(uuid,text,inet,boolean) TO service_role';
END $$;

COMMIT;
