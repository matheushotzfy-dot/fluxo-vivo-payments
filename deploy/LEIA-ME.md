# CoinPag em servidor próprio

Tudo o que é preciso para tirar a CoinPag do Lovable e rodar num servidor seu no Brasil: site, banco, login,
arquivos, funções e tarefas agendadas. O backend continua sendo Supabase, só que instalado no seu servidor
(a versão "self-hosted" oficial, em Docker).

Enquanto você não fizer a virada, nada muda: o site de hoje continua no Lovable, com o banco de lá. Estes scripts
não falam com o Lovable em momento nenhum.

## Como fica

Um servidor só, com três peças:

- Caddy: a porta de entrada. Tira o certificado sozinho, serve o site e repassa a API. É a única coisa aberta para a
  internet (portas 80 e 443).
- Supabase: banco (PostgreSQL 17, a mesma versão de hoje), login, API, arquivos, tempo real e funções. Tudo preso
  dentro do servidor; o painel de administração (Studio) só abre por túnel SSH.
- Pasta do site: os arquivos gerados pelo build.

Dois endereços: o do site (ex.: `seudominio.com.br`) e o da API (ex.: `api.seudominio.com.br`).

Pastas no servidor, em `/opt/coinpag`:

| Pasta | O que tem |
| --- | --- |
| `supabase/` | a instalação do Supabase, com `.env` (todas as chaves) e `.env.functions` (segredos das funções) |
| `site/` | o site publicado |
| `importacao/` | a exportação do Lovable e os arquivos para enviar |
| `backups/` | backups do banco e espelho dos arquivos |

## O que só você pode fazer

1. Contratar o servidor. Região São Paulo, Ubuntu 24.04. Recomendado: 4 vCPU, 8 GB de memória, 80 GB de SSD
   (o Supabase pede no mínimo 2 vCPU, 4 GB e 40 GB).
2. Apontar o DNS: um registro A para o site, um para `www` (se quiser) e um para a API, todos para o IP do servidor.
   Comece com DNS direto (na Cloudflare, nuvem cinza). Para ligar o proxy da Cloudflare depois, veja o comentário no
   `servidor/Caddyfile`.
3. Contratar um serviço de envio de e-mail (Amazon SES, Resend, Brevo, Postmark...) e verificar o domínio (SPF e
   DKIM). Sem isso não saem confirmação de cadastro, código de troca de senha nem convite da equipe.
4. No Lovable, pedir a exportação do banco e baixar os arquivos dos buckets privados (passo 6).
5. Guardar uma cópia de `supabase/.env` e `supabase/.env.functions` num cofre de senhas, e configurar a cópia do
   backup para fora do servidor.

Senhas e chaves do servidor novo são todas sorteadas na instalação, dentro do servidor. Ninguém digita nem vê.

## Passo a passo

Faça primeiro um ensaio completo (passos 1 a 9) com o site ainda no Lovable. A virada de verdade (passo 10) repete
a importação com dados frescos.

Para o ensaio, se o domínio final ainda aponta para o Lovable, use um endereço provisório para o site
(ex.: `novo.seudominio.com.br`). A API já nasce num endereço novo, então pode ser o definitivo.

### 1. Preparar o servidor

Entre no servidor por SSH, clone o repositório e rode:

    git clone <endereço do repositório da CoinPag no GitHub> /opt/coinpag/repo
    cd /opt/coinpag/repo
    sudo bash deploy/servidor/01-preparar-servidor.sh

Se o repositório for privado, crie uma chave de leitura para o servidor (no GitHub: Settings do repositório, Deploy
keys) e clone pelo endereço `git@github.com:...`.

Atualiza o sistema, instala Docker e o cliente do PostgreSQL 17, liga o firewall (só SSH, 80 e 443), o fail2ban e as
atualizações de segurança automáticas.

### 2. Dizer os domínios e o e-mail

    cp deploy/servidor/coinpag.env.exemplo deploy/servidor/coinpag.env
    nano deploy/servidor/coinpag.env

Preencha domínio do site, domínio da API, e-mail do certificado e os dados do SMTP. Esse arquivo fica fora do git.

### 3. Instalar o Supabase

    sudo bash deploy/servidor/02-instalar-supabase.sh

Baixa a versão fixada (`self-hosted/v0.8.6`), sorteia as chaves, aplica os ajustes da CoinPag e sobe tudo.
Pode rodar de novo quando mudar domínio ou SMTP: ele não sorteia as chaves outra vez.

### 4. Publicar as funções

    sudo bash deploy/servidor/publicar-funcoes.sh

### 5. Pedir a exportação no Lovable

