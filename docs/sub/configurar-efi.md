# Como ligar a Efí (instituição parceira) na CoinPag Sub

Enquanto estes passos não forem feitos, **tudo que depende da Efí fica desligado de propósito**: o painel diz que a cobrança Pix "ainda não está disponível", a API responde `503 provedor_nao_configurado` e nenhum dinheiro é movido. O ambiente de **teste** da API (credencial `cps_test_…`) funciona sem a Efí, porque é um simulador.

Ninguém da equipe de desenvolvimento precisa ver as credenciais. Quem cadastra é o dono, direto no Lovable Cloud.

---

## 1. O que criar na conta Efí

1. Entre na conta Efí Empresas → **API** → **Aplicações** → **Criar aplicação**.
2. Ligue a **API Pix** e marque estes escopos (são os que a Sub usa):
   - Cobranças: `cob.read`, `cob.write`, `cobv.read`, `cobv.write`, `payloadlocation.read`
   - Pix: `pix.read`, `pix.write`, `pix.send`, `gn.pix.send.read`, `gn.qrcodes.pay`
   - Webhook: `webhook.read`, `webhook.write`
   - Conta: `gn.balance.read`, `gn.reports.read`, `gn.reports.write`, `gn.settings.read`
   - MED: `gn.infractions.read`, `gn.infractions.write`
3. Anote o **Client_Id** e o **Client_Secret** (de homologação e de produção são diferentes).
4. Em **API → Meus certificados**, crie um certificado para o MESMO ambiente (homologação ou produção) e **baixe o arquivo `.p12` na hora** (a Efí só deixa baixar uma vez).
5. Tenha uma **chave Pix** cadastrada na conta (de preferência aleatória). É nela que as cobranças são recebidas e de onde os envios saem.
6. Para enviar Pix por API, a Efí pede que a chave pagadora tenha webhook cadastrado (passo 4 abaixo) e, em produção, pode pedir liberação do envio pelo gerente/suporte da Efí.

Comece pela **homologação**: lá nada é cobrado e a Efí aceita valores de teste (até R$ 10,00 o envio conclui; de R$ 10,01 a R$ 20,00 falha pelo webhook; acima disso falha na hora).

## 2. Transformar o certificado em texto (base64)

O Lovable só guarda texto, então o `.p12` vai em base64:

