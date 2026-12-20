#!/usr/bin/env bash
# Confere se o servidor está de pé e fechado como deveria. Só leitura.
#   sudo bash deploy/servidor/verificar.sh
. "$(dirname "$0")/comum.sh"
usar_banco
API_DOMAIN="$(ler_env API_DOMAIN)"; SITE_DOMAIN="$(ler_env SITE_DOMAIN)"; ANON_KEY="$(ler_env ANON_KEY)"
FALHAS=0
ok() { echo "  ok    $1"; }
ruim() { echo "  FALHA $1"; FALHAS=$((FALHAS + 1)); }
aviso() { echo "  aviso $1"; }
codigo() { curl -s -o /dev/null -m 15 -w '%{http_code}' "$@" || true; }

echo "Serviços (por dentro do servidor)"
cd "$SUPA"
PARADOS="$(docker compose ps --all --format '{{.Service}} {{.State}} {{.Health}}' | awk '$2 != "running" || $3 == "unhealthy" {print $1 "(" $2 ($3 ? "," $3 : "") ")"}' | tr '\n' ' ')"
[ -z "$PARADOS" ] && ok "todos os contêineres rodando" || ruim "contêineres com problema: $PARADOS"
[ "$(codigo -H "apikey: $ANON_KEY" http://127.0.0.1:8000/auth/v1/health)" = "200" ] && ok "login (auth)" || ruim "login (auth) não respondeu 200"
[ "$(codigo -H "apikey: $ANON_KEY" -H "Authorization: Bearer $ANON_KEY" http://127.0.0.1:8000/rest/v1/)" = "200" ] && ok "API do banco (rest)" || ruim "API do banco (rest) não respondeu 200"
[ "$(codigo http://127.0.0.1:8000/storage/v1/status)" = "200" ] && ok "arquivos (storage)" || ruim "arquivos (storage) não respondeu 200"
# A função responde 401 a quem não tem a senha das tarefas: é a prova de que está no ar e fechada.
C="$(codigo -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:8000/functions/v1/webhook-dispatcher)"
[ "$C" = "401" ] && ok "funções no ar e fechadas para quem não tem a senha" || ruim "função webhook-dispatcher respondeu $C sem senha (esperado 401). Rodou publicar-funcoes.sh?"

echo "Banco"
T="$(psql -X -qAt -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'" 2>/dev/null || echo erro)"
case "$T" in erro) ruim "não conectei no banco" ;; 0) aviso "banco vazio (a importação ainda não rodou)" ;; *) ok "$T tabelas da aplicação" ;; esac
if [ "$T" != "erro" ] && [ "$T" != "0" ]; then
  J="$(psql -X -qAt -c "SELECT count(*) FROM cron.job WHERE active" 2>/dev/null || echo 0)"
  [ "$J" -ge 5 ] && ok "$J tarefas agendadas ativas" || ruim "só $J tarefas agendadas (esperado 7). Rode deploy/banco/restaurar.sh --so-ajustes"
  R="$(psql -X -qAt -c "SELECT coalesce(string_agg(j.jobname || ': ' || left(d.return_message, 80), '; '), '') FROM cron.job j JOIN LATERAL (SELECT status, return_message FROM cron.job_run_details WHERE jobid = j.jobid ORDER BY start_time DESC LIMIT 1) d ON true WHERE d.status = 'failed'" 2>/dev/null || true)"
  [ -z "$R" ] && ok "nenhuma tarefa falhou na última execução" || ruim "tarefas que falharam na última execução: $R"
  H="$(psql -X -qAt -c "SELECT count(*) FROM net._http_response WHERE created > now() - interval '10 minutes' AND (status_code IS NULL OR status_code >= 400)" 2>/dev/null || echo 0)"
  [ "$H" = "0" ] && ok "as chamadas das tarefas às funções responderam bem nos últimos 10 minutos" || ruim "$H chamada(s) das tarefas às funções falharam nos últimos 10 minutos (senha das tarefas diferente? funções publicadas?)"
fi

echo "Portas abertas para fora"
ABERTAS="$(ss -H -tln 2>/dev/null | awk '{print $4}' | grep -vE '^(127\.|\[::1\]|\[::ffff:127\.)' | sed -E 's/.*:([0-9]+)$/\1/' | sort -un | tr '\n' ' ')"
EXTRA="$(for p in $ABERTAS; do case "$p" in 22|80|443) ;; *) printf '%s ' "$p" ;; esac; done)"
[ -z "$EXTRA" ] && ok "só SSH, 80 e 443 ($ABERTAS)" || ruim "portas a mais escutando para fora: $EXTRA (o esperado é só 22, 80 e 443)"

echo "Por fora (precisa do DNS apontando para este servidor)"
C="$(codigo "https://$SITE_DOMAIN/")"; [ "$C" = "200" ] && ok "site https://$SITE_DOMAIN" || aviso "site respondeu $C (DNS ainda não aponta para cá?)"
C="$(codigo -H "apikey: $ANON_KEY" "https://$API_DOMAIN/auth/v1/health")"; [ "$C" = "200" ] && ok "API https://$API_DOMAIN" || aviso "API respondeu $C (DNS ainda não aponta para cá?)"
C="$(codigo "https://$API_DOMAIN/")"; [ "$C" = "404" ] && ok "Studio não aparece para a internet" || aviso "a raiz da API respondeu $C (esperado 404)"
C="$(codigo "https://$API_DOMAIN/pg/")"; [ "$C" = "404" ] && ok "acesso administrativo ao banco (/pg) não aparece para a internet" || aviso "/pg respondeu $C (esperado 404)"

echo "Disco e backup"
USO="$(df --output=pcent "$BASE_DIR" | tail -1 | tr -dc '0-9')"
[ "$USO" -lt 80 ] && ok "disco em ${USO}%" || ruim "disco em ${USO}%"
ULTIMO="$(ls -1t "$BASE_DIR"/backups/banco_*.dump* 2>/dev/null | head -1 || true)"
if [ -z "$ULTIMO" ]; then aviso "nenhum backup ainda (deploy/servidor/backup.sh --instalar)";
elif [ -n "$(find "$ULTIMO" -mmin -1560 2>/dev/null)" ]; then ok "último backup: $(basename "$ULTIMO")";
else ruim "o último backup tem mais de 26 horas: $(basename "$ULTIMO")"; fi

echo
[ "$FALHAS" -eq 0 ] && echo "Tudo certo." || { echo "$FALHAS item(ns) com falha."; exit 1; }
