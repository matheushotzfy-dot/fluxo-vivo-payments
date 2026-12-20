-- Retrato do que importa num banco, uma linha por item: "<classe> <item>\t<valor>".
-- Roda igual no rascunho (a exportação inteira) e no banco novo; o conferir.sh compara as duas saídas.
-- Classe "=" tem que bater exatamente. Classe "~" é informativa (pode diferir sem ser problema).
-- Só leitura.
\set QUIET on
\pset format unaligned
\pset tuples_only on
\pset fieldsep '\t'
\pset pager off
SET search_path = pg_catalog;
SET statement_timeout = 0;

-- Papéis temporários da importação (grants do Lovable) não entram na comparação.
CREATE TEMP TABLE _fora AS
SELECT r.oid FROM pg_roles r JOIN pg_shdescription d ON d.objoid = r.oid AND d.classoid = 'pg_authid'::regclass
WHERE d.description = 'coinpag: papel temporario da importacao';

CREATE TEMP TABLE _esq AS SELECT oid, nspname FROM pg_namespace WHERE nspname IN ('public', 'app_private');

-- Dados: quantidade de linhas e uma impressão digital do conteúdo de cada tabela.
SELECT '= dados ' || n.nspname || '.' || c.relname,
       (xpath('/row/v/text()', query_to_xml(format(
         'SELECT count(*)::text || '':'' || coalesce(md5(string_agg(h, '''' ORDER BY h)), ''vazia'') AS v FROM (SELECT md5(t::text) AS h FROM %I.%I t) s',
         n.nspname, c.relname), false, true, '')))[1]::text
FROM pg_class c JOIN _esq n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p')
ORDER BY 1;

-- Colunas de cada tabela e visão.
SELECT '= colunas ' || n.nspname || '.' || c.relname,
       md5(string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.attgenerated::text || a.attidentity::text
           || ' ' || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), E'\n' ORDER BY a.attnum))
FROM pg_class c JOIN _esq n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE c.relkind IN ('r', 'p', 'v', 'm')
GROUP BY 1 ORDER BY 1;

-- Proteção por linha, dono e identidade de réplica de cada tabela.
SELECT '= tabela ' || n.nspname || '.' || c.relname,
       'rls=' || c.relrowsecurity::text || ' forcada=' || c.relforcerowsecurity::text || ' dono=' || pg_get_userbyid(c.relowner) || ' replica=' || c.relreplident::text
FROM pg_class c JOIN _esq n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') ORDER BY 1;

-- Visões (o texto e as opções, como security_invoker).
SELECT '= visao ' || n.nspname || '.' || c.relname,
       md5(pg_get_viewdef(c.oid, true) || coalesce(array_to_string(c.reloptions, ','), '')) || ' dono=' || pg_get_userbyid(c.relowner)
FROM pg_class c JOIN _esq n ON n.oid = c.relnamespace WHERE c.relkind IN ('v', 'm') ORDER BY 1;

-- Funções: o texto inteiro (inclui SECURITY DEFINER e search_path) e o dono.
SELECT '= funcao ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       md5(pg_get_functiondef(p.oid)) || ' dono=' || pg_get_userbyid(p.proowner)
FROM pg_proc p JOIN _esq n ON n.oid = p.pronamespace WHERE p.prokind IN ('f', 'p') ORDER BY 1;

-- Políticas de acesso (aplicação e arquivos).
SELECT '= politica ' || schemaname || '.' || tablename || ' ' || policyname,
       md5(permissive || ' ' || cmd || ' ' || array_to_string(roles, ',') || ' ' || coalesce(qual, '') || ' // ' || coalesce(with_check, ''))
FROM pg_policies
WHERE schemaname IN ('public', 'app_private') OR (schemaname = 'storage' AND tablename IN ('objects', 'buckets'))
ORDER BY 1;

-- Gatilhos (aplicação e os nossos nas tabelas do login).
SELECT '= gatilho ' || n.nspname || '.' || c.relname || ' ' || t.tgname,
       md5(pg_get_triggerdef(t.oid)) || ' ligado=' || t.tgenabled::text
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal AND n.nspname IN ('public', 'app_private', 'auth')
ORDER BY 1;

-- Índices e restrições.
SELECT '= indice ' || n.nspname || '.' || c.relname, md5(pg_get_indexdef(i.indexrelid))
FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN _esq n ON n.oid = c.relnamespace ORDER BY 1;

SELECT '= restricao ' || n.nspname || '.' || c.relname || ' ' || k.conname, md5(pg_get_constraintdef(k.oid)) || ' validada=' || k.convalidated::text
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN _esq n ON n.oid = c.relnamespace ORDER BY 1;

-- Sequências (o próximo número).
SELECT '= sequencia ' || schemaname || '.' || sequencename, coalesce(last_value::text, 'nunca usada')
FROM pg_sequences WHERE schemaname IN ('public', 'app_private') ORDER BY 1;

-- Tipos (listas de valores).
SELECT '= tipo ' || n.nspname || '.' || t.typname, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
FROM pg_type t JOIN _esq n ON n.oid = t.typnamespace JOIN pg_enum e ON e.enumtypid = t.oid GROUP BY 1 ORDER BY 1;

-- Permissões: quem pode o quê em tabelas, visões, sequências, colunas e funções (todos os papéis) e, nos
-- esquemas, os papéis da API (os de administração do servidor podem variar sem risco).
SELECT '= acesso ' || n.nspname || '.' || c.relname || ' ' || CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
       string_agg(a.privilege_type || CASE WHEN a.is_grantable THEN '*' ELSE '' END, ',' ORDER BY a.privilege_type)
FROM pg_class c JOIN _esq n ON n.oid = c.relnamespace, LATERAL aclexplode(c.relacl) a
WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S') AND a.grantee NOT IN (SELECT oid FROM _fora)
GROUP BY 1 ORDER BY 1;

SELECT '= acesso-coluna ' || n.nspname || '.' || c.relname || '.' || t.attname || ' ' || CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
       string_agg(a.privilege_type, ',' ORDER BY a.privilege_type)
FROM pg_attribute t JOIN pg_class c ON c.oid = t.attrelid JOIN _esq n ON n.oid = c.relnamespace, LATERAL aclexplode(t.attacl) a
WHERE t.attnum > 0 AND NOT t.attisdropped AND a.grantee NOT IN (SELECT oid FROM _fora)
GROUP BY 1 ORDER BY 1;

SELECT '= acesso-funcao ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       coalesce((SELECT string_agg(CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END, ',' ORDER BY 1)
                 FROM aclexplode(p.proacl) a WHERE a.privilege_type = 'EXECUTE' AND a.grantee NOT IN (SELECT oid FROM _fora)), CASE WHEN p.proacl IS NULL THEN 'padrao' ELSE 'ninguem' END)
FROM pg_proc p JOIN _esq n ON n.oid = p.pronamespace ORDER BY 1;

SELECT '= acesso-esquema ' || n.nspname || ' ' || CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
       string_agg(a.privilege_type, ',' ORDER BY a.privilege_type)
FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a
WHERE n.nspname IN ('public', 'app_private') AND (a.grantee = 0 OR pg_get_userbyid(a.grantee) IN ('anon', 'authenticated', 'service_role', 'authenticator'))
GROUP BY 1 ORDER BY 1;

-- Tabelas que avisam o painel em tempo real.
SELECT '= tempo-real ' || schemaname || '.' || tablename, pubname
FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname IN ('public', 'app_private') ORDER BY 1;

-- Contas de login: cada conta com a mesma senha (hash), e-mail e confirmação.
SELECT '= contas', count(*)::text || ':' || coalesce(md5(string_agg(md5(concat_ws('|', id, email, encrypted_password, email_confirmed_at, banned_until, created_at, raw_app_meta_data::text, raw_user_meta_data::text)), '' ORDER BY id)), 'vazia')
FROM auth.users;
SELECT '= identidades', count(*)::text || ':' || coalesce(md5(string_agg(md5(concat_ws('|', user_id, provider, provider_id)), '' ORDER BY user_id, provider)), 'vazia')
FROM auth.identities;

-- Buckets de arquivos (os arquivos em si são conferidos por deploy/arquivos/enviar-arquivos.py).
SELECT '= bucket ' || id, concat_ws('|', public, file_size_limit, array_to_string(allowed_mime_types, ','))
FROM storage.buckets ORDER BY 1;

-- Informativo: permissões padrão para objetos novos e extensões (versão pode mudar entre servidores).
SELECT '~ padrao ' || coalesce(n.nspname, '(todos)') || ' ' || pg_get_userbyid(d.defaclrole) || ' ' || d.defaclobjtype::text || ' ' || CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
       string_agg(a.privilege_type, ',' ORDER BY a.privilege_type)
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace, LATERAL aclexplode(d.defaclacl) a
WHERE (n.nspname IN ('public', 'app_private')) AND a.grantee NOT IN (SELECT oid FROM _fora)
GROUP BY 1 ORDER BY 1;

SELECT '~ extensao ' || e.extname, n.nspname || ' ' || e.extversion
FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace ORDER BY 1;
