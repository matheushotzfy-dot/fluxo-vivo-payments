#!/usr/bin/env bash
# Simulação local da restauração (ver LEIA-ME.md nesta pasta). Não é para servidor de produção.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Rode como root." >&2; exit 1; }
AQUI="$(cd "$(dirname "$0")" && pwd)"
BANCO="$(cd "$AQUI/.." && pwd)"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
[ -x "$PGBIN/initdb" ] || { echo "Não achei o PostgreSQL instalado (initdb)." >&2; exit 1; }
EXT="$("$PGBIN/pg_config" --sharedir)/extension"
RAIZ="${RAIZ:-/tmp/vp-sim}"
P_ORIGEM=55001; P_DESTINO=55002

for e in pg_cron pg_net supabase_vault; do
  if [ -f "$EXT/$e.control" ] && ! grep -q simulacao "$EXT/$e.control"; then
    echo "Esta máquina tem a extensão $e de verdade instalada. A simulação não vai sobrescrever; pare aqui." >&2; exit 1
  fi
  cp "$AQUI/ext/$e.control" "$AQUI/ext/$e--1.0.sql" "$EXT/"
done

parar() { kill ${SERVIDOR:-} ${SERVIDOR2:-} 2>/dev/null || true; for d in origem destino destino2; do [ -d "$RAIZ/$d" ] && su postgres -c "$PGBIN/pg_ctl -D $RAIZ/$d -m immediate stop" >/dev/null 2>&1 || true; done; }
parar; rm -rf "$RAIZ"; mkdir -p "$RAIZ"; chown postgres "$RAIZ"
trap parar EXIT

subir() { # nome porta
  su postgres -c "$PGBIN/initdb -U supabase_admin -A trust -E UTF8 --locale=C.UTF-8 -D $RAIZ/$1 >/dev/null"
  su postgres -c "$PGBIN/pg_ctl -s -D $RAIZ/$1 -o '-p $2 -c listen_addresses=127.0.0.1 -c unix_socket_directories=$RAIZ -c wal_level=logical' -l $RAIZ/$1.log -w start"
}
subir origem $P_ORIGEM
subir destino $P_DESTINO
export PGHOST=127.0.0.1 PGUSER=supabase_admin PGDATABASE=postgres

echo "== montando o banco de origem (papel do Lovable) e exportando"
PGPORT=$P_ORIGEM psql -X -q -v ON_ERROR_STOP=1 -f "$AQUI/origem.sql" >/dev/null
OPT="$RAIZ/opt"; mkdir -p "$OPT/supabase" "$OPT/importacao"
PGPORT=$P_ORIGEM pg_dump -Fc -Z zstd -f "$OPT/importacao/banco.backup" postgres 2>/dev/null || PGPORT=$P_ORIGEM pg_dump -Fc -f "$OPT/importacao/banco.backup" postgres

echo "== montando o banco de destino (papel do servidor novo)"
PGPORT=$P_DESTINO psql -X -q -v ON_ERROR_STOP=1 -f "$AQUI/destino.sql" >/dev/null
SEGREDO="$(openssl rand -hex 32)"
printf 'POSTGRES_PASSWORD=sim\nAPI_DOMAIN=api.exemplo-loja.com.br\nSITE_DOMAIN=exemplo-loja.com.br\n' > "$OPT/supabase/.env"
printf 'CRON_SECRET=%s\n' "$SEGREDO" > "$OPT/supabase/.env.functions"

export BASE_DIR="$OPT" PGPORT=$P_DESTINO
# Endereço do site de origem nos dados de exemplo (origem.sql): o restaurar.sh não tem mais um padrão fixo.
export ANTIGO_SITE=https://site-antigo.exemplo.com.br
echo "== restaurar.sh"
bash "$BANCO/restaurar.sh"

echo
echo "== conferências da simulação"
ok() { echo "  ok: $1"; }
ruim() { echo "  FALHOU: $1" >&2; FALHAS=$((FALHAS + 1)); }
FALHAS=0
q() { psql -X -qAt -c "$1"; }
igual() { [ "$(q "$2")" = "$3" ] && ok "$1" || ruim "$1 (esperado '$3', veio '$(q "$2")')"; }

