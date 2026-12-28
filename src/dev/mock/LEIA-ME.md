# Modo vitrine (banco falso para desenvolvimento)

O banco de verdade não é alcançável da máquina de desenvolvimento. Com `VITE_MOCK=1` o Vite troca
`@/integrations/supabase/client` por `src/dev/mock/client.ts`: um cliente Supabase falso, em memória, com
dados de exemplo. Sem a variável nada muda (build de produção e `vitest` não enxergam esta pasta).
Tudo aqui é inventado: nomes, e-mails `@exemplo.com`, valores.

## Subir

```bash
# cada agente usa a SUA porta; --host 127.0.0.1 é obrigatório nesta máquina (sem IPv6)
VITE_MOCK=1 npx vite --port 5311 --strictPort --host 127.0.0.1
# ou: npm run dev:mock -- --port 5311 --strictPort --host 127.0.0.1
```

Guarde o PID e mate só o seu servidor ao terminar (`kill <pid>`).

## Personas

Escolha pela URL; a escolha fica em `sessionStorage` (vale para a aba inteira, inclusive depois de navegar).

| URL | Quem é | Para ver |
| --- | --- | --- |
| `?persona=seller` (padrão) | Ana Ribeiro, conta aprovada, 75 dias de vendas | painel do seller inteiro |
| `?persona=seller-novo` | Bruno Tavares, conta pendente, tudo vazio | estados vazios, faixa e popup de verificação |
| `?persona=admin` | Henrique Prado, papel `admin` | `/central/dashboard?tab=<id>` (41 abas) |
| `?persona=gerente` | Carla Menezes, papel `manager` | `/gerentes/dashboard?s=carteira\|sellers\|vendas\|suporte\|comissao\|pedidos` |
| `?persona=aluno` | Lucas Almeida, 2 cursos | (a área de membros saiu do painel da sub em 2026-12-20; a persona ficou só nos dados) |
| `?persona=socio` | Rafael Costa, papel `partner` | `/socio` (painel do sócio) |
| `?persona=anon` | visitante | `/`, `/auth`, `/status`, `/documentacao` |

Outros parâmetros: `?falhar=1` faz toda leitura de dados responder erro (login, perfil e papéis continuam), para conferir os "Tentar de novo"; `?falhar=0` desliga. A persona `seller-novo` vê o painel como uma conta real recém-aberta: os dados de exemplo da gateway (`subShowcase*`, `subMoney`) ficam desligados para ela. `?tema=escuro|claro` força o tema do perfil; `?popup=0` esconde o popup de verificação
da conta nova (para fotografar o estado vazio por baixo). Entrar por um formulário de login também funciona:
qualquer senha serve e a conta sai do endereço (`/central` vira admin, `/gerentes` gerente).
"Sair" vira `anon`. No console do navegador: `__mock.table("transactions")`, `__mock.setPersona("admin")`.

Os dados de exemplo ainda trazem produtos, links e cupons da Ana (o painel da sub não mostra mais essas telas;
as tabelas continuam no banco falso porque o admin ainda as lê).

## Capturas

```bash
node scripts/shot.mjs --url "/dashboard?persona=seller" --out /tmp/x.png --port 5311 \
  [--w 1440] [--h 900] [--full] [--tema escuro] [--persona admin] [--click "seletor"]... [--wait 900] [--wait-for "seletor"] [--scale 2] [--motion]
```

Usa o Playwright global e o Chromium já instalado (não baixa nada). Imprime os erros de console e de página
e os avisos `[mock]`; sai com código 2 se a tela quebrou. `--click` aceita seletor do Playwright
(`text=Exportar`, `role=button[name="Novo produto"]`) e pode repetir. As capturas saem com movimento reduzido
(sem animação no meio); use `--motion` para ligar. O aviso de cookies já vem aceito. A porta também pode vir de `SHOT_PORT`.
As fontes Funnel Display, Funnel Sans e IBM Plex Mono são servidas localmente (`fonts.ts`), então a captura sai com a fonte certa.

## Como é por dentro

