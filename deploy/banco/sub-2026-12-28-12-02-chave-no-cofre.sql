-- CoinPag Sub, rodada final, item 2: a chave dos campos cifrados (`field_v1`) sai da tabela e vai para o Vault.
--
-- Antes: o banco 1 (sub-2026-12-28-01) gravou a chave em `app_private.encryption_keys`, uma tabela comum: quem
-- tivesse um dump do banco levava a chave junto com os dados cifrados (CNPJ, CPF de sócio, chaves Pix, destino dos
-- envios, segredos de integração).
-- Agora: a chave fica em `vault.secrets` (cifrada pelo Supabase Vault com a chave raiz do projeto, que não está no
-- banco) e `app_private.get_key(nome)` lê de `vault.decrypted_secrets`. Todas as funções que cifram e decifram
-- (`encrypt_field`, `decrypt_field`, `admin_decrypt_field`, `sub_encrypt`, `sub_fingerprint`,
-- `profiles_document_encrypt_tg`, `reveal_own_pix_keys`, `admin_reveal_*`, `get_kyc_review`) já passavam por
-- `get_key`, então nenhuma delas mudou. O VALOR da chave é o mesmo (nada precisa ser cifrado de novo) e nunca é
-- impresso: é copiado de dentro do banco para dentro do banco.
--
-- Ordem, numa transação só: (1) copia a chave para o cofre; (2) troca `get_key`; (3) confere com dados de teste que
-- a chave do cofre é igual à da tabela e que cifrar/decifrar continua batendo (inclusive texto cifrado com a chave
-- antiga); (4) apaga a linha da tabela; (5) confere de novo, já sem a linha; (6) fecha a tabela (REVOKE).
-- Qualquer conferência que falhe levanta exceção e desfaz tudo.
--
-- Quem lê o cofre: postgres e service_role (padrão do Supabase; a chave de serviço já decifrava tudo por
-- `decrypt_field`). anon e authenticated não leem o cofre nem chamam `get_key`.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1. Cópia para o cofre (sem imprimir).
DO $$
DECLARE _hex text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'field_v1') THEN
    SELECT encode(key, 'hex') INTO _hex FROM app_private.encryption_keys WHERE name = 'field_v1';
    IF _hex IS NULL OR length(_hex) <> 64 THEN RAISE EXCEPTION 'chave field_v1 ausente ou com tamanho inesperado'; END IF;
    PERFORM vault.create_secret(_hex, 'field_v1', 'Chave dos campos cifrados da CoinPag Sub (pgp_sym, 32 bytes em hex). Lida só por app_private.get_key.');
  END IF;
END $$;

-- 2. get_key passa a ler do cofre.
CREATE OR REPLACE FUNCTION app_private.get_key(_name text)
 RETURNS bytea
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'app_private'
AS $function$
  SELECT decode(s.decrypted_secret, 'hex') FROM vault.decrypted_secrets s WHERE s.name = _name ORDER BY s.created_at LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION app_private.get_key(text) FROM PUBLIC, anon, authenticated, service_role;

-- 3. Conferência com a linha ainda na tabela.
DO $$
DECLARE _old bytea; _new bytea; _p text := 'teste-cofre-' || gen_random_uuid(); _c bytea;
BEGIN
  SELECT key INTO _old FROM app_private.encryption_keys WHERE name = 'field_v1';
  _new := app_private.get_key('field_v1');
  IF _new IS NULL OR _old IS NULL OR _new <> _old THEN RAISE EXCEPTION 'a chave do cofre não é igual à da tabela'; END IF;
  _c := extensions.pgp_sym_encrypt(_p, encode(_old, 'hex'), 'cipher-algo=aes256');   -- texto cifrado "de antes"
  IF public.decrypt_field(_c) IS DISTINCT FROM _p THEN RAISE EXCEPTION 'decrypt_field não abre o que foi cifrado com a chave antiga'; END IF;
  IF extensions.pgp_sym_decrypt(public.encrypt_field(_p), encode(_old, 'hex')) IS DISTINCT FROM _p THEN RAISE EXCEPTION 'encrypt_field mudou'; END IF;
  IF extensions.pgp_sym_decrypt(app_private.sub_encrypt(_p), encode(_old, 'hex')) IS DISTINCT FROM _p THEN RAISE EXCEPTION 'sub_encrypt mudou'; END IF;
  IF app_private.sub_fingerprint(_p) IS DISTINCT FROM encode(extensions.hmac(convert_to(_p, 'UTF8'), _old, 'sha256'), 'hex') THEN RAISE EXCEPTION 'sub_fingerprint mudou'; END IF;
END $$;

-- 4. A linha sai da tabela.
DELETE FROM app_private.encryption_keys WHERE name = 'field_v1';

-- 5. Conferência sem a linha.
DO $$
DECLARE _p text := 'teste-cofre-' || gen_random_uuid(); _c bytea;
BEGIN
  IF EXISTS (SELECT 1 FROM app_private.encryption_keys) THEN RAISE EXCEPTION 'a tabela ainda tem chave'; END IF;
  IF app_private.get_key('field_v1') IS NULL THEN RAISE EXCEPTION 'get_key não acha a chave no cofre'; END IF;
  _c := public.encrypt_field(_p);
  IF public.decrypt_field(_c) IS DISTINCT FROM _p THEN RAISE EXCEPTION 'ida e volta falhou sem a tabela'; END IF;
  IF public.decrypt_field(app_private.sub_encrypt(_p)) IS DISTINCT FROM _p THEN RAISE EXCEPTION 'sub_encrypt não volta'; END IF;
END $$;

-- 6. A tabela vazia fica fechada (só o dono, postgres) e sem RLS aberta para ninguém.
REVOKE ALL ON app_private.encryption_keys FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE app_private.encryption_keys ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE app_private.encryption_keys IS 'Vazia desde 2026-12-28: a chave field_v1 mora no Supabase Vault (vault.secrets), lida por app_private.get_key.';

COMMIT;