igual "contas com a mesma senha" "SELECT count(*) FROM auth.users u WHERE encrypted_password LIKE '\$2a\$10\$hash%'" 2
igual "coluna calculada do login preenchida sozinha" "SELECT count(*) FROM auth.users WHERE confirmed_at IS NOT NULL" 1
igual "sessões antigas não vieram" "SELECT count(*) FROM auth.sessions" 0
igual "perfis não duplicaram (gatilho do login não disparou na carga)" "SELECT count(*) FROM public.profiles" 2
igual "gatilhos nossos em auth.users" "SELECT count(*) FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal" 2
igual "políticas dos arquivos" "SELECT count(*) FROM pg_policies WHERE schemaname = 'storage'" 2
igual "anon lê só o que podia" "SELECT has_table_privilege('anon', 'public.products_public', 'SELECT')::int || '' || has_table_privilege('anon', 'public.transactions', 'SELECT')::int" 10
igual "permissão por coluna" "SELECT has_column_privilege('authenticated', 'public.notifications', 'is_read', 'UPDATE')::int || '' || has_column_privilege('authenticated', 'public.notifications', 'title', 'UPDATE')::int" 10
igual "função restrita continua restrita" "SELECT has_function_privilege('authenticated', 'public.admin_only(int)', 'EXECUTE')::int || '' || has_function_privilege('service_role', 'public.admin_only(int)', 'EXECUTE')::int" 01
igual "sequência continua de onde parou" "SELECT last_value FROM public.order_number_seq" 1024
igual "tempo real" "SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime'" 2
igual "lixo de log não veio" "SELECT (to_regclass('net._http_response') IS NULL)::int" 1
igual "esquema do Lovable (drizzle) não veio" "SELECT count(*) FROM pg_namespace WHERE nspname = 'drizzle'" 0
igual "sete tarefas agendadas" "SELECT count(*) FROM cron.job" 7
igual "tarefas apontam para as funções daqui" "SELECT count(*) FROM cron.job WHERE command LIKE '%http://api-gw:8000/functions/v1/%-dispatcher%'" 2
igual "senha antiga das tarefas não veio" "SELECT count(*) FROM cron.job WHERE command LIKE '%segredo-antigo%' OR command LIKE '%supabase.co%'" 0
igual "senha nova não fica no texto da tarefa" "SELECT count(*) FROM cron.job WHERE command LIKE '%$SEGREDO%'" 0
igual "senha nova está no cofre" "SELECT count(*) FROM vault.decrypted_secrets WHERE name = 'cron_secret' AND decrypted_secret = '$SEGREDO'" 1
igual "imagens apontam para o servidor novo" "SELECT count(*) FROM public.products WHERE image_url LIKE 'https://api.exemplo-loja.com.br/storage/v1/object/public/%'" 1
igual "domínio parecido de terceiro não foi trocado" "SELECT count(*) FROM public.products WHERE image_url = 'https://glccldyjevnmoogakqxw.supabase.co.evil.example/x.png'" 1
igual "endereço do site trocado (com e sem www)" "SELECT count(*) FROM public.products WHERE checkout_url LIKE 'https://exemplo-loja.com.br/pay/%'" 2
igual "troca passou pelo gatilho de guarda do perfil" "SELECT count(*) FROM public.profiles WHERE avatar_url LIKE 'https://api.exemplo-loja.com.br/%'" 1
igual "histórico (log) ficou como estava" "SELECT count(*) FROM public.error_logs WHERE url LIKE '%glccldyjevnmoogakqxw.supabase.co%'" 1
igual "limite de tempo do visitante" "SELECT array_to_string(rolconfig, ',') FROM pg_roles WHERE rolname = 'anon'" "statement_timeout=3s"
igual "papéis temporários marcados" "SELECT count(*) FROM pg_roles r JOIN pg_shdescription d ON d.objoid = r.oid WHERE d.description LIKE 'coinpag:%'" 3

echo "== rodar os ajustes de novo não duplica nada"
bash "$BANCO/restaurar.sh" --so-ajustes >/dev/null
igual "continuam sete tarefas" "SELECT count(*) FROM cron.job" 7
igual "um segredo só no cofre" "SELECT count(*) FROM vault.secrets" 1

