#!/usr/bin/env bash
# Limpeza final, depois que a virada deu certo e você não precisa mais do rascunho:
# apaga o banco de rascunho ("lovable_export") e os papéis temporários criados para a importação.
#   sudo bash deploy/banco/finalizar.sh
# Não mexe nos dados da aplicação.
. "$(dirname "$0")/../servidor/comum.sh"
usar_banco
RASCUNHO="${RASCUNHO:-lovable_export}"
MARCA="coinpag: papel temporario da importacao"
sql() { psql -X -v ON_ERROR_STOP=1 -qAt "$@"; }

PAPEIS="$(sql -v m="$MARCA" <<<"SELECT r.rolname FROM pg_roles r JOIN pg_shdescription d ON d.objoid = r.oid AND d.classoid = 'pg_authid'::regclass WHERE d.description = :'m' ORDER BY 1")"
TEM_RASCUNHO="$(sql -c "SELECT count(*) FROM pg_database WHERE datname = '$RASCUNHO'")"
if [ -z "$PAPEIS" ] && [ "$TEM_RASCUNHO" = "0" ]; then echo "Nada para limpar."; exit 0; fi

echo "Vai apagar:"
[ "$TEM_RASCUNHO" = "0" ] || echo "  o banco de rascunho \"$RASCUNHO\" (a cópia da exportação; os dados de verdade estão no banco principal)"
[ -z "$PAPEIS" ] || echo "  os papéis temporários: $(echo $PAPEIS)"
if [ "${1:-}" != "--sim" ]; then
  printf "Confirma? Digite SIM: "; read -r resposta
  [ "$resposta" = "SIM" ] || { echo "Cancelado."; exit 1; }
fi

[ "$TEM_RASCUNHO" = "0" ] || sql -c "DROP DATABASE \"$RASCUNHO\" WITH (FORCE)"
for papel in $PAPEIS; do
  # Tira as permissões que o papel recebeu neste banco e remove o papel. Ele nunca teve login nem é dono de nada.
  DONO="$(sql -v p="$papel" <<<"SELECT (SELECT count(*) FROM pg_class WHERE relowner = :'p'::regrole) + (SELECT count(*) FROM pg_proc WHERE proowner = :'p'::regrole)")"
  [ "$DONO" = "0" ] || falha "o papel $papel é dono de $DONO objeto(s) no banco. Não removi nada dele; me avise."
  sql -v p="$papel" <<<"DROP OWNED BY :\"p\"; DROP ROLE :\"p\";"
  echo "  removido: $papel"
done
echo "Limpeza concluída."
