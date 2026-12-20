#!/usr/bin/env bash
# Prepara um servidor novo (Ubuntu 22.04/24.04 ou Debian 12) para a CoinPag.
# Rode uma vez, como root:   sudo bash deploy/servidor/01-preparar-servidor.sh
#
# O que faz: atualiza o sistema, liga as atualizações de segurança automáticas, instala Docker, o cliente do
# PostgreSQL 17 (para restaurar a exportação do Lovable), firewall (só SSH, 80 e 443) e fail2ban, cria swap
# se o servidor tiver pouca memória e cria a pasta de instalação.
# Pode rodar de novo sem medo: cada passo confere antes de fazer.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Rode como root (sudo)." >&2; exit 1; }
. /etc/os-release
case "${ID:-}" in
  ubuntu|debian) ;;
  *) echo "Este script foi escrito para Ubuntu ou Debian (achei: ${ID:-desconhecido})." >&2; exit 1 ;;
esac

BASE_DIR="${BASE_DIR:-/opt/coinpag}"
export DEBIAN_FRONTEND=noninteractive

echo "1/7 Atualizando o sistema"
apt-get update -y
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg git jq openssl python3 ufw fail2ban unattended-upgrades

echo "2/7 Atualizações de segurança automáticas"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF

echo "3/7 Docker"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
# Os registros dos contêineres não podem encher o disco.
if [ ! -f /etc/docker/daemon.json ]; then
  cat > /etc/docker/daemon.json <<'CONF'
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
CONF
  systemctl restart docker
fi

echo "4/7 Cliente do PostgreSQL 17 (pg_restore e pg_dump)"
if ! command -v pg_restore >/dev/null 2>&1 || [ "$(pg_restore --version | grep -oE '[0-9]+' | head -1)" -lt 17 ]; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /etc/apt/keyrings/postgresql.asc
  echo "deb [signed-by=/etc/apt/keyrings/postgresql.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list
  apt-get update -y
  apt-get install -y postgresql-client-17
fi

echo "5/7 Firewall (SSH, 80 e 443)"
# Atenção: portas publicadas pelo Docker passam por fora do ufw. Por isso o compose da CoinPag publica o
# banco e o gateway só em 127.0.0.1; para a internet saem apenas 80 e 443 (Caddy).
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "6/7 fail2ban (bloqueia quem fica tentando senha no SSH)"
cat > /etc/fail2ban/jail.d/coinpag.conf <<'CONF'
[sshd]
enabled = true
maxretry = 5
findtime = 10m
bantime = 1h
CONF
systemctl enable --now fail2ban
systemctl restart fail2ban

echo "7/7 Memória de troca e pasta de instalação"
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$MEM_MB" -lt 7500 ] && ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "  swap de 4 GB criado (o servidor tem ${MEM_MB} MB de memória)"
fi
mkdir -p "$BASE_DIR"/{site,importacao/arquivos,backups}
chmod 700 "$BASE_DIR/importacao" "$BASE_DIR/backups"

echo
echo "Pronto. Memória: ${MEM_MB} MB. Disco livre em ${BASE_DIR}: $(df -h --output=avail "$BASE_DIR" | tail -1 | tr -d ' ')."
[ "$MEM_MB" -lt 3800 ] && echo "AVISO: o Supabase pede no mínimo 4 GB de memória (8 GB recomendados). Este servidor tem menos."
echo "Recomendado, por sua conta: entrar no servidor só com chave SSH e desligar o login por senha"
echo "(PasswordAuthentication no em /etc/ssh/sshd_config), depois de confirmar que a chave funciona."
echo "Próximo passo: preencher deploy/servidor/coinpag.env e rodar 02-instalar-supabase.sh."