No editor do Lovable: More, Database, Manage, Settings, Export project data, Export data, Export, Start export.
Quando ficar pronta (chega um e-mail), o arquivo `.backup` aparece em More, Storage, num bucket com nome parecido com
`database_export_...`. Baixe e mande para o servidor:

    scp exportacao.backup usuario@servidor:/opt/coinpag/importacao/

O Lovable deixa pedir uma exportação a cada 24 horas. A exportação traz estrutura, dados e as contas de login com as
senhas (em hash). Não traz: arquivos, funções, segredos nem tarefas agendadas. Esses os scripts daqui recriam.

### 6. Importar o banco

    sudo ANTIGO_SITE=https://<endereço publicado da CoinPag no Lovable> ANTIGO_API=https://<backend da CoinPag no Lovable> bash deploy/banco/restaurar.sh

`ANTIGO_SITE` e `ANTIGO_API` são os endereços de onde os dados vêm (site publicado e backend do projeto CoinPag no
Lovable): links gravados no banco com eles passam a apontar para este servidor. Sem `ANTIGO_SITE`, os links do site
ficam como estão. Confira o `ANTIGO_API` padrão em `deploy/banco/restaurar.sh` e `deploy/arquivos/enviar-arquivos.py`
antes de rodar: ele ainda é o backend do projeto de origem antigo.

Em quatro etapas, parando no primeiro problema:

1. Restaura a exportação inteira num banco de rascunho (`lovable_export`), só para consulta.
2. Leva para o banco novo as contas de login e tudo o que é da aplicação.
3. Compara os dois, item por item: dados de cada tabela, funções, políticas, gatilhos, permissões, contas.
   Só segue se bater.
4. Aplica os ajustes do servidor novo: tarefas agendadas (com senha nova), endereços das imagens, limites de tempo.

Se algo falhar, ele diz o quê e onde está o log (`/opt/coinpag/importacao/trabalho/`). Me mande o log.
Para tentar de novo depois de um erro: `sudo bash deploy/banco/recomecar-do-zero.sh` (apaga o banco deste servidor
e sobe vazio de novo) e `restaurar.sh` outra vez.

### 7. Trazer os arquivos

Os públicos (imagens de produto, banners, capas) o script baixa sozinho do backend antigo:

    sudo python3 deploy/arquivos/enviar-arquivos.py --baixar-publicos

Os privados (documentos de verificação e vídeos de aula) só saem pelo painel do Lovable: More, Storage, baixar cada
bucket. Ponha em `/opt/coinpag/importacao/arquivos/<nome do bucket>/`, mantendo as pastas de dentro. Depois:

    sudo python3 deploy/arquivos/enviar-arquivos.py

Ele envia o que falta e mostra, bucket por bucket, quantos arquivos da lista já estão no servidor. Pode rodar quantas
vezes precisar. Só está pronto quando disser "N de N".

### 8. Publicar o site

    sudo bash deploy/servidor/publicar-site.sh

Gera o site com os endereços deste servidor e põe em `/opt/coinpag/site`. Não precisa reiniciar nada.

### 9. Conferir e testar

    sudo bash deploy/servidor/verificar.sh

Depois, no navegador, com uma conta de teste:

- entrar no painel do seller, no admin e no painel da equipe (todo mundo entra de novo; as senhas são as mesmas);
- criar uma conta nova e ver o e-mail de confirmação chegar;
- pedir troca de senha e ver o código chegar;
- abrir um produto com imagem, um checkout e uma aula com vídeo;
- enviar um documento na verificação de identidade;
- criar um endpoint de webhook e mandar um teste (prova que as tarefas agendadas chamam as funções);
- abrir o sino de notificações com o painel aberto em duas abas (prova o tempo real).

Agende o backup:

    sudo bash deploy/servidor/backup.sh --instalar

e configure a cópia para fora do servidor (as opções estão no começo de `deploy/servidor/backup.sh`).

### 10. A virada

Com o ensaio aprovado:

1. Escolha um horário parado e não mexa mais no site antigo.
2. Peça uma exportação nova no Lovable (lembre das 24 horas desde a última) e baixe os buckets privados de novo se
   algo mudou neles.
3. No servidor: se o domínio do ensaio era provisório, troque para o definitivo em `deploy/servidor/coinpag.env` e
   rode `02-instalar-supabase.sh` de novo.
4. `sudo bash deploy/banco/recomecar-do-zero.sh`, depois os passos 6, 7 e 8 de novo, e `verificar.sh`.
5. Aponte o DNS do site para o servidor. O certificado sai sozinho em cerca de um minuto.
6. Refaça os testes do passo 9 no endereço definitivo.
7. Mantenha o projeto no Lovable intacto por alguns dias. Depois, `sudo bash deploy/banco/finalizar.sh` apaga o
   rascunho e os papéis temporários da importação.