- **Mac / Linux** (Terminal): `base64 -i certificado.p12 | tr -d '\n' > certificado.txt`
- **Windows** (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("certificado.p12")) | Out-File -Encoding ascii certificado.txt`

Abra o `certificado.txt` e copie tudo (é uma linha só, bem comprida). Depois apague o `.txt` do computador.

> Alternativa: se preferir mandar o certificado já convertido para PEM, use `openssl pkcs12 -in certificado.p12 -clcerts -nokeys -out cert.pem -passin pass:` e `openssl pkcs12 -in certificado.p12 -nocerts -nodes -out key.pem -passin pass:`, passe cada um para base64 do mesmo jeito e cadastre em `EFI_CERT_PEM_BASE64` e `EFI_KEY_PEM_BASE64` no lugar de `EFI_CERT_P12_BASE64`.

## 3. Segredos no Lovable Cloud

No projeto **"sub gateway"** → **Cloud** → **Secrets**, crie:

| Nome | O que colocar |
|---|---|
| `EFI_ENV` | `homologacao` (para testar) ou `producao` |
| `EFI_CLIENT_ID` | o Client_Id da aplicação Efí do mesmo ambiente |
| `EFI_CLIENT_SECRET` | o Client_Secret |
| `EFI_CERT_P12_BASE64` | o texto do `certificado.txt` |
| `EFI_CERT_PASSWORD` | só se o `.p12` tiver senha (os da Efí normalmente não têm: deixe sem criar) |
| `EFI_PIX_KEY` | a chave Pix da conta (ex.: a aleatória `7d9f…`) |
| `EFI_WEBHOOK_SECRET` | um texto aleatório de **pelo menos 32 caracteres** (gere num gerenciador de senhas). Vai na URL do webhook |
| `CRON_SECRET` | se ainda não existir: outro texto aleatório de 32+ caracteres, para as tarefas agendadas |
| `API_KEY_PEPPER` | se ainda não existir: texto aleatório de 32+ caracteres (protege os segredos das credenciais da API) |

Opcionais:

| Nome | Para quê |
|---|---|
| `EFI_WEBHOOK_IPS` | IPs de onde a Efí chama, separados por vírgula. Sem ele vale o IP da documentação (`34.193.116.226`) |
| `EFI_WEBHOOK_ANY_IP` | `true` só em homologação, se a Efí chamar de outro IP. Em produção é ignorado |
| `EFI_MTLS_PROXY_URL` e `EFI_MTLS_PROXY_TOKEN` | proxy da VPS (seção 6), só se o servidor de funções não conseguir usar o certificado |

Trocar de homologação para produção = trocar `EFI_ENV`, `EFI_CLIENT_ID`, `EFI_CLIENT_SECRET`, `EFI_CERT_P12_BASE64` e `EFI_PIX_KEY` pelos de produção, e cadastrar o webhook de novo (passo 4).

## 4. Cadastrar o webhook na Efí

O endereço é a função `efi-webhook` com o segredo:

```
https://<endereço-das-funções>/functions/v1/efi-webhook?hmac=<EFI_WEBHOOK_SECRET>&ignorar=
```

- `ignorar=` no fim faz a Efí não acrescentar `/pix` ao endereço.
- O cadastro é automático: a função `sub-reconcile` (diária) confere o webhook da chave Pix (`GET /v2/webhook/:chave`) e, se ele não existe ou aponta para outro endereço, cadastra o nosso com `PUT /v2/webhook/:chave` e o cabeçalho `x-skip-mtls-checking: true`. Para desligar, `EFI_WEBHOOK_AUTO=0`. Para cadastrar na hora, depois de pôr os segredos, chame a `sub-reconcile` uma vez (mesmo SQL do agendamento, sem o `cron.schedule`). O resultado fica em `sub_partner_accounts` (`webhook_registered_at`, `webhook_last_error`) e aparece em `public.sub_admin_reconciliations()` para o painel da operação.
- **Por que sem mTLS na entrada:** o servidor de funções (Supabase/Lovable Cloud) não pede certificado de quem chama. A Efí permite esse modo e diz que, nele, a origem tem de ser conferida por quem recebe; a Sub confere o **segredo da URL** (comparação em tempo constante) **e o IP da Efí**. E, mais importante, **o webhook não move dinheiro sozinho**: cada aviso é gravado uma vez e só é aplicado depois de a Sub consultar a própria API da Efí (com o certificado) e a resposta confirmar o Pix, a devolução ou o envio.
- A Efí manda uma notificação de teste ao cadastrar; a função responde 200.

## 5. Tarefas agendadas

Duas funções precisam rodar a cada minuto pelo agendador do banco (pg_cron), com o `CRON_SECRET`:

- `sub-pix-sweeper`: vence cobranças, paga sozinho o ambiente de teste, aplica avisos da Efí que ficaram para trás, consulta na Efí cobranças, devoluções e envios com resultado em aberto e, a cada 10 minutos, as infrações MED (a Efí não avisa MED por webhook) e manda as defesas.
- `webhook-dispatcher` (o worker de webhooks que já existia): agora entrega também os eventos da Sub para as gateways (`X-CoinPag-*`). A tarefa dele (`webhook_dispatcher_every_min`) já está no `deploy/banco/pos-restauracao.sql`; se aquele script já rodou, não precisa agendar de novo.
- `sub-reconcile` uma vez por dia: testa o token, confere/cadastra o webhook e concilia o saldo da Efí com o razão da Sub (ver `docs/sub/banco-aplicado.md`). Opcional: `EFI_SALDO_INCLUI_BLOQUEIOS=1` se, na homologação, o `saldo` da Efí já vier somando os bloqueios.

O SQL para agendar (rodar uma vez no banco, trocando `<URL>` pelo endereço das funções e com o `cron_secret` já guardado no cofre, como em `deploy/banco/pos-restauracao.sql`):

```sql
SELECT cron.schedule('sub_pix_sweeper_every_min', '* * * * *',
  $c$SELECT net.http_post(url := '<URL>/sub-pix-sweeper', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 55000);$c$);
