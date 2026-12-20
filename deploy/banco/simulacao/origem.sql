-- Faz o papel do banco do Lovable. Tudo aqui é inventado; só a FORMA imita a produção.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE authenticator LOGIN NOINHERIT; GRANT anon, authenticated, service_role TO authenticator;
CREATE ROLE postgres LOGIN CREATEROLE CREATEDB BYPASSRLS REPLICATION;
CREATE ROLE supabase_auth_admin LOGIN CREATEROLE; CREATE ROLE supabase_storage_admin LOGIN CREATEROLE;
CREATE ROLE dashboard_user NOLOGIN;
-- Papéis que só existem no Lovable.
CREATE ROLE sandbox_exec NOLOGIN; CREATE ROLE sandbox_exec_glccldyjevnmoogakqxw NOLOGIN; CREATE ROLE supabase_privileged_role NOLOGIN;

CREATE SCHEMA extensions; CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin; CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
CREATE SCHEMA app_private AUTHORIZATION postgres; CREATE SCHEMA drizzle; CREATE SCHEMA net;
ALTER SCHEMA public OWNER TO postgres;
GRANT USAGE ON SCHEMA public, extensions TO anon, authenticated, service_role, postgres;
GRANT ALL ON SCHEMA public TO postgres; GRANT USAGE ON SCHEMA auth, storage TO anon, authenticated, service_role, postgres;
GRANT USAGE ON SCHEMA app_private TO authenticated, service_role; GRANT USAGE ON SCHEMA public TO sandbox_exec;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions; CREATE EXTENSION pg_trgm WITH SCHEMA extensions; CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION pg_cron; CREATE EXTENSION pg_net WITH SCHEMA extensions; CREATE EXTENSION supabase_vault;

-- Login (tabelas do serviço, com coluna calculada e uma coluna que o servidor novo não tem).
SET ROLE supabase_auth_admin;
CREATE TABLE auth.users (instance_id uuid, id uuid PRIMARY KEY, aud text, role text, email text, encrypted_password text,
  email_confirmed_at timestamptz, phone_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz DEFAULT now(),
  banned_until timestamptz, coluna_antiga text,
  confirmed_at timestamptz GENERATED ALWAYS AS (LEAST(email_confirmed_at, phone_confirmed_at)) STORED);
CREATE TABLE auth.identities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider_id text NOT NULL, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  identity_data jsonb NOT NULL, provider text NOT NULL, email text GENERATED ALWAYS AS (lower(identity_data ->> 'email')) STORED);
CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users(id));
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT ALL ON auth.users TO postgres; GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC;
RESET ROLE;

-- Arquivos (tabelas do serviço).
SET ROLE supabase_storage_admin;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now(), so_no_lovable text);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text, owner uuid, metadata jsonb, version text, created_at timestamptz DEFAULT now());
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT ALL ON storage.objects, storage.buckets TO anon, authenticated, service_role, postgres;
RESET ROLE;

-- Lixo de log e coisas que não são da aplicação.
CREATE TABLE net._http_response (id bigint, content text, created timestamptz DEFAULT now());
INSERT INTO net._http_response SELECT g, repeat('x', 200) FROM generate_series(1, 2000) g;
CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text);
INSERT INTO cron.job_run_details (jobid, command, end_time) SELECT 1, 'SELECT net.http_post(''segredo-antigo'')', now() FROM generate_series(1, 500);
SELECT cron.schedule('webhook_dispatcher_every_min', '* * * * *', 'SELECT net.http_post(url := ''https://glccldyjevnmoogakqxw.supabase.co/functions/v1/webhook-dispatcher'', headers := ''{"x-cron-secret":"segredo-antigo"}'')');

-- A aplicação.
SET ROLE postgres;
CREATE TYPE public.app_role AS ENUM ('admin', 'seller', 'employee');
CREATE TABLE app_private.encryption_keys (id int PRIMARY KEY, key bytea NOT NULL);
CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, email text, full_name text, document_number_enc bytea,
  avatar_url text, admin_notes text, created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT avatar_http_chk CHECK (avatar_url IS NULL OR avatar_url ~ '^https?://'));
CREATE TABLE public.user_roles (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id), role public.app_role NOT NULL, UNIQUE (user_id, role));
CREATE TABLE public.products (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id), name text NOT NULL, price numeric(12,2) NOT NULL,
  image_url text, checkout_url text, status text NOT NULL DEFAULT 'active', settings jsonb, search text GENERATED ALWAYS AS (lower(name)) STORED);