Tudo o que for gravado no site antigo depois da exportação do item 2 não vem junto. Por isso o horário parado.

### Se precisar voltar atrás

Aponte o DNS do site de volta para o Lovable. O projeto de lá não foi tocado e volta a atender como antes. O que tiver
sido gravado no servidor novo nesse intervalo fica só no servidor novo.

## Depois da virada

| Para | Rode |
| --- | --- |
| publicar mudança do site | `git pull` e `sudo bash deploy/servidor/publicar-site.sh` |
| publicar mudança das funções | `git pull` e `sudo bash deploy/servidor/publicar-funcoes.sh` |
| aplicar uma migration do banco | `sudo bash deploy/banco/aplicar-migration.sh supabase/migrations/<arquivo>.sql` |
| trocar domínio ou SMTP | editar `coinpag.env`, `02-instalar-supabase.sh`, `publicar-site.sh`, `restaurar.sh --so-ajustes` |
| ver se está tudo de pé | `sudo bash deploy/servidor/verificar.sh` |
| fazer um backup agora | `sudo bash deploy/servidor/backup.sh` |
| abrir o Studio | no seu computador: `ssh -L 8000:127.0.0.1:8000 usuario@servidor`, depois `http://localhost:8000` |
| ver o registro de um serviço | `cd /opt/coinpag/supabase && sudo docker compose logs --tail 100 functions` (ou `auth`, `db`, `caddy`...) |

Segredo do adquirente e provedor de IA: edite `/opt/coinpag/supabase/.env.functions` e rode `publicar-funcoes.sh`.

Restaurar um backup num servidor novo: instale com o mesmo `.env` (passos 1 a 4, copiando o `.env` e o
`.env.functions` guardados para `/opt/coinpag/supabase/` antes do passo 3), depois
`restaurar.sh <banco_....dump>` e `enviar-arquivos.py --pasta <backups/arquivos>`. É o mesmo caminho da importação.
Backup criptografado abre com `gpg -d`.

Atualizar o Supabase: a versão fica fixada de propósito. Para subir de versão, use o `update.sh` oficial dentro de
`/opt/coinpag/supabase`, com backup feito antes, e rode `02-instalar-supabase.sh` depois.

## O que muda em relação ao Lovable

- Todo mundo entra de novo uma vez (as chaves de sessão são novas). Senhas e contas continuam as mesmas.
- A senha das tarefas agendadas é nova e fica no cofre do banco, não mais escrita no texto da tarefa.
- Chaves de API dos sellers criadas antes deixam de conferir (o "tempero" do hash é novo). Hoje elas ainda não
  autenticam nada; basta criar de novo.
- A análise por IA do admin (ficha de risco, achados de segurança) usava o gateway do Lovable. No servidor próprio ela
  fica "indisponível" até você pôr uma chave de um provedor seu em `.env.functions`.
- As funções só aceitam chamadas do seu domínio (saem `localhost` e os endereços de prévia do Lovable).
- Os e-mails de login passam a sair em português, pelo seu SMTP (modelos em `servidor/emails/`).
- Os históricos do agendador, que no Lovable passavam de 800 MB, são limpos todo dia.
- Backup, atualização e monitoramento passam a ser responsabilidade sua. No Lovable isso era invisível.

## O que foi testado e o que não foi

Testado aqui, antes de entregar:

- O site gera com os endereços do servidor (build de verdade) e não sobra endereço do Lovable no resultado.
- O instalador roda de ponta a ponta numa pasta de teste, e a configuração final do Docker Compose foi validada contra
  a versão oficial (portas só em 127.0.0.1, variáveis, segredos).
- Restauração, conferência, ajustes, arquivos, backup e restauração de backup passam na simulação local
  (`banco/simulacao/`), inclusive os casos em que a conferência tem que acusar erro.
- As funções alteradas foram conferidas pelo verificador de tipos do Deno, sem erro novo.

Não testado (só o ensaio no servidor mostra):

- O Supabase de verdade subindo no seu servidor: eu não consegui baixar as imagens do Docker no meu ambiente.
- O arquivo real de exportação do Lovable. O formato vem da documentação deles.
- O `Caddyfile`: revisado à mão, não validado por máquina.
- O formato em que o Lovable entrega os buckets ao baixar. O script procura o arquivo pelo nome se as pastas vierem
  diferentes, mas pode precisar de ajuste.
- Envio de e-mail, tempo real e funções rodando no ambiente novo.

Por isso o ensaio vem antes da virada, e por isso `restaurar.sh` para e avisa em vez de seguir com diferença.
