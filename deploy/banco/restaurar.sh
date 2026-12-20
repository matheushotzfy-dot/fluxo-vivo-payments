#!/usr/bin/env bash
# Traz o banco exportado do Lovable para o Supabase deste servidor.
#   sudo bash deploy/banco/restaurar.sh [caminho/do/arquivo.backup]
#   sudo bash deploy/banco/restaurar.sh --so-ajustes     (só refaz a etapa 4; serve depois de trocar de domínio)
# Sem o caminho, usa o arquivo .backup mais novo de /opt/coinpag/importacao.
#
# Em quatro etapas, parando no primeiro problema:
#   1. Rascunho: restaura a exportação INTEIRA num banco à parte ("lovable_export"), só para consulta.
#   2. Banco novo: leva as contas de login (com as mesmas senhas) e tudo o que é da aplicação
#      (esquemas public e app_private, políticas dos arquivos, gatilhos do login).
#   3. Conferência: compara rascunho e banco novo item por item (dados, funções, políticas, permissões...).
#      Só segue se bater.
#   4. Ajustes do servidor novo: tarefas agendadas, endereços dos arquivos, limites de tempo.
#
# O banco novo precisa estar vazio (recém-instalado). Para repetir, use recomecar-do-zero.sh.
# Nada aqui fala com o Lovable: a produção de hoje não é tocada.
. "$(dirname "$0")/../servidor/comum.sh"
AQUI="$(cd "$(dirname "$0")" && pwd)"
usar_banco

RASCUNHO="${RASCUNHO:-lovable_export}"
TRAB="${TRAB:-$BASE_DIR/importacao/trabalho}"
MARCA="coinpag: papel temporario da importacao"
SO_AJUSTES=0
if [ "${1:-}" = "--so-ajustes" ]; then SO_AJUSTES=1; shift; fi
ARQ="${1:-}"
if [ "$SO_AJUSTES" -eq 1 ]; then ARQ="-"; fi
if [ -z "$ARQ" ]; then ARQ="$(ls -1t "$BASE_DIR"/importacao/*.backup 2>/dev/null | head -1 || true)"; fi
[ "$SO_AJUSTES" -eq 1 ] || { [ -n "$ARQ" ] && [ -f "$ARQ" ]; } || falha "não achei o arquivo da exportação. Coloque o .backup em $BASE_DIR/importacao ou passe o caminho."
mkdir -p "$TRAB"; chmod 700 "$TRAB"

sql() { psql -X -v ON_ERROR_STOP=1 -qAt "$@"; }

ajustes() {
  local CRON_SECRET API_DOMAIN SITE_DOMAIN
  CRON_SECRET="$(ler_env CRON_SECRET "$SUPA/.env.functions")"
  [ "${#CRON_SECRET}" -ge 32 ] || falha "CRON_SECRET não está em $SUPA/.env.functions (ou é curto demais). Rode 02-instalar-supabase.sh."
  API_DOMAIN="$(ler_env API_DOMAIN)"; SITE_DOMAIN="$(ler_env SITE_DOMAIN)"
  [ -n "$API_DOMAIN" ] && [ -n "$SITE_DOMAIN" ] || falha "faltam API_DOMAIN ou SITE_DOMAIN em $SUPA/.env."
  # A senha vai pelo ambiente e o psql a lê com \getenv: não aparece na linha de comando nem em log.
  COINPAG_CRON_SECRET="$CRON_SECRET" PGOPTIONS="-c client_min_messages=notice" psql -X -v ON_ERROR_STOP=1 -q \
    -v funcoes_url="${FUNCOES_URL_INTERNA:-http://api-gw:8000/functions/v1}" \
    -v antigo_api="${ANTIGO_API:-https://glccldyjevnmoogakqxw.supabase.co}" -v novo_api="https://$API_DOMAIN" \
    -v antigo_site="${ANTIGO_SITE:-}" -v novo_site="https://$SITE_DOMAIN" \
    -f "$AQUI/pos-restauracao.sql" > "$TRAB/ajustes.bruto" 2>&1 \
    || { sed 's/^psql:[^ ]* //' "$TRAB/ajustes.bruto" | tail -8; falha "os ajustes do servidor novo não foram aplicados (nada ficou pela metade: é tudo ou nada)."; }
  sed -n 's/^psql:[^ ]* NOTICE:  /  /p' "$TRAB/ajustes.bruto" | grep -v 'already exists' | tee -a "$TRAB/ajustes.log"
  rm -f "$TRAB/ajustes.bruto"
}

if [ "$SO_AJUSTES" -eq 1 ]; then
  echo "Reaplicando só os ajustes do servidor (tarefas agendadas, endereços, limites de tempo)"
  ajustes
  exit 0
fi

echo "Arquivo: $ARQ ($(du -h "$ARQ" | cut -f1))"

