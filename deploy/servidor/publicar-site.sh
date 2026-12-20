#!/usr/bin/env bash
# Gera o site com os endereços deste servidor e publica na pasta que o Caddy serve.
#   sudo bash deploy/servidor/publicar-site.sh
# O build roda dentro de um contêiner do Node (o servidor não precisa ter Node instalado).
. "$(dirname "$0")/comum.sh"

SITE_DOMAIN="$(ler_env SITE_DOMAIN)"; API_DOMAIN="$(ler_env API_DOMAIN)"; ANON_KEY="$(ler_env ANON_KEY)"
[ -n "$SITE_DOMAIN" ] && [ -n "$API_DOMAIN" ] && [ -n "$ANON_KEY" ] || falha "faltam SITE_DOMAIN, API_DOMAIN ou ANON_KEY em $SUPA/.env."
SITE_DIR="$(ler_env SITE_DIR)"; SITE_DIR="${SITE_DIR:-$BASE_DIR/site}"
NODE_IMAGE="${NODE_IMAGE:-node:22-bookworm-slim}"

echo "Gerando o site para https://$SITE_DOMAIN (API em https://$API_DOMAIN)"
SAIDA="$(mktemp -d)"; trap 'rm -rf "${SAIDA:?}"' EXIT
# A chave que vai no site é a pública (anon): ela já é feita para ficar no navegador.
docker run --rm \
  -v "$REPO":/app -v "$SAIDA":/saida -w /app \
  -e VITE_SUPABASE_URL="https://$API_DOMAIN" \
  -e VITE_SUPABASE_PUBLISHABLE_KEY="$ANON_KEY" \
  -e VITE_SUPABASE_PROJECT_ID="coinpag" \
  -e VITE_SITE_URL="https://$SITE_DOMAIN" \
  "$NODE_IMAGE" sh -c 'npm ci --no-audit --no-fund && npx vite build --outDir /saida --emptyOutDir'

[ -f "$SAIDA/index.html" ] || falha "o build não gerou index.html."
grep -q "https://$API_DOMAIN" "$SAIDA/index.html" || falha "o index.html gerado não aponta para https://$API_DOMAIN."
if grep -rqE 'supabase\.co|lovable\.(app|dev)' "$SAIDA/index.html"; then falha "o index.html gerado ainda cita endereços do Lovable."; fi

mkdir -p "$SITE_DIR"
# Os arquivos com hash no nome (assets/) da versão anterior ficam mais 14 dias: quem está com o site aberto não
# quebra no meio. O resto é trocado pelo da versão nova.
python3 - "$SAIDA" "$SITE_DIR" <<'PY'
import os, shutil, sys, time
novo, site = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(site, "assets"), exist_ok=True)
shutil.copytree(os.path.join(novo, "assets"), os.path.join(site, "assets"), dirs_exist_ok=True)
for nome in os.listdir(site):
    if nome == "assets":
        continue
    alvo = os.path.join(site, nome)
    shutil.rmtree(alvo) if os.path.isdir(alvo) and not os.path.islink(alvo) else os.unlink(alvo)
for nome in os.listdir(novo):
    if nome == "assets":
        continue
    de, para = os.path.join(novo, nome), os.path.join(site, nome)
    shutil.copytree(de, para) if os.path.isdir(de) else shutil.copy2(de, para)
atuais = {os.path.relpath(os.path.join(r, f), os.path.join(novo, "assets")) for r, _d, fs in os.walk(os.path.join(novo, "assets")) for f in fs}
limite = time.time() - 14 * 86400
for r, _d, fs in os.walk(os.path.join(site, "assets")):
    for f in fs:
        caminho = os.path.join(r, f)
        if os.path.relpath(caminho, os.path.join(site, "assets")) not in atuais and os.path.getmtime(caminho) < limite:
            os.unlink(caminho)
PY
echo "Site publicado em $SITE_DIR ($(find "$SITE_DIR" -type f | wc -l) arquivos). Não precisa reiniciar nada."