echo "== a conferência continua valendo depois dos ajustes (ignora só as tabelas com endereço trocado)"
bash "$BANCO/conferir.sh" >"$RAIZ/conf-ok.log" 2>&1 && ok "bate" || ruim "deveria bater: $(tail -5 "$RAIZ/conf-ok.log")"

echo "== a conferência pega diferença de verdade"
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
REVOKE SELECT ON public.products_public FROM anon;
DROP POLICY tx_owner ON public.transactions;
ALTER FUNCTION public.admin_only(int) SECURITY INVOKER;
GRANT EXECUTE ON FUNCTION public.admin_only(int) TO anon;
UPDATE auth.users SET encrypted_password = 'trocada' WHERE email LIKE 'ana%';
UPDATE public.transactions SET net_amount = net_amount + 0.01 WHERE ctid = (SELECT min(ctid) FROM public.transactions);
ALTER TABLE public.reserve_settings DISABLE ROW LEVEL SECURITY;
ALTER VIEW public.my_transactions SET (security_invoker = false);
COMMIT;
SQL
if bash "$BANCO/conferir.sh" >"$RAIZ/conf-ruim.log" 2>&1; then ruim "a conferência deixou passar alterações"; else
  for item in "acesso public.products_public anon" "politica public.transactions tx_owner" "funcao public.admin_only" "acesso-funcao public.admin_only" "= contas" "dados public.transactions" "tabela public.reserve_settings" "visao public.my_transactions"; do
    grep -q "$item" "$OPT/importacao/trabalho/conferencia.diff" && ok "pegou: $item" || ruim "não pegou: $item"
  done
fi

echo "== desfazendo as alterações do teste"
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
GRANT SELECT ON public.products_public TO anon;
CREATE POLICY tx_owner ON public.transactions FOR SELECT TO authenticated USING (user_id = auth.uid());
ALTER FUNCTION public.admin_only(int) SECURITY DEFINER;
REVOKE EXECUTE ON FUNCTION public.admin_only(int) FROM anon;
UPDATE auth.users SET encrypted_password = '$2a$10$hashdaanahashdaanahashdaanahashdaanahashdaanahashda' WHERE email LIKE 'ana%';
UPDATE public.transactions SET net_amount = 278.42;
ALTER TABLE public.reserve_settings ENABLE ROW LEVEL SECURITY;
ALTER VIEW public.my_transactions SET (security_invoker = true);
COMMIT;
SQL
bash "$BANCO/conferir.sh" >"$RAIZ/conf-volta.log" 2>&1 && ok "desfeitas: a conferência volta a bater" || ruim "depois de desfazer deveria bater: $(tail -6 "$RAIZ/conf-volta.log")"

echo "== sem o cofre, a senha vai no texto da tarefa (e avisa)"
psql -X -q -c "DROP EXTENSION supabase_vault CASCADE"
bash "$BANCO/restaurar.sh" --so-ajustes >"$RAIZ/sem-cofre.log" 2>&1 || ruim "os ajustes falharam sem o cofre: $(tail -3 "$RAIZ/sem-cofre.log")"
igual "duas tarefas levam a senha no texto" "SELECT count(*) FROM cron.job WHERE command LIKE '%$SEGREDO%'" 2
grep -q "cofre (Vault) indisponível" "$RAIZ/sem-cofre.log" && ok "avisou" || ruim "não avisou da falta do cofre"
grep -q "$SEGREDO" "$RAIZ/sem-cofre.log" "$OPT/importacao/trabalho/"*.log 2>/dev/null && ruim "a senha apareceu num log" || ok "a senha não aparece em log nenhum"
psql -X -q -c "CREATE EXTENSION supabase_vault"
bash "$BANCO/restaurar.sh" --so-ajustes >/dev/null
igual "com o cofre de volta, a senha sai do texto das tarefas" "SELECT count(*) FROM cron.job WHERE command LIKE '%$SEGREDO%'" 0

