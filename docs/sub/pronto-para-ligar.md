# CoinPag Sub: o que falta para ligar (checklist do dono)

Situação em 28/12/2026: o banco está pronto e conferido, o painel funciona, mas **nada mexe em dinheiro de verdade**
enquanto a Efí não estiver configurada (o painel diz "ainda não está disponível" e a API responde
`503 provedor_nao_configurado`). Siga na ordem. Os passos com 🔒 só você pode fazer: ninguém da equipe precisa ver
nenhuma senha ou chave.

---

## 1. Segredos 🔒 (Lovable → projeto "sub gateway" → Cloud → Secrets)

Gere os textos aleatórios num gerenciador de senhas (32 caracteres ou mais). Nunca cole segredo no chat nem no código.

- [ ] `EFI_ENV` — `homologacao` para testar; `producao` depois.
- [ ] `EFI_CLIENT_ID` e `EFI_CLIENT_SECRET` — da aplicação Efí do mesmo ambiente.
- [ ] `EFI_CERT_P12_BASE64` — o certificado `.p12` em texto (passo a passo em `docs/sub/configurar-efi.md`, seção 2). Só crie `EFI_CERT_PASSWORD` se o `.p12` tiver senha.
- [ ] `EFI_PIX_KEY` — a chave Pix da conta Efí (de preferência a aleatória).
- [ ] `EFI_WEBHOOK_SECRET` — texto aleatório.
- [ ] `CRON_SECRET` — texto aleatório (as tarefas agendadas usam).
- [ ] `API_KEY_PEPPER` — texto aleatório (protege os segredos das chaves de API). **Não troque depois**: trocar invalida todas as credenciais.
- [ ] Opcionais: `EFI_WEBHOOK_IPS`, `EFI_MTLS_PROXY_URL` + `EFI_MTLS_PROXY_TOKEN` (só se o certificado não funcionar no servidor; ver seção 6 de `configurar-efi.md`).

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já vêm do Lovable Cloud.

## 2. Publicar as funções

O código está na branch `sub-visual`. Depois de você levar a branch para a principal (merge feito por você, no
GitHub ou no Lovable), confira em Cloud → Edge Functions que estas estão publicadas com a versão nova:

- [ ] `sub-pix` (painel: cobrança, devolução, envios, lotes e o **Sacar**, ação `withdraw_create`)
- [ ] `sub-api` (API das gateways)
- [ ] `sub-pix-sweeper` (varredura)
- [ ] `sub-reconcile` (conciliação diária e cadastro do webhook na Efí)
- [ ] `efi-webhook` (avisos da Efí)
- [ ] `webhook-dispatcher` (entrega dos webhooks às gateways)
- [ ] `secure-signup` (cadastro da empresa e de convidados)

## 3. Agendar as tarefas 🔒 (uma vez, no SQL do banco, DEPOIS do passo 1)

Troque `<URL>` pelo endereço das funções (Cloud → Edge Functions; termina em `/functions/v1`) e
`<CRON_SECRET>` pelo MESMO texto que você pôs no segredo `CRON_SECRET`. A senha fica no cofre do banco (Vault),
não no texto da tarefa.

```sql
-- a) senha das tarefas no cofre (o mesmo valor do segredo CRON_SECRET)
SELECT vault.create_secret('<CRON_SECRET>', 'cron_secret', 'Senha das tarefas agendadas da CoinPag Sub');

-- b) varredura da Sub, a cada minuto (vence cobranças, aplica avisos atrasados, confere envios e, a cada 10 min, a MED)
SELECT cron.schedule('sub_pix_sweeper_every_min', '* * * * *',
  $c$SELECT net.http_post(url := '<URL>/sub-pix-sweeper', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 55000);$c$);

-- c) entrega dos webhooks às gateways, a cada minuto
SELECT cron.schedule('webhook_dispatcher_every_min', '* * * * *',
  $c$SELECT net.http_post(url := '<URL>/webhook-dispatcher', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 28000);$c$);

-- d) conciliação com a Efí, uma vez por dia (4h20 UTC = 1h20 em São Paulo)
SELECT cron.schedule('sub_reconcile_daily', '20 4 * * *',
  $c$SELECT net.http_post(url := '<URL>/sub-reconcile', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 55000);$c$);

-- e) conferir
SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;
```

