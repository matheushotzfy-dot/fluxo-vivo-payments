#!/usr/bin/env bash
# Instala (ou atualiza a configuração de) o Supabase self-hosted da CoinPag neste servidor.
#   sudo bash deploy/servidor/02-instalar-supabase.sh
#
# Precisa de deploy/servidor/coinpag.env preenchido (copie de coinpag.env.exemplo).
#
# Primeira vez: baixa a pasta docker/ oficial do Supabase na versão fixada, sorteia todas as senhas e chaves
# no próprio servidor (ninguém precisa digitar nem ver), aplica os ajustes da CoinPag e sobe tudo.
# Rodando de novo: NÃO sorteia nada outra vez; só reaplica domínios, SMTP, o compose da CoinPag, o Caddy e
# os modelos de e-mail, e recria os contêineres que mudaram.
set -euo pipefail

SUPABASE_TAG="${SUPABASE_TAG:-self-hosted/v0.8.6}"
HERE="$(cd "$(dirname "$0")" && pwd)"
CONF="${COINPAG_ENV:-$HERE/coinpag.env}"

[ "$(id -u)" -eq 0 ] || { echo "Rode como root (sudo)." >&2; exit 1; }
[ -f "$CONF" ] || { echo "Falta $CONF. Copie coinpag.env.exemplo para coinpag.env e preencha." >&2; exit 1; }

# Lê NOME=valor sem executar o arquivo (uma senha com $ ou espaço não vira comando).
conf() { grep -E "^$1=" "$CONF" | tail -1 | cut -d= -f2- | tr -d '\r' || true; }
SITE_DOMAIN="$(conf SITE_DOMAIN)"; API_DOMAIN="$(conf API_DOMAIN)"; ACME_EMAIL="$(conf ACME_EMAIL)"
SITE_WWW="$(conf SITE_WWW)"; BASE_DIR="$(conf BASE_DIR)"; BASE_DIR="${BASE_DIR:-/opt/coinpag}"
SMTP_HOST="$(conf SMTP_HOST)"; SMTP_PORT="$(conf SMTP_PORT)"; SMTP_USER="$(conf SMTP_USER)"; SMTP_PASS="$(conf SMTP_PASS)"
SMTP_ADMIN_EMAIL="$(conf SMTP_ADMIN_EMAIL)"; SMTP_SENDER_NAME="$(conf SMTP_SENDER_NAME)"

dominio_ok() { printf '%s' "$1" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'; }
dominio_ok "$SITE_DOMAIN" || { echo "SITE_DOMAIN inválido: '$SITE_DOMAIN' (use só o domínio, sem https:// e sem barra)." >&2; exit 1; }
dominio_ok "$API_DOMAIN" || { echo "API_DOMAIN inválido: '$API_DOMAIN'." >&2; exit 1; }
case "$SITE_DOMAIN$API_DOMAIN" in *seudominio.com.br*) echo "Troque seudominio.com.br pelos seus domínios em $CONF." >&2; exit 1 ;; esac
[ "$SITE_DOMAIN" != "$API_DOMAIN" ] || { echo "Site e API precisam de endereços diferentes (ex.: api.$SITE_DOMAIN)." >&2; exit 1; }
printf '%s' "$ACME_EMAIL" | grep -Eq '^[^@ ]+@[^@ ]+\.[^@ ]+$' || { echo "ACME_EMAIL inválido." >&2; exit 1; }
SEM_SMTP=0
if [ -z "$SMTP_HOST" ] || [ -z "$SMTP_USER" ] || [ -z "$SMTP_PASS" ]; then SEM_SMTP=1; fi

SUPA="$BASE_DIR/supabase"
mkdir -p "$BASE_DIR"/{site,importacao/arquivos,backups}
chmod 700 "$BASE_DIR/importacao" "$BASE_DIR/backups"

PRIMEIRA=0
if [ ! -f "$SUPA/docker-compose.yml" ]; then
  echo "Baixando a pasta docker/ oficial do Supabase ($SUPABASE_TAG)"
  TMP="$(mktemp -d)"; trap 'rm -rf "${TMP:?}"' EXIT
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$SUPABASE_TAG" --filter=blob:none --sparse https://github.com/supabase/supabase "$TMP/supabase"
  git -C "$TMP/supabase" sparse-checkout set docker
  mkdir -p "$SUPA"
  # -n: não passa por cima de um .env que você tenha trazido de um backup.
  cp -an "$TMP/supabase/docker/." "$SUPA/"
  printf '%s\n' "$SUPABASE_TAG" > "$SUPA/.supabase-version"