| Arquivo | O que faz |
| --- | --- |
| `client.ts` | o `supabase` falso: `auth`, `from()`, `rpc()`, `functions.invoke`, `storage`, `channel` (não faz nada) |
| `core.ts` | persona, relógio (`ago(dias)`, `inDays(dias)`), imagens de exemplo (SVG em data URI), `uid("texto")` estável |
| `query.ts` | o construtor de consultas: `select` (com tabelas embutidas `a(b(c))`), `eq/neq/in/is/gt/gte/lt/lte/like/ilike/or/not/filter/contains`, `order/range/limit/single/maybeSingle`, `count`/`head`, `insert/update/delete/upsert` (valem em memória até recarregar) |
| `db.ts` | tabelas em memória e a imitação das políticas: seller e aluno só veem o que é deles; admin e gerente veem tudo |
| `fixtures/*.ts` | tabelas escritas à mão (a conta da Ana e o resto do mundo), todas com datas relativas a "agora" |
| `rpcs.ts`, `rpcs.staff.ts` | RPCs escritas à mão (números calculados das mesmas tabelas) |
| `generated/*.json` | o que o gerador produz: `world.json` (pessoas e produtos), `tables.json` (tabelas sem fixture à mão), `rpc.json` (RPCs geradas), `rpc-sources.json` (parser de cada RPC) |
| `gen/` | o gerador: lê `src/integrations/supabase/types.ts` e os tipos/parsers das telas e inventa valores pelo nome do campo |

Ordem de procura de uma RPC: função em `rpcs.ts`/`rpcs.staff.ts` → `generated/rpc.json` → se o nome é de escrita
(`admin_set_*`, `mark_*`, `request_*`…) responde `{ ok: true }` → senão devolve uma forma segura e avisa
`[mock] rpc sem fixture: nome` no console. Tabela desconhecida avisa `[mock] tabela sem fixture: nome`.
Edge function sem fixture responde sucesso e avisa também.

## Acrescentar ou corrigir dados

- **Tabela**: escreva `nome_da_tabela: () => [linhas]` num arquivo de `fixtures/` (ele já está espalhado em `handTables`
  no `fixtures/index.ts`). Colunas que faltarem são completadas com nulo/zero/falso. Sem fixture à mão a tabela usa
  14 linhas geradas, metade delas da Ana.
- **RPC com números coerentes**: escreva a função em `rpcs.ts` (`handlers`) lendo as tabelas com `table("…")`.
- **RPC de tela nova, só para abrir**: acrescente em `gen/rpc-types.json` de onde vem o formato
  (`"nome_da_rpc": "src/caminho/Arquivo.tsx#parseAlgo"`, aceita parser, schema zod, `interface` ou `type` usado naquele arquivo;
  `"[]arquivo#Tipo"` para lista; ou um objeto-molde) e rode `npm run mock:gen`.
  Atenção: o gerador usa o tipo que o parser DEVOLVE. Se o parser renomeia campos (snake_case → camelCase) a resposta gerada
  chega "pobre"; aí escreva à mão, como em `rpcs.staff.ts`.
- **Ajuste fino numa resposta gerada**: `tune["nome_da_rpc"] = (dados, args) => …` em `rpcs.ts`.
- **Pessoas, produtos, textos**: `gen/world.mjs`, depois `npm run mock:gen`.
- **Datas**: sempre relativas (`ago(3)` = três dias atrás); nos JSON gerados aparecem como `"@ago:3"` e são trocadas na carga.

## Limites conhecidos

- Os dados gerados (maior parte do admin) são plausíveis, não coerentes: totais dos cartões não batem com as linhas,
  a ficha aberta não é a da linha clicada, filtros e busca do servidor não filtram (a paginação só corta em `_page_size`).
- Nada é cobrado nem enviado: pagamento continua "indisponível" (o app não tem adquirente), vídeo de aula aponta para o YouTube (bloqueado na rede daqui).
- O que a tela pedir direto ao endereço do backend (`fetch`) recebe um "ok" vazio, sem sair para a rede.
- Realtime não existe: nada atualiza sozinho.
