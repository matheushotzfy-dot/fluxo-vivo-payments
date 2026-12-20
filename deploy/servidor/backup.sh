#!/usr/bin/env bash
# Backup do servidor: banco, arquivos e (se houver senha de backup) as chaves.
#   sudo bash deploy/servidor/backup.sh              faz um backup agora
#   sudo bash deploy/servidor/backup.sh --instalar   agenda para rodar todo dia às 04:10 (systemd)
#
# Onde fica: /opt/coinpag/backups
#   banco_AAAA-MM-DD_HHMMSS.dump  o banco inteiro (formato do pg_restore); guarda os últimos 14
#   arquivos/                    espelho dos arquivos enviados (imagens, documentos, vídeos)
#   chaves_....tar.gpg           .env e .env.functions, só quando há senha de backup
#
# Configuração opcional em /opt/coinpag/backup.conf (NOME=valor):
#   BACKUP_MANTER=14                         quantos backups do banco guardar
#   BACKUP_SENHA_ARQUIVO=/root/.senha-backup arquivo com uma senha; com ela os backups do banco e as chaves são
#                                            criptografados (AES-256). Guarde a senha fora do servidor: sem ela
#                                            o backup não abre.
#   BACKUP_RCLONE_DESTINO=remoto:pasta       cópia para fora do servidor com o rclone (já configurado por você).
#
# Um backup que fica só no próprio servidor não protege contra perder o servidor. Configure a cópia para fora.
# Para restaurar: servidor novo com o mesmo .env, depois deploy/banco/restaurar.sh <arquivo.dump> e
# deploy/arquivos/enviar-arquivos.py --pasta <backups/arquivos> (o mesmo caminho da importação).
. "$(dirname "$0")/comum.sh"
AQUI="$(cd "$(dirname "$0")" && pwd)"

if [ "${1:-}" = "--instalar" ]; then
  cat > /etc/systemd/system/coinpag-backup.service <<UNIT
[Unit]
Description=Backup da CoinPag (banco e arquivos)
After=docker.service

[Service]
Type=oneshot
Environment=BASE_DIR=$BASE_DIR
ExecStart=/usr/bin/env bash $AQUI/backup.sh
Nice=10
UNIT
  cat > /etc/systemd/system/coinpag-backup.timer <<'UNIT'
[Unit]
Description=Backup diário da CoinPag

[Timer]
OnCalendar=*-*-* 04:10:00
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now coinpag-backup.timer
  echo "Backup diário agendado. Próxima execução:"
  systemctl list-timers coinpag-backup.timer --no-pager | sed -n '2p'
  echo "Para ver o resultado do último: journalctl -u coinpag-backup.service -n 30 --no-pager"
  exit 0
fi

usar_banco
DEST="$BASE_DIR/backups"
CONF="$BASE_DIR/backup.conf"
MANTER="$( [ -f "$CONF" ] && ler_env BACKUP_MANTER "$CONF" || true )"; MANTER="${MANTER:-14}"
SENHA_ARQ="$( [ -f "$CONF" ] && ler_env BACKUP_SENHA_ARQUIVO "$CONF" || true )"
RCLONE="$( [ -f "$CONF" ] && ler_env BACKUP_RCLONE_DESTINO "$CONF" || true )"
case "$MANTER" in ''|*[!0-9]*) falha "BACKUP_MANTER precisa ser um número." ;; esac
[ "$MANTER" -ge 2 ] || falha "BACKUP_MANTER precisa ser pelo menos 2."
mkdir -p "$DEST/arquivos"; chmod 700 "$DEST"
QUANDO="$(date +%F_%H%M%S)"
DUMP="$DEST/banco_$QUANDO.dump"

echo "Banco"
# Os dois históricos de execução ficam de fora: só fazem volume e são recriados sozinhos.
pg_dump -Fc --exclude-table-data='net._http_response' --exclude-table-data='cron.job_run_details' -f "$DUMP.parcial" "$PGDATABASE"
pg_restore -l "$DUMP.parcial" > /dev/null || falha "o backup do banco saiu ilegível; o arquivo parcial ficou em $DUMP.parcial."
mv "$DUMP.parcial" "$DUMP"
echo "  $(du -h "$DUMP" | cut -f1) em $DUMP"

echo "Arquivos"
python3 "$AQUI/../arquivos/enviar-arquivos.py" --espelhar "$DEST/arquivos" | sed 's/^/  /'

if [ -n "$SENHA_ARQ" ]; then
  [ -s "$SENHA_ARQ" ] || falha "BACKUP_SENHA_ARQUIVO aponta para $SENHA_ARQ, que não existe ou está vazio."
  command -v gpg >/dev/null 2>&1 || falha "gpg não está instalado (apt-get install gnupg)."
  echo "Criptografando"
  cifrar() { gpg --batch --yes --quiet --pinentry-mode loopback --symmetric --cipher-algo AES256 --passphrase-file "$SENHA_ARQ" -o "$2" "$1"; }
  cifrar "$DUMP" "$DUMP.gpg"
  shred -u "$DUMP" 2>/dev/null || unlink "$DUMP"
  DUMP="$DUMP.gpg"
  tar -C "$SUPA" -cf - .env .env.functions | gpg --batch --yes --quiet --pinentry-mode loopback --symmetric --cipher-algo AES256 --passphrase-file "$SENHA_ARQ" -o "$DEST/chaves_$QUANDO.tar.gpg"
  echo "  banco e chaves criptografados"
else
  echo "Chaves: NÃO incluídas (sem senha de backup). Guarde $SUPA/.env e $SUPA/.env.functions num cofre de senhas."
fi

# Guarda só os mais novos.
ls -1t "$DEST"/banco_*.dump* 2>/dev/null | tail -n +"$((MANTER + 1))" | while IFS= read -r velho; do unlink "$velho"; done
ls -1t "$DEST"/chaves_*.tar.gpg 2>/dev/null | tail -n +"$((MANTER + 1))" | while IFS= read -r velho; do unlink "$velho"; done

if [ -n "$RCLONE" ]; then
  command -v rclone >/dev/null 2>&1 || falha "BACKUP_RCLONE_DESTINO está definido, mas o rclone não está instalado."
  echo "Cópia para fora do servidor ($RCLONE)"
  rclone sync "$DEST" "$RCLONE" --transfers 4 --quiet
  echo "  enviada"
else
  echo "AVISO: sem cópia para fora do servidor (BACKUP_RCLONE_DESTINO vazio). Se o servidor for perdido, o backup vai junto."
fi
echo "Backup concluído: $(ls -1 "$DEST"/banco_*.dump* | wc -l) cópia(s) do banco guardada(s), $(du -sh "$DEST" | cut -f1) no total."