-- Só se o pos-restauracao.sql ainda não rodou:
SELECT cron.schedule('webhook_dispatcher_every_min', '* * * * *',
  $c$SELECT net.http_post(url := '<URL>/webhook-dispatcher', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 28000);$c$);
SELECT cron.schedule('sub_reconcile_daily', '20 4 * * *',
  $c$SELECT net.http_post(url := '<URL>/sub-reconcile', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 55000);$c$);
```

Hoje (28/12/2026) **nenhuma tarefa está agendada** neste banco (nem as antigas da CoinPag).

## 6. O certificado funciona no servidor de funções? (mTLS)

**O que foi conferido:** o cliente `supabase/functions/_shared/efi.ts` converte o `.p12` para PEM com a biblioteca `node-forge` e entrega a `Deno.createHttpClient({ cert, key })`. Com Deno 2.9 isso foi testado de ponta a ponta contra um servidor que **exige** certificado de cliente (como a Efí): token, cobrança, envio, idempotência do `idEnvio`, erro 5XX e saldo (`scripts/efi/conferir.sh`). Funcionou com `.p12` moderno (AES), antigo (RC2/3DES) e com senha. Sem certificado a conexão é recusada.

**O que ainda não foi conferido:** o servidor de funções do Lovable Cloud (Supabase Edge Runtime) não é o Deno puro. A documentação dele mostra `Deno.createHttpClient` em uso (proxy), mas não achei confirmação escrita de que aceita `cert`/`key`. Por isso:

- Na primeira configuração, rode a `sub-reconcile` uma vez (seção 5). Ela pede o token à Efí com o certificado; se a conta aparecer sem erro em `sub_partner_accounts` (e no painel da operação, Conciliação com a parceira), o mTLS funciona e acabou. (A função `sub-efi-admin` citada em versões antigas deste texto não existe nesta cópia.)
- Se responder que o servidor não aceita certificado de cliente, **use a sua VPS (OceanicHost) como proxy mTLS**: um nginx que recebe da função por HTTPS comum, confere um cabeçalho secreto e repassa para a Efí apresentando o certificado. Exemplo:

```nginx
server {
  listen 443 ssl;
  server_name efi-proxy.SEU-DOMINIO;           # certificado comum (Let's Encrypt) para este nome
  ssl_certificate     /etc/letsencrypt/live/efi-proxy.SEU-DOMINIO/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/efi-proxy.SEU-DOMINIO/privkey.pem;

  if ($http_x_proxy_token != "TROQUE-POR-UM-TOKEN-DE-40-CARACTERES") { return 401; }

  location / {
    proxy_pass https://pix.api.efipay.com.br;   # homologação: https://pix-h.api.efipay.com.br
    proxy_ssl_server_name on;
    proxy_ssl_certificate     /etc/efi/cert.pem; # do passo 2 (alternativa PEM), só legível pelo root/nginx
    proxy_ssl_certificate_key /etc/efi/key.pem;
    proxy_set_header Host pix.api.efipay.com.br;
    proxy_set_header x-proxy-token "";
  }
}
```

  e cadastre `EFI_MTLS_PROXY_URL=https://efi-proxy.SEU-DOMINIO` e `EFI_MTLS_PROXY_TOKEN=<o mesmo token>`. Com o proxy, `EFI_CERT_P12_BASE64` não é necessário no Lovable (o certificado fica só na VPS). Libere no firewall da VPS só a porta 443.

## 7. O que só dá para confirmar na homologação da Efí

- Que o servidor de funções aceita o certificado (seção 6).
- O formato exato do webhook de **envio** (`tipo: "SOLICITACAO"`, `gnExtras.idEnvio`, motivo do erro) e de **devolução de envio pelo recebedor**: a documentação não mostra esses exemplos; o leitor aceita variações e, na dúvida, a devolução de envio fica para conferência da equipe em vez de voltar ao saldo sozinha.
- Se `favorecido.cpf`/`cnpj` no envio faz a Efí recusar chave de outro dono (o campo `exigir_documento` da API depende disso).
- Mensagens de erro da Efí para saldo insuficiente, chave inexistente e limite (a tradução cobre os nomes mais prováveis e cai em "pedido recusado" no resto).
- O IP de origem do webhook em homologação.
- O tempo de resposta e o tamanho do "balde" de requisições (`Bucket-Size`) da conta.