fi
cd "$SUPA"
if [ ! -f .env ]; then
  PRIMEIRA=1
  cp .env.example .env
  chmod 600 .env
  echo "Sorteando senhas e chaves (ficam só em $SUPA/.env)"
  sh utils/generate-keys.sh --update-env >/dev/null
  sh utils/add-new-auth-keys.sh --update-env >/dev/null
  rm -f .env.old docker-compose.yml.old
else
  grep -q '^JWT_SECRET=.\{20,\}' .env || { echo "O $SUPA/.env existente não tem JWT_SECRET. Não vou sortear chaves por cima; confira o arquivo." >&2; exit 1; }
fi
# Com o par de chaves novo no .env, os serviços precisam das linhas que o instalador oficial descomenta
# (vale também para um .env trazido de backup numa pasta recém-baixada).
if grep -q '^JWT_KEYS=.\+' .env; then
  sed -i -e '/^[ ]*#GOTRUE_JWT_KEYS:/ s/#//' -e '/^[ ]*#API_JWT_JWKS:/ s/#//' -e '/^[ ]*#JWT_JWKS:/ s/#//' -e '/^[ ]*#SUPABASE_JWKS:/ s/#//' docker-compose.yml
fi

# Grava NOME=valor no .env do compose. Valor com caractere especial vai entre aspas simples (o compose não
# interpreta nada dentro delas).
set_env() {
  python3 - "$SUPA/.env" "$1" "$2" <<'PY'
import re, sys
path, key, value = sys.argv[1], sys.argv[2], sys.argv[3]
if "\n" in value or "'" in value:
    sys.exit(f"O valor de {key} não pode ter quebra de linha nem aspas simples.")
text = value if re.fullmatch(r"[A-Za-z0-9_@%+=:,./*-]*", value) else "'" + value + "'"
lines = open(path, encoding="utf-8").read().split("\n")
out, done = [], False
for line in lines:
    if re.match(rf"^{re.escape(key)}=", line):
        if not done:
            out.append(f"{key}={text}"); done = True
    else:
        out.append(line)
if not done:
    if out and out[-1] == "": out.insert(len(out) - 1, f"{key}={text}")
    else: out.append(f"{key}={text}")
open(path, "w", encoding="utf-8").write("\n".join(out))
PY
}

echo "Aplicando domínios e ajustes"
set_env COMPOSE_FILE "docker-compose.yml:docker-compose.coinpag.yml"
set_env SUPABASE_PUBLIC_URL "https://$API_DOMAIN"
set_env API_EXTERNAL_URL "https://$API_DOMAIN/auth/v1"
set_env SITE_URL "https://$SITE_DOMAIN"
REDIRECTS="https://$SITE_DOMAIN/**"
[ "$SITE_WWW" = "sim" ] && REDIRECTS="$REDIRECTS,https://www.$SITE_DOMAIN/**"
set_env ADDITIONAL_REDIRECT_URLS "$REDIRECTS"
set_env SITE_DOMAIN "$SITE_DOMAIN"
set_env API_DOMAIN "$API_DOMAIN"
set_env ACME_EMAIL "$ACME_EMAIL"
ORIGENS="https://$SITE_DOMAIN"
[ "$SITE_WWW" = "sim" ] && ORIGENS="$ORIGENS,https://www.$SITE_DOMAIN"
set_env SITE_ORIGINS "$ORIGENS"
set_env SITE_DIR "$BASE_DIR/site"
# O cadastro continua pedindo confirmação de e-mail no serviço de login; quando a plataforma está com a
# confirmação desligada, quem confirma é a função secure-signup (como hoje).
set_env ENABLE_EMAIL_SIGNUP "true"
set_env ENABLE_EMAIL_AUTOCONFIRM "false"
set_env ENABLE_PHONE_SIGNUP "false"
set_env ENABLE_ANONYMOUS_USERS "false"
set_env DISABLE_SIGNUP "false"
set_env JWT_EXPIRY "3600"
# As funções conferem quem chama dentro do código (igual à produção de hoje); o gateway não exige token.
set_env FUNCTIONS_VERIFY_JWT "false"
set_env OPENAI_API_KEY ""
set_env STUDIO_DEFAULT_ORGANIZATION "CoinPag"
set_env STUDIO_DEFAULT_PROJECT "CoinPag"
set_env POOLER_TENANT_ID "coinpag"
if [ "$SEM_SMTP" -eq 0 ]; then
  set_env SMTP_HOST "$SMTP_HOST"
  set_env SMTP_PORT "${SMTP_PORT:-587}"
  set_env SMTP_USER "$SMTP_USER"
  set_env SMTP_PASS "$SMTP_PASS"
  set_env SMTP_ADMIN_EMAIL "${SMTP_ADMIN_EMAIL:-nao-responda@$SITE_DOMAIN}"
  set_env SMTP_SENDER_NAME "${SMTP_SENDER_NAME:-CoinPag}"