CREATE SEQUENCE public.order_number_seq START 1000;
CREATE TABLE public.transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_number bigint NOT NULL DEFAULT nextval('public.order_number_seq'), user_id uuid NOT NULL REFERENCES public.profiles(id),
  product_id uuid REFERENCES public.products(id), amount numeric(12,2) NOT NULL, net_amount numeric(12,2), status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.transactions REPLICA IDENTITY FULL;
CREATE TABLE public.notifications (id bigserial PRIMARY KEY, user_id uuid NOT NULL, title text, is_read boolean NOT NULL DEFAULT false);
CREATE TABLE public.error_logs (id bigserial PRIMARY KEY, message text, url text);
CREATE TABLE public.webhook_configs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, url text NOT NULL);
CREATE TABLE public.reserve_settings (id int PRIMARY KEY, general_pct numeric);
CREATE INDEX idx_tx_user_created ON public.transactions (user_id, created_at DESC);
CREATE INDEX idx_products_name_trgm ON public.products USING gin (name extensions.gin_trgm_ops);
CREATE UNIQUE INDEX idx_products_user_name ON public.products (user_id, lower(name)) WHERE status <> 'deleted';

CREATE FUNCTION app_private.has_role(_user uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role = _role) $$;
CREATE FUNCTION public.has_role(_user uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$ SELECT app_private.has_role(_user, _role) $$;
CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS
$$ BEGIN INSERT INTO public.profiles (id, email, full_name) VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name'); RETURN NEW; END $$;
CREATE FUNCTION app_private.deliver_pending_on_email_confirmed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN NEW; END $$;
CREATE FUNCTION public.guard_profile() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'só o admin altera o perfil por aqui'; END IF; RETURN NEW; END $$;
CREATE FUNCTION public.release_due_card_holds() RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
CREATE FUNCTION public.expire_stale_pix_transactions() RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
CREATE FUNCTION public.run_monitoring_checks() RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
CREATE FUNCTION public.admin_only(_x int DEFAULT 1) RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT _x $$;
CREATE PROCEDURE public.nightly() LANGUAGE sql AS $$ SELECT 1 $$;
REVOKE ALL ON FUNCTION public.admin_only(int) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.admin_only(int) TO service_role;
REVOKE ALL ON FUNCTION app_private.has_role(uuid, public.app_role) FROM PUBLIC; GRANT EXECUTE ON FUNCTION app_private.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE TRIGGER guard_profile_update BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile();
CREATE TRIGGER desligado BEFORE DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION public.guard_profile();
ALTER TABLE public.products DISABLE TRIGGER desligado;

CREATE VIEW public.products_public WITH (security_invoker = false) AS SELECT id, name, price, image_url FROM public.products WHERE status = 'active';
CREATE VIEW public.my_transactions WITH (security_invoker = true) AS SELECT * FROM public.transactions;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY; ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reserve_settings ENABLE ROW LEVEL SECURITY; ALTER TABLE app_private.encryption_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "Admins can manage all profiles" ON public.profiles FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Dono vê seus produtos; e admin" ON public.products FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY deny_anon_all ON public.transactions AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY tx_owner ON public.transactions FOR SELECT TO authenticated USING (user_id = auth.uid());

GRANT SELECT ON public.products_public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.products, public.transactions, public.webhook_configs TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON public.notifications TO authenticated; GRANT UPDATE (is_read) ON public.notifications TO authenticated;
GRANT SELECT ON public.my_transactions TO authenticated; GRANT USAGE ON SEQUENCE public.order_number_seq TO authenticated;
-- As permissões do Lovable, misturadas às nossas no mesmo objeto.
GRANT ALL ON public.profiles, public.products, public.transactions TO sandbox_exec, sandbox_exec_glccldyjevnmoogakqxw;
GRANT SELECT ON public.transactions TO supabase_privileged_role WITH GRANT OPTION;
GRANT EXECUTE ON FUNCTION public.admin_only(int) TO sandbox_exec;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO sandbox_exec;
RESET ROLE;

-- Gatilhos nossos nas tabelas do login e regras dos arquivos.
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER trg_deliver_pending_on_confirm AFTER UPDATE OF email_confirmed_at ON auth.users FOR EACH ROW EXECUTE FUNCTION app_private.deliver_pending_on_email_confirmed();
CREATE POLICY "Imagens de produto são públicas" ON storage.objects FOR SELECT USING (bucket_id = 'product-images');
CREATE POLICY kyc_owner_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'kyc-documents' AND (split_part(name, '/', 1))::uuid = auth.uid());
CREATE PUBLICATION supabase_realtime; ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions, public.notifications;