echo "== arquivos: baixar os públicos, enviar, conferir e espelhar"
ARQ_PY="$BANCO/../arquivos/enviar-arquivos.py"
CHAVE="chave-de-servico-da-simulacao"
printf 'SERVICE_ROLE_KEY=%s\n' "$CHAVE" >> "$OPT/supabase/.env"
ANTIGO="$RAIZ/antigo"; GUARDADOS="$RAIZ/guardados"; IMPORT="$OPT/importacao/arquivos"
mkdir -p "$ANTIGO/product-images/22222222" "$IMPORT/kyc-documents/outra-pasta" "$IMPORT/course-content/22222222/c1/videos" "$GUARDADOS"
printf 'capa-de-12-b' > "$ANTIGO/product-images/22222222/capa.webp"
printf 'sete-by' > "$ANTIGO/product-images/22222222/com espaço ç.png"
printf 'frente-09' > "$IMPORT/kyc-documents/outra-pasta/front_abc.jpg"            # pasta diferente da original: acha pelo nome
printf 'video-com-20-bytes!!' > "$IMPORT/course-content/22222222/c1/videos/aula.mp4"
python3 "$AQUI/storage_de_mentira.py" 55003 "$GUARDADOS" "$ANTIGO" "$CHAVE" & SERVIDOR=$!
sleep 1
export ANTIGO_API=http://127.0.0.1:55003 API_LOCAL=http://127.0.0.1:55003
python3 "$ARQ_PY" --baixar-publicos | sed 's/^/  | /'
python3 "$ARQ_PY" --conferir >"$RAIZ/arq-conferir.log" 2>&1 && ruim "conferir deveria acusar o que falta enviar" || ok "antes de enviar, a conferência acusa $(grep -c 'falta:' "$RAIZ/arq-conferir.log") faltando"
python3 "$ARQ_PY" | sed 's/^/  | /'
igual "quatro arquivos no servidor, com o tamanho e o tipo certos" "SELECT count(*) FROM storage.objects o WHERE (metadata->>'size')::int IN (12, 7, 9, 20) AND metadata->>'mimetype' LIKE '%/%'" 4
igual "nome com espaço e acento chegou inteiro" "SELECT count(*) FROM storage.objects WHERE name = '22222222/com espaço ç.png'" 1
python3 "$ARQ_PY" >"$RAIZ/arq-2.log" 2>&1 && grep -q "0 enviados agora, 4 já estavam" "$RAIZ/arq-2.log" && ok "rodar de novo não reenvia" || ruim "segunda rodada: $(tail -2 "$RAIZ/arq-2.log")"
python3 "$ARQ_PY" --espelhar "$RAIZ/espelho" | sed 's/^/  | /'
[ "$(find "$RAIZ/espelho" -type f | wc -l)" = "4" ] && cmp -s "$RAIZ/espelho/course-content/22222222/c1/videos/aula.mp4" "$IMPORT/course-content/22222222/c1/videos/aula.mp4" && ok "espelho com os 4 arquivos, conteúdo igual" || ruim "espelho incompleto"

echo "== aplicar-migration.sh"
printf 'CREATE TABLE public.nova_tabela (id int PRIMARY KEY);\nGRANT SELECT ON public.nova_tabela TO authenticated;\n' > "$RAIZ/boa.sql"
printf 'CREATE TABLE public.pela_metade (id int);\nSELECT 1/0;\n' > "$RAIZ/ruim.sql"
bash "$BANCO/aplicar-migration.sh" "$RAIZ/boa.sql" >/dev/null && igual "migration aplicada como postgres" "SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.nova_tabela'::regclass" postgres
bash "$BANCO/aplicar-migration.sh" "$RAIZ/ruim.sql" >"$RAIZ/mig-ruim.log" 2>&1 && ruim "migration com erro deveria falhar" || igual "migration com erro não deixa nada pela metade" "SELECT (to_regclass('public.pela_metade') IS NULL)::int" 1
psql -X -q -c "DROP TABLE public.nova_tabela"

echo "== restaurar de novo por cima é recusado"
if bash "$BANCO/restaurar.sh" >"$RAIZ/segunda.log" 2>&1; then ruim "restaurar por cima deveria ser recusado"; else grep -q "não está vazio" "$RAIZ/segunda.log" && ok "recusou com a mensagem certa" || ruim "recusou, mas por outro motivo: $(tail -2 "$RAIZ/segunda.log")"; fi

echo "== finalizar.sh"
bash "$BANCO/finalizar.sh" --sim
igual "rascunho apagado" "SELECT count(*) FROM pg_database WHERE datname = 'lovable_export'" 0
igual "papéis temporários removidos" "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'sandbox%' OR rolname = 'supabase_privileged_role'" 0
igual "permissões nossas continuam depois da limpeza" "SELECT has_table_privilege('authenticated', 'public.transactions', 'SELECT')::int" 1

