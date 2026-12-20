-- Ajustes do servidor novo, depois que o banco foi restaurado e conferido.
-- Chamado por restaurar.sh (as variáveis vêm de lá). Pode rodar de novo: cada passo se refaz sem duplicar.
--
--   COINPAG_CRON_SECRET (variável de ambiente)  senha das tarefas agendadas, a mesma de .env.functions
--   funcoes_url   endereço das funções visto de dentro do servidor (http://api-gw:8000/functions/v1)
--   antigo_api / novo_api     endereço do backend no Lovable e o daqui
--   antigo_site / novo_site   endereço do site antes e depois
\set ON_ERROR_STOP on
BEGIN;

\getenv cron_secret COINPAG_CRON_SECRET
SELECT set_config('coinpag.cron_secret', :'cron_secret', true) \gset _a_
SELECT set_config('coinpag.funcoes_url', :'funcoes_url', true) \gset _b_
SELECT set_config('coinpag.antigo_api', :'antigo_api', true) \gset _c_
SELECT set_config('coinpag.novo_api', :'novo_api', true) \gset _d_
SELECT set_config('coinpag.antigo_site', :'antigo_site', true) \gset _e_
SELECT set_config('coinpag.novo_site', :'novo_site', true) \gset _f_

-- 1. Limites de tempo das consultas da API, iguais aos de hoje (visitante 3 s, conta logada 8 s).
ALTER ROLE anon SET statement_timeout = '3s';
ALTER ROLE authenticated SET statement_timeout = '8s';
ALTER ROLE authenticator SET statement_timeout = '8s';
ALTER ROLE authenticator SET lock_timeout = '8s';

-- 2. Tarefas agendadas. As do Lovable não vêm na exportação (e apontavam para o endereço e a senha antigos).
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $do$
DECLARE
  v_secret text := current_setting('coinpag.cron_secret');
  v_url text := rtrim(current_setting('coinpag.funcoes_url'), '/');
  v_id uuid;
  v_cofre boolean := false;
  v_headers text;
  v_job record;
BEGIN
  IF length(v_secret) < 32 THEN RAISE EXCEPTION 'cron_secret curto demais'; END IF;

  -- A senha fica no cofre do banco (Vault), criptografada, e a tarefa lê de lá: assim ela não aparece no texto
  -- da tarefa nem no histórico de execuções. Se o cofre não estiver disponível, vai no texto da tarefa (como
  -- era no Lovable) e isto é avisado.
  BEGIN
    SELECT id INTO v_id FROM vault.secrets WHERE name = 'cron_secret';
    IF v_id IS NULL THEN
      PERFORM vault.create_secret(v_secret, 'cron_secret', 'Senha das tarefas agendadas para chamar as funcoes');
    ELSE
      PERFORM vault.update_secret(v_id, v_secret);
    END IF;
    v_cofre := (SELECT decrypted_secret = v_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret');
  EXCEPTION WHEN OTHERS THEN
    v_cofre := false;
    RAISE NOTICE 'cofre (Vault) indisponível (%): a senha das tarefas vai no texto da tarefa', SQLERRM;
  END;

  IF coalesce(v_cofre, false) THEN
    v_headers := $h$jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret'))$h$;
  ELSE
    v_headers := format('%L::jsonb', jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret)::text);
  END IF;

  PERFORM cron.unschedule(jobid) FROM cron.job
  WHERE jobname IN ('release_due_card_holds_every_5min', 'expire_stale_pix_every_5min', 'run_monitoring_checks_every_5min',
                    'webhook_dispatcher_every_min', 'apps_dispatcher_every_min', 'limpar_historico_do_agendador', 'limpar_respostas_http');

  PERFORM cron.schedule('release_due_card_holds_every_5min', '*/5 * * * *', 'SELECT public.release_due_card_holds();');
  PERFORM cron.schedule('expire_stale_pix_every_5min', '*/5 * * * *', 'SELECT public.expire_stale_pix_transactions();');
  PERFORM cron.schedule('run_monitoring_checks_every_5min', '*/5 * * * *', 'SELECT public.run_monitoring_checks();');
  PERFORM cron.schedule('webhook_dispatcher_every_min', '* * * * *',
    format($c$SELECT net.http_post(url := %L, headers := %s, body := '{}'::jsonb, timeout_milliseconds := 28000);$c$, v_url || '/webhook-dispatcher', v_headers));
  PERFORM cron.schedule('apps_dispatcher_every_min', '* * * * *',
    format($c$SELECT net.http_post(url := %L, headers := %s, body := '{}'::jsonb, timeout_milliseconds := 28000);$c$, v_url || '/apps-dispatcher', v_headers));
  -- No Lovable estes dois históricos nunca eram limpos e passavam de 800 MB.
  PERFORM cron.schedule('limpar_historico_do_agendador', '17 3 * * *', $c$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';$c$);
  PERFORM cron.schedule('limpar_respostas_http', '27 3 * * *', $c$DELETE FROM net._http_response WHERE created < now() - interval '1 day';$c$);

  FOR v_job IN SELECT jobname, schedule FROM cron.job ORDER BY jobname LOOP
    RAISE NOTICE 'tarefa agendada: % (%)', v_job.jobname, v_job.schedule;
  END LOOP;
  RAISE NOTICE 'senha das tarefas: %', CASE WHEN coalesce(v_cofre, false) THEN 'guardada no cofre do banco' ELSE 'no texto da tarefa' END;
END
$do$;

-- 3. Endereços guardados no banco. Imagens de produto, capas e banners foram salvos com o endereço do
--    backend do Lovable; passam a apontar para este servidor (o caminho do arquivo é o mesmo).
--    Históricos (logs, auditoria, entregas) ficam como estão: são o registro do que aconteceu.
SET LOCAL session_replication_role = replica;  -- troca só o texto, sem acionar gatilhos de regra de negócio
DO $do$
DECLARE
  v_pares text[][] := ARRAY[
    [current_setting('coinpag.antigo_api'), current_setting('coinpag.novo_api')],
    [current_setting('coinpag.antigo_site'), current_setting('coinpag.novo_site')],
    [replace(current_setting('coinpag.antigo_site'), '://', '://www.'), current_setting('coinpag.novo_site')]];
  v_de text; v_para text; v_col record; v_n bigint; v_total bigint := 0; i int;
BEGIN
  FOR i IN 1 .. array_length(v_pares, 1) LOOP
    v_de := rtrim(v_pares[i][1], '/'); v_para := rtrim(v_pares[i][2], '/');
    CONTINUE WHEN v_de = '' OR v_para = '' OR v_de = v_para OR v_de !~ '^https?://[^/]+$' OR v_para !~ '^https?://[^/]+$';
    FOR v_col IN
      SELECT c.table_schema, c.table_name, c.column_name, c.data_type
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
      WHERE c.table_schema = 'public' AND c.is_generated = 'NEVER'
        AND c.data_type IN ('text', 'character varying', 'jsonb', 'json')
        AND c.table_name !~ '(_logs?|_events|_attempts|_deliveries|_history)$' AND c.table_name !~ '^(audit|error|activity|security)_'
      ORDER BY c.table_name, c.ordinal_position
    LOOP
      IF v_col.data_type IN ('jsonb', 'json') THEN
        EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I::text LIKE %L', v_col.table_schema, v_col.table_name, v_col.column_name, '%' || v_de || '%') INTO v_n;
        IF v_n > 0 THEN RAISE NOTICE 'endereço antigo dentro de JSON, NÃO alterado: %.% (% linhas com %)', v_col.table_name, v_col.column_name, v_n, v_de; END IF;
      ELSE
        -- Só troca quando o endereço antigo é o começo do valor ou vem seguido de "/": nunca um pedaço de outro domínio.
        EXECUTE format('UPDATE %I.%I SET %I = replace(%I, %L, %L) WHERE %I LIKE %L', v_col.table_schema, v_col.table_name,
                       v_col.column_name, v_col.column_name, v_de || '/', v_para || '/', v_col.column_name, '%' || v_de || '/%');
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n > 0 THEN
          v_total := v_total + v_n;
          RAISE NOTICE 'endereço trocado: %.% (% linhas, % para %)', v_col.table_name, v_col.column_name, v_n, v_de, v_para;
        END IF;
      END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'endereços trocados: % valores', v_total;
END
$do$;
SET LOCAL session_replication_role = origin;

COMMIT;

-- A API relê a estrutura do banco e o planejador ganha estatísticas novas.
NOTIFY pgrst, 'reload schema';
ANALYZE;