fi

echo "Copiando o compose da CoinPag, o Caddy e os modelos de e-mail"
cp "$HERE/docker-compose.coinpag.yml" "$SUPA/docker-compose.coinpag.yml"
mkdir -p "$SUPA/volumes/proxy/coinpag/emails"
cp "$HERE/emails/"*.html "$SUPA/volumes/proxy/coinpag/emails/"
if [ "$SITE_WWW" = "sim" ]; then sed 's/^#WWW# //' "$HERE/Caddyfile" > "$SUPA/volumes/proxy/coinpag/Caddyfile"
else grep -v '^#WWW#' "$HERE/Caddyfile" > "$SUPA/volumes/proxy/coinpag/Caddyfile"; fi

# Segredos das funções: criados uma vez. CRON_SECRET e API_KEY_PEPPER são sorteados aqui, novos.
if [ ! -f "$SUPA/.env.functions" ]; then
  umask 077
  sed -e "s|^CRON_SECRET=.*|CRON_SECRET=$(openssl rand -hex 32)|" \
      -e "s|^API_KEY_PEPPER=.*|API_KEY_PEPPER=$(openssl rand -hex 32)|" \
      "$HERE/funcoes.env.exemplo" | grep -v '^#' | grep -v '^$' > "$SUPA/.env.functions"
  umask 022
fi
chmod 600 "$SUPA/.env" "$SUPA/.env.functions"

# Enquanto o site não foi publicado, o Caddy precisa de uma pasta com alguma coisa dentro.
if [ ! -f "$BASE_DIR/site/index.html" ]; then
  printf '<!doctype html><meta charset="utf-8"><title>Em instalação</title><p>Servidor no ar. O site ainda não foi publicado.</p>\n' > "$BASE_DIR/site/index.html"
fi

echo "Conferindo a configuração"
docker compose config --quiet

echo "Subindo os serviços (a primeira vez baixa as imagens e pode levar alguns minutos)"
docker compose pull --quiet
docker compose up -d --wait --remove-orphans

echo
echo "Supabase no ar em $SUPA"
echo "  API:    https://$API_DOMAIN   (o certificado sai sozinho quando o DNS já aponta para este servidor)"
echo "  Site:   https://$SITE_DOMAIN  (publique com deploy/servidor/publicar-site.sh)"
echo "  Studio: só por túnel SSH. No seu computador: ssh -L 8000:127.0.0.1:8000 usuario@servidor"
echo "          e abra http://localhost:8000 (usuário e senha: DASHBOARD_USERNAME e DASHBOARD_PASSWORD em $SUPA/.env)"
[ "$SEM_SMTP" -eq 1 ] && echo "AVISO: SMTP não preenchido. Confirmação de e-mail, troca de senha e convite da equipe NÃO vão sair até preencher $CONF e rodar este script de novo."
[ "$PRIMEIRA" -eq 1 ] && echo "Guarde uma cópia de $SUPA/.env e $SUPA/.env.functions num lugar seguro (cofre de senhas). Sem eles um backup não volta."
echo "Próximos passos: publicar-funcoes.sh, depois deploy/banco/restaurar.sh (ver deploy/LEIA-ME.md)."