- [ ] **Liquidação**: já está agendada (`sub-release-settlements`, a cada 5 minutos, roda só dentro do banco e não precisa de segredo). Não agende de novo.
- [ ] Depois de agendar, rode a conciliação uma vez na hora (o mesmo `SELECT net.http_post(...)` do item d, sem o `cron.schedule`): ela pede o token à Efí, cadastra o webhook e grava o resultado. Confira no painel da operação (Liquidação e conciliação → Conciliação com a parceira) que a conta da Efí aparece com o webhook cadastrado e sem erro: aí o certificado funciona.

Hoje nenhuma destas três tarefas existe no banco (de propósito: sem os segredos elas só dariam erro).

## 4. Homologação da Efí 🔒

Faça tudo em `EFI_ENV=homologacao` antes de produção (lá nada é cobrado):

- [ ] Conciliação sem erro (item 3). Se acusar problema de certificado, use o proxy da VPS (seção 6 de `configurar-efi.md`).
- [ ] Cobrança: criar pelo painel, pagar no simulador da Efí, ver "Pix recebido" e o saldo subir.
- [ ] Devolução de uma cobrança paga.
- [ ] Envio: até R$ 10,00 conclui; de R$ 10,01 a R$ 20,00 falha pelo webhook (o valor volta ao saldo).
- [ ] Sacar: cadastrar em Dados bancários uma chave Pix **da empresa** (CNPJ, e-mail, telefone ou aleatória; chave CPF é recusada) e sacar R$ 1,00. Confirmar na Efí que o envio leva o CNPJ da empresa como documento exigido e que ela recusa chave de outro CNPJ.
- [ ] MED: abrir uma infração de teste e ver o bloqueio no painel.
- [ ] Anotar o que a Efí responder diferente do esperado (lista em `configurar-efi.md`, seção 7).
- [ ] Trocar para produção: `EFI_ENV`, `EFI_CLIENT_ID`, `EFI_CLIENT_SECRET`, `EFI_CERT_P12_BASE64` e `EFI_PIX_KEY` de produção, e rodar a conciliação de novo para cadastrar o webhook. Pedir à Efí a liberação do envio de Pix por API em produção.

## 5. Provedor de e-mail (decisão sua)

- Os e-mails do login (confirmação de conta e código de recuperação de senha) saem pelo envio padrão do Lovable Cloud.
- **Ainda não saem**: o convite da equipe (a tela mostra o link para copiar) e os avisos por e-mail das Configurações (a escolha fica gravada, o envio não existe).
- [ ] Escolher um provedor (ex.: Resend), criar a conta e o domínio de envio, e pedir a implementação. A chave dele também vai em Cloud → Secrets.

## 6. Tarifas 🔒 (decisão sua)

Hoje a tabela de tarifas está **vazia**: toda cobrança e todo envio (inclusive o saque) sai com tarifa R$ 0,00, e o
painel mostra isso ("Saque sem tarifa"). A tela de Configurações do admin só edita tarifas que já existem, então a
primeira vez é por SQL (troque os números pelos que você decidir):

```sql
INSERT INTO public.fees (name, fee_type, value, description) VALUES
  ('Taxa PIX',       'percentage', 0.99, 'Pix recebido: % sobre o valor'),
  ('Taxa Fixa PIX',  'fixed',      0.10, 'Pix recebido: valor fixo em reais'),
  ('Taxa de Saque',  'fixed',      0.49, 'Pix enviado e saque: valor fixo em reais');
```

- [ ] Definir as três tarifas (os nomes acima são exatamente os que o banco procura).
- [ ] Tarifa diferente para uma gateway: ficha da gateway no admin → Limites e tarifas.
- [ ] Definir os limites de cada gateway (por envio, por dia, noturno), o prazo de liquidação (D+N) e a reserva, no admin → Limites, prazo e reserva. Sem limite definido, o servidor não limita.

## 7. Modelo de conta (decisão sua)

- Hoje é **conta consolidada**: UMA conta da CoinPag Sub na Efí, e o razão interno diz de quem é cada centavo (empresa e subconta). É o que está ligado e testado.
- A alternativa é uma conta própria na Efí por gateway (`account_mode = individual`): o banco já aceita, mas cada conta precisa de credenciais próprias e ainda não há tela para cadastrar.
- [ ] Confirmar com o jurídico/contador o risco de conta-bolsão (`docs/sub/riscos-e-regras.md`) antes de abrir para muitas gateways.

## 8. Antes de abrir para a primeira gateway

- [ ] Aprovar o KYB da empresa no admin (Fila de aprovações). Empresa em análise não opera em produção.
- [ ] Criar uma credencial de API de teste e rodar o fluxo pela documentação.
- [ ] Ver a Conciliação do dia seguinte com situação "ok".