# ---------------------------------------------------------------- conferências antes de começar
PGR_VER="$(pg_restore --version | grep -oE '[0-9]+' | head -1)"
SRV_VER="$(sql -c "SELECT current_setting('server_version_num')::int / 10000")"
[ "$PGR_VER" -ge "$SRV_VER" ] || falha "o pg_restore instalado é da versão $PGR_VER e o banco é $SRV_VER. Rode 01-preparar-servidor.sh (instala o cliente 17)."
pg_restore -l "$ARQ" > "$TRAB/conteudo.lista" 2> "$TRAB/conteudo.erro" || falha "o pg_restore não conseguiu ler o arquivo: $(head -3 "$TRAB/conteudo.erro")"
ARQ_VER="$(grep -oE 'Dumped from database version: [0-9]+' "$TRAB/conteudo.lista" | grep -oE '[0-9]+$' || echo 0)"
[ "$ARQ_VER" -le "$SRV_VER" ] || falha "a exportação veio do PostgreSQL $ARQ_VER e este servidor roda o $SRV_VER (mais antigo). Não dá para restaurar para trás."

[ "$(sql -c "SELECT (to_regclass('auth.users') IS NOT NULL AND to_regclass('storage.objects') IS NOT NULL AND to_regclass('storage.buckets') IS NOT NULL)::int")" = "1" ] \
  || falha "o servidor novo ainda não criou as tabelas de login e de arquivos. Suba o Supabase e espere os serviços ficarem prontos."
OCUPADO="$(sql -c "SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','S')) + (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace LEFT JOIN pg_depend d ON d.objid = p.oid AND d.deptype = 'e' WHERE n.nspname = 'public' AND d.objid IS NULL) + (SELECT count(*) FROM auth.users) + (SELECT count(*) FROM pg_namespace WHERE nspname = 'app_private')")"
[ "$OCUPADO" = "0" ] || falha "o banco novo não está vazio (já tem tabelas, funções ou contas). Restaurar por cima misturaria as coisas. Para repetir a importação, rode deploy/banco/recomecar-do-zero.sh."
if [ "$(sql -c "SELECT count(*) FROM pg_database WHERE datname = '$RASCUNHO'")" != "0" ]; then
  echo "Apagando o rascunho da tentativa anterior ($RASCUNHO)"
  sql -c "DROP DATABASE \"$RASCUNHO\" WITH (FORCE)"
fi

# ---------------------------------------------------------------- papéis que só existem no Lovable
# A exportação dá permissões a papéis internos do Lovable. Se o papel não existir aqui, a permissão inteira
# daquele objeto falharia junto (inclusive a parte de anon/authenticated). Então eles são criados sem login,
# marcados, e removidos no fim por finalizar.sh.
pg_restore --schema-only -f "$TRAB/estrutura.sql" "$ARQ" 2> "$TRAB/estrutura.erro" || falha "não consegui ler a estrutura do arquivo: $(head -3 "$TRAB/estrutura.erro")"
python3 - "$TRAB/estrutura.sql" > "$TRAB/papeis.txt" <<'PY'
import re, sys
roles = set()
pat = re.compile(r'^(?:GRANT|REVOKE|ALTER DEFAULT PRIVILEGES|ALTER [A-Z ]+ .* OWNER TO)\b')
pick = re.compile(r'\b(?:TO|FROM|FOR ROLE)\s+("([^"]+)"|[a-z_][a-z0-9_$]*)(?=\s*(?:;|WITH GRANT OPTION|IN SCHEMA|GRANT|REVOKE|$))')
for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
    if not pat.match(line):
        continue
    for m in pick.finditer(line):
        name = m.group(2) or m.group(1)
        if name.lower() not in ("public", "current_user", "session_user", "current_role"):
            roles.add(name)
print("\n".join(sorted(roles)))
PY
rm -f "$TRAB/estrutura.sql"
CRIADOS=0
while IFS= read -r papel; do
  [ -n "$papel" ] || continue
  if [ "$(sql -v p="$papel" <<<"SELECT count(*) FROM pg_roles WHERE rolname = :'p'")" = "0" ]; then
    sql -v p="$papel" -v m="$MARCA" <<<"CREATE ROLE :\"p\" NOLOGIN; COMMENT ON ROLE :\"p\" IS :'m';"
    echo "  papel temporário criado: $papel"
    CRIADOS=$((CRIADOS + 1))
  fi
done < "$TRAB/papeis.txt"
echo "Papéis citados na exportação: $(grep -c . "$TRAB/papeis.txt" || true) ($CRIADOS não existiam aqui e foram criados sem login)"

