# Trecho comum dos scripts do servidor (carregado com ". comum.sh"; não é para rodar sozinho).
set -euo pipefail

BASE_DIR="${BASE_DIR:-/opt/coinpag}"
SUPA="${SUPA:-$BASE_DIR/supabase}"
REPO="${REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"

falha() { echo "ERRO: $*" >&2; exit 1; }

[ -f "$SUPA/.env" ] || falha "não achei $SUPA/.env. Rode antes deploy/servidor/02-instalar-supabase.sh (ou defina BASE_DIR)."

# Lê um valor do .env do Supabase (ou de outro arquivo) sem executar o arquivo. Tira as aspas simples do set_env.
ler_env() {
  local arquivo="${2:-$SUPA/.env}" valor
  valor="$(grep -E "^$1=" "$arquivo" | tail -1 | cut -d= -f2- | tr -d '\r' || true)"
  case "$valor" in \'*\') valor="${valor#\'}"; valor="${valor%\'}" ;; esac
  printf '%s' "$valor"
}

# Conexão direta ao Postgres do servidor (porta publicada só em 127.0.0.1 pelo compose da CoinPag).
usar_banco() {
  export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-supabase_admin}"
  export PGDATABASE="${PGDATABASE:-postgres}"
  if [ -z "${PGPASSWORD:-}" ]; then PGPASSWORD="$(ler_env POSTGRES_PASSWORD)"; export PGPASSWORD; fi
  export PGCONNECT_TIMEOUT=10
}
