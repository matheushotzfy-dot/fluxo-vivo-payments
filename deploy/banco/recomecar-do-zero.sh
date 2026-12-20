#!/usr/bin/env bash
# APAGA o banco e os arquivos do Supabase deste servidor e sobe tudo vazio de novo, com as MESMAS chaves.
#   sudo bash deploy/banco/recomecar-do-zero.sh
# Serve para repetir a importação (ensaio, ou a virada de verdade depois do ensaio).
# NUNCA rode depois que o servidor estiver atendendo clientes: tudo o que foi gravado aqui se perde.
. "$(dirname "$0")/../servidor/comum.sh"
usar_banco

CONTAS="$(psql -X -qAt -c "SELECT count(*) FROM auth.users" 2>/dev/null || echo "?")"
VENDAS="$(psql -X -qAt -c "SELECT count(*) FROM public.transactions" 2>/dev/null || echo "0")"
echo "Este servidor tem hoje $CONTAS conta(s) de login e $VENDAS venda(s) gravadas."
echo "Vai APAGAR o banco inteiro e todos os arquivos enviados em $SUPA/volumes (db/data e storage)."
echo "As chaves e senhas do .env continuam as mesmas."
printf "Para confirmar, digite APAGAR TUDO: "; read -r resposta
[ "$resposta" = "APAGAR TUDO" ] || { echo "Cancelado. Nada foi apagado."; exit 1; }

cd "$SUPA"
docker compose down
[ -f "$SUPA/docker-compose.yml" ] || falha "não achei o Supabase em $SUPA."
rm -rf "${SUPA:?}/volumes/db/data"
find "${SUPA:?}/volumes/storage" -mindepth 1 -delete 2>/dev/null || true
docker compose up -d --wait
echo "Supabase vazio de novo. Pode rodar deploy/banco/restaurar.sh."