# ---------------------------------------------------------------- 1. rascunho
echo
echo "1/4 Rascunho: restaurando a exportação inteira em \"$RASCUNHO\" (só para consulta e conferência)"
sql -c "CREATE DATABASE \"$RASCUNHO\""
python3 "$AQUI/filtrar_toc.py" --modo rascunho < "$TRAB/conteudo.lista" > "$TRAB/rascunho.lista"
# Erros aqui são esperados e não bloqueiam: o agendador (pg_cron) só existe no banco principal, então o que
# depende dele não entra no rascunho. O que decide é a conferência da etapa 3.
pg_restore -d "$RASCUNHO" -L "$TRAB/rascunho.lista" "$ARQ" > "$TRAB/rascunho.log" 2>&1 || true
echo "  $(grep -c 'pg_restore: error:' "$TRAB/rascunho.log" || true) avisos no rascunho (detalhes em $TRAB/rascunho.log)"
for t in auth.users auth.identities storage.buckets storage.objects; do
  [ "$(PGDATABASE="$RASCUNHO" sql -c "SELECT (to_regclass('$t') IS NOT NULL)::int")" = "1" ] || falha "o rascunho ficou sem a tabela $t. Veja $TRAB/rascunho.log."
done
[ "$(PGDATABASE="$RASCUNHO" sql -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'")" -gt 0 ] || falha "o rascunho ficou sem as tabelas da aplicação. Veja $TRAB/rascunho.log."

# ---------------------------------------------------------------- 2. banco novo
echo
echo "2/4 Banco novo"

# Copia uma tabela do rascunho para o banco novo usando só as colunas que existem dos dois lados e que não são
# calculadas (o serviço do servidor novo pode ter colunas a mais ou a menos que o do Lovable).
copiar_tabela() {
  local tabela="$1" colunas
  colunas="$(sql -v t="$tabela" <<<"SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) FROM pg_attribute WHERE attrelid = :'t'::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''")"
  local origem
  origem="$(PGDATABASE="$RASCUNHO" sql -v t="$tabela" <<<"SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) FROM pg_attribute WHERE attrelid = :'t'::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''")"
  local comuns
  comuns="$(python3 -c 'import sys; a=[c.strip() for c in sys.argv[1].split(",")]; b={c.strip() for c in sys.argv[2].split(",")}; print(", ".join(c for c in a if c in b))' "$origem" "$colunas")"
  [ -n "$comuns" ] || falha "não achei colunas em comum para $tabela."
  local so_la
  so_la="$(python3 -c 'import sys; a=[c.strip() for c in sys.argv[1].split(",")]; b={c.strip() for c in sys.argv[2].split(",")}; print(", ".join(c for c in a if c not in b))' "$origem" "$colunas")"
  [ -z "$so_la" ] || echo "  aviso: $tabela tem colunas só na exportação (não copiadas): $so_la"
  PGDATABASE="$RASCUNHO" psql -X -v ON_ERROR_STOP=1 -q -c "COPY (SELECT $comuns FROM $tabela) TO STDOUT" \
    | psql -X -v ON_ERROR_STOP=1 -q -c "COPY $tabela ($comuns) FROM STDIN"
  echo "  $tabela: $(sql -c "SELECT count(*) FROM $tabela") linhas"
}

echo "  contas de login (as senhas continuam as mesmas; quem estava logado entra de novo)"
copiar_tabela auth.users
copiar_tabela auth.identities

echo "  estrutura e dados da aplicação"
python3 "$AQUI/filtrar_toc.py" --modo destino < "$TRAB/conteudo.lista" > "$TRAB/destino.lista"
pg_restore -d "$PGDATABASE" -L "$TRAB/destino.lista" "$ARQ" > "$TRAB/destino.log" 2>&1 || true
ERROS="$(grep -c 'pg_restore: error:' "$TRAB/destino.log" || true)"
if [ "$ERROS" != "0" ]; then
  echo
  echo "  $ERROS erro(s) ao restaurar no banco novo:"
  grep -A3 'pg_restore: error:' "$TRAB/destino.log" | head -60
  falha "a restauração no banco novo teve erros (log completo em $TRAB/destino.log). Nada mais foi feito. Me mande esse log; depois de corrigir, rode recomecar-do-zero.sh e tente de novo."
fi

echo "  buckets de arquivos (os arquivos entram depois, por deploy/arquivos/enviar-arquivos.py)"
copiar_tabela storage.buckets

# ---------------------------------------------------------------- 3. conferência
echo
echo "3/4 Conferência"
bash "$AQUI/conferir.sh" || falha "o banco novo não ficou igual à exportação. As diferenças estão acima e em $TRAB/conferencia.diff. Nada mais foi feito."

# ---------------------------------------------------------------- 4. ajustes do servidor novo
echo
echo "4/4 Ajustes do servidor novo"
: > "$TRAB/ajustes.log"
ajustes

echo
echo "Banco restaurado e conferido."
echo "O rascunho (\"$RASCUNHO\") continua no servidor para o envio dos arquivos e para consulta."
echo "Próximos passos: deploy/arquivos/enviar-arquivos.py, publicar-funcoes.sh, publicar-site.sh e, com tudo testado, deploy/banco/finalizar.sh."