echo "== backup.sh (com senha) e restauração do backup num servidor zerado, pelo mesmo caminho da importação"
SERV="$BANCO/../servidor"
printf 'uma senha de backup da simulacao\n' > "$RAIZ/senha-backup"
printf 'BACKUP_MANTER=2\nBACKUP_SENHA_ARQUIVO=%s\n' "$RAIZ/senha-backup" > "$OPT/backup.conf"
for n in 1 2 3; do bash "$SERV/backup.sh" >"$RAIZ/backup-$n.log" 2>&1 || ruim "backup $n falhou: $(tail -3 "$RAIZ/backup-$n.log")"; sleep 1.2; done
[ "$(ls -1 "$OPT"/backups/banco_*.dump.gpg 2>/dev/null | wc -l)" = "2" ] && ok "guardou só os 2 backups mais novos, criptografados" || ruim "rotação: $(ls "$OPT/backups")"
[ "$(ls -1 "$OPT"/backups/banco_*.dump 2>/dev/null | wc -l)" = "0" ] && ok "não sobrou backup do banco sem criptografia" || ruim "sobrou backup em texto claro"
[ "$(find "$OPT/backups/arquivos" -type f | wc -l)" = "4" ] && ok "espelho dos arquivos no backup" || ruim "espelho do backup incompleto"
ULTIMO="$(ls -1t "$OPT"/backups/banco_*.dump.gpg | head -1)"
OPT2="$RAIZ/opt2"; mkdir -p "$OPT2/supabase" "$OPT2/importacao"
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$RAIZ/senha-backup" -o "$OPT2/importacao/backup.backup" -d "$ULTIMO" && ok "o backup abre com a senha" || ruim "o backup não abriu com a senha"
tar -xOf <(gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$RAIZ/senha-backup" -d "$(ls -1t "$OPT"/backups/chaves_*.tar.gpg | head -1)") .env.functions | grep -q "$SEGREDO" && ok "as chaves estão no backup criptografado" || ruim "as chaves não estão no backup"

subir destino2 55004
PGPORT=55004 psql -X -q -v ON_ERROR_STOP=1 -f "$AQUI/destino.sql" >/dev/null
cp "$OPT/supabase/.env" "$OPT/supabase/.env.functions" "$OPT2/supabase/"
PGPORT=55004 python3 "$AQUI/storage_de_mentira.py" 55005 "$RAIZ/guardados2" "$ANTIGO" "$CHAVE" & SERVIDOR2=$!
sleep 1
if BASE_DIR="$OPT2" PGPORT=55004 bash "$BANCO/restaurar.sh" >"$RAIZ/restaurar-backup.log" 2>&1; then ok "restaurar.sh aceitou o backup e a conferência bateu"; else ruim "restauração do backup falhou: $(tail -6 "$RAIZ/restaurar-backup.log")"; fi
BASE_DIR="$OPT2" PGPORT=55004 API_LOCAL=http://127.0.0.1:55005 python3 "$ARQ_PY" --pasta "$OPT/backups/arquivos" >"$RAIZ/arq-backup.log" 2>&1 && ok "arquivos do backup reenviados: $(tail -1 "$RAIZ/arq-backup.log")" || ruim "arquivos do backup: $(tail -3 "$RAIZ/arq-backup.log")"
P() { PGPORT=55004 psql -X -qAt -c "$1"; }
[ "$(P "SELECT count(*) FROM public.transactions")|$(P "SELECT count(*) FROM auth.users WHERE encrypted_password LIKE '\$2a\$10\$hash%'")|$(P "SELECT count(*) FROM cron.job")|$(P "SELECT count(*) FROM public.products WHERE image_url LIKE 'https://api.exemplo-loja.com.br/%'")" = "25|2|7|1" ] \
  && ok "servidor restaurado do backup: vendas, contas, tarefas e endereços no lugar" || ruim "servidor restaurado do backup difere do esperado"

echo
[ "$FALHAS" -eq 0 ] && echo "SIMULAÇÃO OK" || { echo "SIMULAÇÃO COM $FALHAS FALHA(S)" >&2; exit 1; }
