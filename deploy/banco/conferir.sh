#!/usr/bin/env bash
# Compara o banco novo com o rascunho da exportação, item por item. Só leitura.
#   sudo bash deploy/banco/conferir.sh
# Sai com erro se alguma coisa que precisa bater não bateu.
. "$(dirname "$0")/../servidor/comum.sh"
AQUI="$(cd "$(dirname "$0")" && pwd)"
usar_banco
RASCUNHO="${RASCUNHO:-lovable_export}"
TRAB="${TRAB:-$BASE_DIR/importacao/trabalho}"
mkdir -p "$TRAB"

[ "$(psql -X -qAt -c "SELECT count(*) FROM pg_database WHERE datname = '$RASCUNHO'")" = "1" ] \
  || falha "o rascunho \"$RASCUNHO\" não existe mais (já rodou o finalizar.sh?). Sem ele não há com o que comparar."
retrato() { # banco arquivo
  PGDATABASE="$1" psql -X -v ON_ERROR_STOP=1 -q -f "$AQUI/conferir.sql" > "$2.bruto" 2> "$2.erro" \
    || falha "a consulta de conferência não rodou no banco $1: $(head -3 "$2.erro")"
  LC_ALL=C sort "$2.bruto" > "$2"; rm -f "$2.bruto" "$2.erro"
}
retrato "$RASCUNHO" "$TRAB/retrato-exportacao.txt"
retrato "$PGDATABASE" "$TRAB/retrato-novo.txt"

resumo() { grep '^= ' "$1" | cut -d' ' -f2 | sort | uniq -c | awk '{printf "%s %s, ", $1, $2}' | sed 's/, $//'; }
echo "  exportação: $(resumo "$TRAB/retrato-exportacao.txt")"
echo "  banco novo: $(resumo "$TRAB/retrato-novo.txt")"

# Depois dos ajustes (etapa 4 do restaurar.sh) algumas tabelas tiveram endereços trocados de propósito:
# o conteúdo delas deixa de bater com a exportação, e isso é esperado.
TROCADAS=""
if [ -s "$TRAB/ajustes.log" ]; then
  TROCADAS="$(sed -n 's/^ *endereço trocado: \([a-z_0-9]*\)\..*/\1/p' "$TRAB/ajustes.log" | sort -u | tr '\n' ' ')"
fi
sem_trocadas() {
  if [ -z "$TROCADAS" ]; then cat; return; fi
  local padrao; padrao="^= dados public\.($(echo $TROCADAS | tr ' ' '|'))$(printf '\t')"
  grep -Ev "$padrao" || true
}
[ -z "$TROCADAS" ] || echo "  endereços já trocados de propósito nestas tabelas (não entram na comparação de conteúdo): $TROCADAS"

diff <(grep '^= ' "$TRAB/retrato-exportacao.txt" | sem_trocadas) <(grep '^= ' "$TRAB/retrato-novo.txt" | sem_trocadas) > "$TRAB/conferencia.diff" || true
diff <(grep '^~ ' "$TRAB/retrato-exportacao.txt") <(grep '^~ ' "$TRAB/retrato-novo.txt") > "$TRAB/conferencia-informativa.diff" || true

if [ -s "$TRAB/conferencia-informativa.diff" ]; then
  echo "  diferenças informativas (não bloqueiam; versão de extensão e permissões padrão do servidor): $(grep -c '^[<>]' "$TRAB/conferencia-informativa.diff") linhas em $TRAB/conferencia-informativa.diff"
fi
if [ -s "$TRAB/conferencia.diff" ]; then
  N="$(grep -c '^[<>]' "$TRAB/conferencia.diff")"
  echo "  DIFERENTE em $N linha(s). \"<\" é a exportação, \">\" é o banco novo:"
  grep '^[<>]' "$TRAB/conferencia.diff" | cut -c1-220 | head -40
  exit 1
fi
[ "$(grep -c '^= dados ' "$TRAB/retrato-novo.txt")" -gt 0 ] || { echo "  nada para comparar: o banco novo está vazio." >&2; exit 1; }
echo "  tudo igual: $(grep -c '^= ' "$TRAB/retrato-novo.txt") itens conferidos."