-- Dados.
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, coluna_antiga) VALUES
 ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'admin@exemplo.com', '$2a$10$hashdoadminhashdoadminhashdoadminhashdoadminhashdoad', now(), '{"provider":"email"}', '{"full_name":"Admin Exemplo"}', 'x'),
 ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'ana@exemplo.com', '$2a$10$hashdaanahashdaanahashdaanahashdaanahashdaanahashda', NULL, '{"provider":"email"}', '{"full_name":"Ana Ribeiro"}', NULL);
INSERT INTO auth.identities (provider_id, user_id, identity_data, provider) SELECT id::text, id, jsonb_build_object('email', email, 'sub', id), 'email' FROM auth.users;
INSERT INTO auth.sessions VALUES (gen_random_uuid(), '11111111-1111-1111-1111-111111111111');
INSERT INTO public.user_roles (user_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin'), ('22222222-2222-2222-2222-222222222222', 'seller');
INSERT INTO app_private.encryption_keys VALUES (1, extensions.gen_random_bytes(32));
SET session_replication_role = replica;
UPDATE public.profiles SET document_number_enc = extensions.digest(email, 'sha256'), avatar_url = 'https://glccldyjevnmoogakqxw.supabase.co/storage/v1/object/public/product-images/' || id || '/avatar.png' WHERE email LIKE 'ana%';
SET session_replication_role = origin;
INSERT INTO public.products (user_id, name, price, image_url, checkout_url, settings) VALUES
 ('22222222-2222-2222-2222-222222222222', 'Curso de Exemplo', 297, 'https://glccldyjevnmoogakqxw.supabase.co/storage/v1/object/public/product-images/22222222/capa.webp', 'https://site-antigo.exemplo.com.br/pay/curso-exemplo', '{"banner":"https://glccldyjevnmoogakqxw.supabase.co/storage/v1/object/public/checkout-banners/b.png"}'),
 ('22222222-2222-2222-2222-222222222222', 'Mentoria; com "aspas" e ç', 1500.5, NULL, 'https://www.site-antigo.exemplo.com.br/pay/mentoria', NULL),
 ('22222222-2222-2222-2222-222222222222', 'Link de fora', 10, 'https://glccldyjevnmoogakqxw.supabase.co.evil.example/x.png', NULL, NULL);
INSERT INTO public.transactions (user_id, product_id, amount, net_amount, status) SELECT '22222222-2222-2222-2222-222222222222', (SELECT id FROM public.products ORDER BY name LIMIT 1), 297, 278.42, 'completed' FROM generate_series(1, 25);
INSERT INTO public.notifications (user_id, title) SELECT '22222222-2222-2222-2222-222222222222', 'Venda aprovada ' || g FROM generate_series(1, 300) g;
INSERT INTO public.error_logs (message, url) VALUES ('falhou', 'https://glccldyjevnmoogakqxw.supabase.co/functions/v1/gated-login');
INSERT INTO public.webhook_configs (user_id, url) VALUES ('22222222-2222-2222-2222-222222222222', 'https://glccldyjevnmoogakqxw.supabase.co/functions/v1/eco');
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
 ('product-images', 'product-images', true, 4194304, '{image/png,image/webp,image/jpeg}'), ('kyc-documents', 'kyc-documents', false, 10485760, NULL), ('course-content', 'course-content', false, 524288000, '{video/mp4}');
INSERT INTO storage.objects (bucket_id, name, metadata, version) VALUES
 ('product-images', '22222222/capa.webp', '{"mimetype":"image/webp","size":12}', 'v1'), ('product-images', '22222222/com espaço ç.png', '{"mimetype":"image/png","size":7}', 'v1'),
 ('kyc-documents', '22222222-2222-2222-2222-222222222222/front_abc.jpg', '{"mimetype":"image/jpeg","size":9}', 'v1'), ('course-content', '22222222/c1/videos/aula.mp4', '{"mimetype":"video/mp4","size":20}', 'v1');
