#!/usr/bin/env bash
# Aplica um arquivo de supabase/migrations no banco deste servidor (o que antes era feito pelo Lovable).
#   sudo bash deploy/banco/aplicar-migration.sh supabase/migrations/AAAAMMDDHHMMSS_nome.sql
# Roda o arquivo inteiro numa transação só, como o papel "postgres" (o dono dos objetos da aplicação):
# ou entra tudo, ou não entra nada. Depois avisa a API para reler a estrutura.
# Faça um backup antes de mudanças grandes (deploy/servidor/backup.sh).
. "$(dirname "$0")/../servidor/comum.sh"
usar_banco
ARQ="${1:-}"
[ -n "$ARQ" ] && [ -f "$ARQ" ] || falha "passe o caminho do arquivo .sql da migration."
if grep -qiE '^\s*(BEGIN|COMMIT|ROLLBACK)\s*;' "$ARQ"; then
  falha "o arquivo tem BEGIN/COMMIT próprios. Tire-os: este script já roda tudo numa transação só."
fi
echo "Aplicando $(basename "$ARQ")"
psql -X -q -v ON_ERROR_STOP=1 -1 -c "SET ROLE postgres" -c "SET lock_timeout = '8s'" -f "$ARQ" \
  || falha "a migration falhou e NADA dela foi aplicado (transação desfeita)."
psql -X -q -c "NOTIFY pgrst, 'reload schema'"
echo "Aplicada."
