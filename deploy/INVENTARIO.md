# O que existe hoje no Lovable e para onde vai

Levantamento feito em 2026-12-12, só com leitura da produção. Nenhum segredo aparece aqui.

## Banco

PostgreSQL 17.6. Ocupa cerca de 1 GB, quase tudo histórico que não é dado de negócio:

| O quê | Tamanho | Vai para o servidor novo? |
| --- | --- | --- |
| respostas das chamadas das tarefas (`net._http_response`) | 423 MB | não |
| histórico de execução das tarefas (`cron.job_run_details`) | 396 MB | não |
| notificações (`notifications`, 315 mil linhas, quase todas de vendas de teste) | 141 MB | sim (dá para apagar as lidas antes, na aba Notificações do admin) |
| todo o resto | menos de 40 MB | sim |

Aplicação: 107 tabelas e 8 visões no esquema `public`, 1 tabela em `app_private`, cerca de 700 funções, 388 políticas
de acesso, 192 gatilhos. Tudo isso vem na exportação e é conferido item por item por `banco/conferir.sh`.

Contas de login: 9, só por e-mail e senha, sem segundo fator. Vêm com as mesmas senhas.

Extensões em uso: `pg_cron`, `pg_net`, `pgcrypto`, `pg_trgm`, `uuid-ossp`, `supabase_vault`, `pg_stat_statements`.
A imagem oficial do Supabase traz todas.

A chave que criptografa documento, chave Pix e credenciais de integração fica numa tabela do próprio banco
(`app_private.encryption_keys`), então viaja junto com a exportação: os dados criptografados continuam abrindo.

## Tarefas agendadas

| Tarefa | Quando | O que faz |
| --- | --- | --- |
| `release_due_card_holds_every_5min` | a cada 5 minutos | libera saldo retido que venceu |
| `expire_stale_pix_every_5min` | a cada 5 minutos | expira Pix que ninguém pagou |
| `run_monitoring_checks_every_5min` | a cada 5 minutos | checagens de monitoramento |
| `webhook_dispatcher_every_min` | a cada minuto | chama a função que entrega webhooks |
| `apps_dispatcher_every_min` | a cada minuto | chama a função que entrega aos apps |

As duas últimas chamavam o endereço do Lovable com a senha escrita no texto da tarefa. No servidor novo todas são
recriadas por `banco/pos-restauracao.sql`: chamam as funções por dentro do servidor, com senha nova guardada no cofre
do banco. Entram mais duas, que limpam os históricos todo dia.

## Arquivos

| Bucket | Público | Arquivos | Tamanho |
| --- | --- | --- | --- |
| `product-images` | sim | 26 | 5,4 MB |
| `checkout-banners` | sim | 7 | 1,7 MB |
| `kyc-documents` | não | 15 | 12 MB |
| `course-content` | não | 1 | 184 MB |
| `dispute-evidence`, `payment-link-covers`, `race-assets`, `ticket-attachments`, `withdrawal-proofs` | variado | 0 | vazio |

Os buckets e as 40 regras de acesso vêm com o banco. Os arquivos não: `arquivos/enviar-arquivos.py` baixa os públicos
e envia tudo. O bucket das aulas aceita vídeo de até 500 MB, e o limite do servidor novo foi ajustado para isso
(o padrão do Supabase self-hosted é 50 MB).

## Funções

22 funções em `supabase/functions`, mais o código comum em `_shared`. Todas conferem quem está chamando dentro do
próprio código, então o servidor novo roda como a produção de hoje: sem exigência de token no gateway.

Segredos que elas leem:

| Nome | No servidor novo |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | o Supabase fornece |
| `CRON_SECRET` | sorteado na instalação |
| `API_KEY_PEPPER` | sorteado na instalação (valor novo) |
| `ACQUIRER_WEBHOOK_SECRET` | vazio até existir adquirente (a função recusa tudo enquanto isso) |
| `SITE_ORIGINS`, `ALLOW_DEV_ORIGINS` | o instalador preenche com o seu domínio. É a ÚNICA lista de origens confiáveis das funções (não há domínio fixo no código; o definitivo da CoinPag ainda não foi decidido). No Lovable, cadastre `SITE_ORIGINS` nos segredos com o domínio e o endereço publicado `*.lovable.app`, senão o site publicado recebe CORS recusado e ninguém entra |
| `PREVIEW_PROJECT_ID` | só no Lovable, opcional: id do projeto cujas prévias são aceitas (padrão `4f3c262b-4ef0-4029-b763-2a7538f0ffcb`, o desta cópia). No servidor não vale (`ALLOW_DEV_ORIGINS=false`) |
| `LOVABLE_API_KEY` | não existe fora do Lovable; no lugar entram `AI_API_KEY`, `AI_MODEL` e `AI_BASE_URL`, opcionais |

## Tempo real

Tabelas que avisam o painel ao vivo: `transactions`, `withdrawals`, `disputes`, `notifications`, `financial_ledger`,
`support_tickets`, `ticket_messages`, `reward_claims`, `revenue_races`, `revenue_race_prizes`,
`revenue_race_overrides`, `transaction_events`, `award_tiers`, `kyc_submissions`. A lista vem com o banco.

## O que prendia o projeto ao Lovable

| Onde | O quê | Como ficou |
| --- | --- | --- |
| `index.html` | política de segurança com o endereço do backend do Lovable escrito à mão | o build troca pelo endereço de `VITE_SUPABASE_URL` (`vite.site-env.ts`) |
| `index.html`, `Seo.tsx`, `sitemap.xml`, `robots.txt` | domínio do site escrito à mão | vem de `VITE_SITE_URL` |
| funções | aceitavam `localhost` e os endereços de prévia do Lovable | desligado no servidor por `ALLOW_DEV_ORIGINS=false` |
| Auth | validade do link de uso único da impersonação = `GOTRUE_MAILER_OTP_EXP` (hoje 1 hora, a mesma do código de recuperação) | a aba do admin troca o link na hora; para um teto menor, baixe o valor (afeta também o código de recuperação de senha) |
| `get-race-asset-urls` | link assinado montado com o endereço interno | passa a sair com o endereço público |
| análise por IA do admin | gateway do Lovable | provedor configurável (`_shared/ai.ts`) |
| banco | permissões para três papéis internos do Lovable | removidas no fim da importação (`banco/finalizar.sh`) |
| banco | endereços de imagens gravados com o domínio do Lovable | trocados na importação |
| e-mails de login | modelos e envio do Lovable | modelos em português em `servidor/emails/`, envio pelo seu SMTP |

Ficam no repositório sem uso fora do Lovable, para não quebrar o build de lá enquanto a virada não acontece:
`.lovable/`, `drizzle/`, `drizzle.config.ts`, as dependências `lovable-tagger`, `@lovable.dev/*` e `drizzle-*` no
`package.json`, e `src/integrations/supabase/previewAuthStorage.ts`. Depois da virada dá para apagar.
