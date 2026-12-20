# Simulação local da restauração

Serve para testar `restaurar.sh`, `conferir.sh`, `pos-restauracao.sql` e `finalizar.sh` sem um servidor de verdade.

Não é o Supabase: são dois PostgreSQL comuns numa máquina de desenvolvimento, um fazendo o papel do Lovable
(`origem.sql`, com os mesmos tipos de coisa que a produção tem: papéis internos do Lovable, políticas com espaço no
nome, colunas calculadas nas tabelas de login, gatilhos em `auth.users`, permissões por coluna, visões, publicação de
tempo real) e outro o papel do servidor novo recém-instalado (`destino.sql`). O agendador, o `pg_net` e o cofre são
extensões de mentira, só com as funções que os scripts chamam.

    sudo bash deploy/banco/simulacao/rodar.sh

Precisa de PostgreSQL 16 ou mais novo instalado na máquina (binários em /usr/lib/postgresql/<versão>/bin) e roda como
root, porque instala as três extensões de mentira na pasta de extensões do PostgreSQL local. Não use num servidor de
produção.

O que ela cobre: papéis temporários, rascunho, cópia das contas de login, restauração filtrada, conferência (inclusive
se ela acusa alterações feitas de propósito), ajustes (tarefas agendadas com a senha no cofre e sem o cofre, troca de
endereços), envio e espelho de arquivos (contra um serviço de arquivos de mentira, `storage_de_mentira.py`),
`aplicar-migration.sh`, `finalizar.sh`, `backup.sh` com senha e rotação, e a restauração de um backup num terceiro
banco zerado.

O que ela não cobre: o Supabase de verdade (login, API, storage, funções, tempo real), o Docker, o Caddy e a exportação
real do Lovable. Isso só o ensaio no servidor mostra.

Ao terminar, os bancos temporários são desligados (ficam em /tmp/vp-sim). As três extensões de mentira continuam
instaladas na pasta de extensões do PostgreSQL local (`pg_cron`, `pg_net` e `supabase_vault`, arquivos `.control` e
`--1.0.sql` com a palavra "simulacao"); apague à mão se quiser instalar as de verdade nessa máquina.
