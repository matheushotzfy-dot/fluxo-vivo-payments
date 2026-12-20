#!/usr/bin/env bash
# Copia as funções do repositório (supabase/functions) para o Supabase do servidor e reinicia o serviço delas.
#   sudo bash deploy/servidor/publicar-funcoes.sh
# Rode depois de instalar e sempre que as funções mudarem no repositório (git pull antes).
. "$(dirname "$0")/comum.sh"

ORIGEM="$REPO/supabase/functions"
DESTINO="$SUPA/volumes/functions"
[ -d "$ORIGEM/_shared" ] || falha "não achei as funções em $ORIGEM."
[ -f "$DESTINO/main/index.ts" ] || falha "não achei o roteador oficial em $DESTINO/main. A instalação do Supabase está completa?"

# "main" é o roteador oficial do Supabase e "deno.jsonc" o mapa de imports dele: ficam como vieram.
# Função que saiu do repositório sai do servidor também; arquivos de teste não vão.
python3 - "$ORIGEM" "$DESTINO" <<'PY'
import os, shutil, sys
origem, destino = sys.argv[1], sys.argv[2]
OFICIAL = {"main"}
ignorar = shutil.ignore_patterns("*.test.ts", "*_test.ts")
novas = sorted(d for d in os.listdir(origem) if os.path.isdir(os.path.join(origem, d)) and d not in OFICIAL)
for nome in sorted(os.listdir(destino)):
    alvo = os.path.join(destino, nome)
    if os.path.isdir(alvo) and nome not in OFICIAL:
        shutil.rmtree(alvo)
for nome in novas:
    shutil.copytree(os.path.join(origem, nome), os.path.join(destino, nome), ignore=ignorar)
PY

TOTAL=$(find "$DESTINO" -mindepth 2 -maxdepth 2 -name index.ts -not -path "$DESTINO/main/*" | wc -l)
echo "$TOTAL funções em $DESTINO"

cd "$SUPA"
docker compose up -d --force-recreate --wait functions
echo "Serviço de funções reiniciado. A primeira chamada de cada função demora mais (baixa as dependências)."
