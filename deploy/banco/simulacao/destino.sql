-- Faz o papel do Supabase recém-instalado no servidor novo: mesmos papéis de sempre (sem os do Lovable),
-- tabelas de login e de arquivos criadas pelos serviços (com diferenças de versão), aplicação vazia.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE authenticator LOGIN NOINHERIT; GRANT anon, authenticated, service_role TO authenticator;
CREATE ROLE postgres LOGIN CREATEROLE CREATEDB BYPASSRLS REPLICATION;
CREATE ROLE supabase_auth_admin LOGIN CREATEROLE; CREATE ROLE supabase_storage_admin LOGIN CREATEROLE;
CREATE ROLE dashboard_user NOLOGIN;

CREATE SCHEMA extensions; CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin; CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
ALTER SCHEMA public OWNER TO postgres;
GRANT USAGE ON SCHEMA public, extensions TO anon, authenticated, service_role, postgres;
GRANT ALL ON SCHEMA public TO postgres; GRANT USAGE ON SCHEMA auth, storage TO anon, authenticated, service_role, postgres;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions; CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION pg_cron; CREATE EXTENSION supabase_vault;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;

SET ROLE supabase_auth_admin;
-- Versão mais nova do serviço de login: sem "coluna_antiga", com "is_anonymous".
CREATE TABLE auth.users (instance_id uuid, id uuid PRIMARY KEY, aud text, role text, email text, encrypted_password text,
  email_confirmed_at timestamptz, phone_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz DEFAULT now(),
  banned_until timestamptz, is_anonymous boolean NOT NULL DEFAULT false,
  confirmed_at timestamptz GENERATED ALWAYS AS (LEAST(email_confirmed_at, phone_confirmed_at)) STORED);
CREATE TABLE auth.identities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider_id text NOT NULL, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  identity_data jsonb NOT NULL, provider text NOT NULL, email text GENERATED ALWAYS AS (lower(identity_data ->> 'email')) STORED);
CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users(id));
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT ALL ON auth.users TO postgres; GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC;
RESET ROLE;
SET ROLE supabase_storage_admin;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now(), type text DEFAULT 'STANDARD');
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text, owner uuid, metadata jsonb, version text, created_at timestamptz DEFAULT now());
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT ALL ON storage.objects, storage.buckets TO anon, authenticated, service_role, postgres;
RESET ROLE;
CREATE PUBLICATION supabase_realtime;
