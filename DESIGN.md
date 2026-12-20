# CoinPag — guia do desenho aprovado (19/12/2026)

Fonte da verdade do visual de todas as telas: site público, entrar/criar conta, painel do seller, premiações, produtos e admin. Se este guia e uma nota antiga do `AGENTS.md` discordarem sobre aparência, vale este guia. Regra de negócio, consultas, RPCs, rotas e textos que os testes fixam não mudam.

**Referências vivas (abra antes de desenhar):**
- `docs/design/referencia-inicio-seller.html` e as capturas `docs/design/referencia-inicio-computador.png`, `-celular.png`, `-pagina-inteira.png`: a maquete que o dono aprovou. Sua tela tem de parecer saída dela.
- Rota **`/kit`** (só em desenvolvimento): o Início remontado com o kit e o catálogo de peças. `/kit?tema=escuro`, `/kit?area=admin`. Olhe em 1440 e 390 px.

## 1. Direção

Aplicativo de banco, não painel de SaaS. O dono pediu "uau", "nada de UI padrão", "sem cara de feito por IA". O que dá a cara:

1. **Fundo azulado com profundidade** (`cn-canvas`: #E7EEF9 com brilhos azul claro e pontilhado) e **cartões brancos macios** por cima: raio 24 a 32, sombra suave tingida de azul, **sem fio de contorno**.
2. **Marinho em cena**: a ilha de navegação solta da borda, o cartão de saldo em degradê marinho → azul → azul claro com o entalhe do botão redondo, o cartão marinho de destaque, a barra de baixo do celular.
3. **Tudo redondo**: botões e filtros em pílula, botões de ícone em círculo, alternadores com polegar que desliza. Não existe barra de topo: busca, olho, sino e avatar são pílulas soltas sobre o fundo.
4. **Números grandes** em Bricolage Grotesque 800, com "R$" e centavos pequenos e apagados (`<Money>`).
5. **Gráficos cheios**: barras em cápsula com degradê, velocímetro de segmentos, barra de progresso com polegar. Nunca linha fina cinza sobre grade.
6. **Cor com função**: azul é ação e seleção; turquesa, âmbar e coral são só estado; cada número ou linha tem uma pastilha de ícone colorida (nunca cinza).

Sem verde de marca, sem roxo. Marca: losango do Pix em quatro módulos, um redondo; "coin" + "pag" em azul claro (`BrandLogo`).

## 2. Escopo: `data-cn`, prefixo `cn-` e o CSS legado

- **Toda tela embrulha a raiz em `<CnRoot area="seller|admin|site">`** (põe `data-cn`). Classe `cn-*`, token `--cn-*` e componente do kit só funcionam dentro dele. A casca (ilha, barra de baixo, fundo) é do orquestrador; a página começa em `<main className="cn-page">`.
- **CSS próprio da tela vai num arquivo ao lado dela** (`Vendas.css` junto de `Vendas.tsx`), com prefixo próprio e **todo seletor aninhado em `[data-cn]`** (`[data-cn] .vd-funil { … }`), usando só tokens `--cn-*`. Nada de CSS novo em `index.css`.
- **O legado não entra.** O plugin `postcss.cn-guard.cjs` tira `src/index.css`, `coinpag-seller.css` e `coinpag-admin.css` de dentro de `[data-cn]`: lá dentro o Tailwind vale como está escrito e somem o raio 8 px forçado, a classe com "border" repintada, o `box-shadow` zerado e as fontes forçadas.
- **Ordem:** `coinpag-base.css` entra entre componentes e utilitários do Tailwind, então utilitário no JSX vence a classe do kit (`className="cn-btn w-full"`). Nunca `!important` para vencer o kit.
- **Peça antiga dentro de tela nova** fica sem estilo; ponte temporária: `<div data-cn-old>`. Tela entregue não tem `data-cn-old`.
- **Portal escrito à mão** (fora do kit): `<div {...useCnAttrs()}>` no conteúdo e no véu, senão sai sem tokens.

**Áreas e tema.** As três áreas usam o MESMO visual. O tema segue a conta: `html.vp-noir` = escuro (marinho profundo, cartões azul-noite, mesmas formas); sem a classe, claro. `admin` é igual, só mais denso (`data-cn-density="compact"`: linha de tabela de 50 px). `site` (landing, login) é a mesma família e pode montar cenas inteiras em marinho/degradê. Use sempre tokens: cor fixa em hex só dentro de cena marinho/degradê, que é igual nos dois temas.

## 3. Tokens (`src/styles/coinpag-base.css`)

Cores são trios RGB: `rgb(var(--cn-ink))`, `rgb(var(--cn-blue) / .2)`; no Tailwind `bg-cn-surface`, `text-cn-ink-3`, `rounded-cn-lg`, `shadow-cn-1`.

| Token | Claro | Uso |
|---|---|---|
| `bg` | #E7EEF9 | fundo da página (use `cn-canvas`, que soma os brilhos) |
| `surface` | #FFFFFF | cartão, popup, menu (escuro: #0B1B42) |
| `surface-2` | #F3F7FD | poço: campo, trilho de alternador, linha de configuração |
| `surface-3` | #EAF2FF | hover de linha, botão suave |
| `line` / `line-strong` | #E3EAF6 / #CDD9EE | separador de linha dentro do cartão; contorno de campo |
| `ink` / `ink-2` / `ink-3` / `ink-4` | #0A1A3B / #33456B / #6B7A99 / #9AA7C2 | título e número / texto / apoio / eixo e rótulo de coluna |
| `abyss` / `navy` / `navy-2` / `navy-3` | #051230 / #071A3F / #0B2559 / #113278 | cenas em marinho |
| `blue` / `blue-2` | #1B5BFF / #3478FF | preenchimento de ação |
| `blue-ink` | #1B5BFF (escuro: #7ABEFF) | azul como TEXTO, link e ícone |
| `blue-soft`, `sky-soft` | #E3EDFF, #E1F5FF | fundos suaves |
| `sky` / `sky-hi` / `sky-lo` | #2FB4FF / #57C7FF / #8BDBFF | azul claro: brilho, foco, degradês |
| `ok` + `ok-soft` + `ok-fill` | #06695E, #D9F7F2, #0DB7A4 | turquesa: paga, aprovado, subiu |
| `warn` + `-soft` + `-fill` | #8A5300, #FFF3D6, #FFB020 | âmbar: pendente, atenção, novidade |
| `bad` + `-soft` + `-fill` | #B3213A, #FFE6EA, #FF5D73 | coral: recusado, reembolso, caiu, erro |

Degradês da marca (copie estes, não invente outros): ação `linear-gradient(100deg,#2168FF,#2F9BFF)`; polegar e botão `ink` `linear-gradient(100deg,#0B2559,#1B5BFF)`; bolha de ícone `linear-gradient(135deg,#57C7FF,#1B5BFF)`; barra `linear-gradient(180deg,#63CCFF,#2F86FF 55%,#1550EE)`; cena marinho `linear-gradient(165deg,#0B2559,#071A3F 60%,#051230)` com dois brilhos radiais (veja `.cn-feature`).

Medidas: raios `--cn-r-xs` 10, `-sm` 14, `-md` 18 (campo, linha), `-tile` 24 (cartão de número), `-lg` 26 (cartão), `-xl` 32 (saldo, popup), pílula 999. Alturas: 36 / 44 / 52. Respiro de cartão `--cn-pad` 22, distância entre cartões `--cn-gap` 20, margem da página 30 (celular: 18 / 14 / 16). Ilha `--cn-side` 248. Sombras: `--cn-shadow-1` cartão, `-2` cartão sob o mouse, `-3` popup e menu; `--cn-ring` anel azul de hover da busca. Movimento: `--cn-ease`, `--cn-spring` (polegares), 150 / 220 / 320 ms.

**Tipografia.** Bricolage Grotesque 800 (`--cn-font-display`) em títulos e números; Onest (`--cn-font-text`) no texto, com números tabulares (`cn-num`); IBM Plex Mono só em código, ID e chave. `cn-display` (cena do site, até 84 px), `cn-h1` 31 px (22 no celular), `cn-h2` 19 px, `cn-h3` 14,5 px peso 650, `cn-body` 14, `cn-small` 13, `cn-micro` 11,5, `cn-eyebrow` (caixa alta 11 px, só rótulo de coluna e de seção da ilha). Texto em caixa normal; título com letter-spacing negativo já vem das classes.

## 4. Kit (`import { … } from "@/components/kit"`)

| Peça | Arquivo | Para quê |
|---|---|---|
| `CnRoot`, `useCnAttrs` | `CnRoot.tsx` | escopo; `canvas` pinta o fundo; `hideValues` desfoca todo `Money` e `.cn-v` |
| `Icon`, `IconChip`, `ICON_NAMES` | `Icon.tsx` | ícones próprios (duotone) e a pastilha colorida |
| `Button`, `IconButton` | `Button.tsx` | pílula e círculo |
| `Field`, `Input`, `Textarea`, `SearchInput`, `Checkbox`, `Switch`, `ToggleRow`, `FormSection` | `Field.tsx` | formulário |
| `Select` | `Select.tsx` | lista de escolha |
| `Tabs`, `Segmented`, `PeriodSwitch`, `FilterChips`, `Toolbar` | `Tabs.tsx` | alternadores com polegar deslizante |
| `Card`, `CardHead`, `CardBody`, `CardFoot`, `Section`, `DetailList`, `RowList` | `Surface.tsx` | superfícies |
| `BalanceCard`, `BalanceAgenda`, `BalanceUp`, `GlassChip`, `FeatureCard` | `Signature.tsx` | peças de assinatura |
| `StatTile`, `MetricStrip`, `Delta`, `Meter` | `Metrics.tsx` | números |
| `CapsuleBars`, `Legend`, `GaugeArc`, `ProgressTrack`, `Sparkline`, `MixBar`, `DotLabel`, `LiveBadge` | `Charts.tsx` | gráficos |
| `DataTable`, `Cell`, `Pagination` | `DataTable.tsx`, `Pagination.tsx` | lista |
| `EmptyState`, `ErrorState`, `Skeleton`, `SkeletonRows`, `Spinner`, `Notice`, `ToastCard` | `States.tsx` | estados e avisos |
| `Dialog`, `ConfirmDialog` | `Dialog.tsx` | popup (folha de baixo no celular) |
| `Menu`, `MenuItem`, `MenuLabel`, `MenuSeparator` | `Menu.tsx` | menu suspenso |
| `Shell`, `NavIsland`, `NavGroup`, `NavItem`, `NavUser`, `BottomBar`, `BottomBarItem`, `BottomBarAction`, `SearchPill`, `PillNav` | `Nav.tsx` | casca e navegação |
| `StatusTag`, `Money`, `formatBRL`, `Avatar`, `CopyField`, `Kbd` | `StatusTag.tsx`, `Money.tsx`, `Misc.tsx` | miúdos |

```tsx
// Botões: uma ação `primary` por tela ou popup.
<Button variant="primary" icon={<Plus />}>Criar produto</Button>      // degradê azul
<Button>Exportar</Button>                                              // branco com sombra (padrão)
<Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" size={15} />}>Ver todas</Button>
<Button variant="ghost">Cancelar</Button>  <Button variant="danger">Apagar produto</Button>
<Button variant="white" size="lg" bubble icon={<Icon name="pix" />}>Cobrar via Pix</Button>   // sobre degradê
<Button variant="glass" size="lg" bubble icon={<Icon name="withdraw" />}>Sacar</Button>      // sobre degradê
<IconButton label="Notificações" variant="float" size="lg" count={3}><Icon name="bell" /></IconButton>  // solto no fundo
<IconButton label="Editar" variant="outline" size="sm"><Pencil /></IconButton>                           // dentro de cartão

// Campos: `Field` liga rótulo, ajuda e erro ao controle.
<Field label="E-mail" error={erro}>{(c) => <Input {...c} type="email" />}</Field>
<Field label="Valor">{(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" />}</Field>
<Field label="Banco">{(c) => <Select {...c} value={v} onValueChange={setV} options={[{ value: "260", label: "Nubank" }]} />}</Field>
<ToggleRow title="Saque automático" description="Todo dia às 9h." checked={on} onCheckedChange={setOn} />

// Alternadores.
<PeriodSwitch value={p} onChange={setP} onPickDates={abrir} items={[{ value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }]} />
<Tabs label="Seções da conta" value={aba} onChange={setAba} items={[{ value: "resumo", label: "Resumo" }, { value: "docs", label: "Documentos", count: 2 }]} />
<Segmented label="Valor" value={m} onChange={setM} items={[{ value: "liquido", label: "Líquido" }, { value: "bruto", label: "Bruto" }]} />
<FilterChips label="Forma" value={formas} onChange={setFormas} items={[{ value: "pix", label: "Pix" }, { value: "cartao", label: "Cartão" }]} />
<PillNav label="Telas de Vendas" value="links" items={[{ value: "transacoes", label: "Transações", to: "/vendas" }, { value: "links", label: "Links", to: "/vendas/links" }]} />

// Dinheiro: sempre <Money>. hero 66 px (só no saldo), xl 38, lg 29, md 19, sm no texto e na tabela.
<Money size="lg" value={48210.35} />   <Money cents={-8961} tone="bad" />   <Money value={10} hidden />

// Números.
<MetricStrip label="Resumo do período" columns={2} items={[
  { label: "Faturamento líquido", icon: <Icon name="chart" />, tone: "blue", value: <Money size="lg" value={48210.35} />, delta: { dir: "up", text: "12,4%" }, foot: "no período", spark: serie },
  { label: "Aprovação", icon: <Icon name="shield" />, tone: "teal", value: <>91,4<sub>%</sub></>, corner: <GaugeArc value={91.4} />, foot: <DotLabel color="#0DB7A4" label="Pix" value="100%" /> },
]} />
<CapsuleBars label="Faturamento por dia" data={[{ label: "15/12", value: 2840 }, { label: "hoje", value: 1040, kind: "partial" }]} compare={anterior} formatValue={formatBRL} />
<ProgressTrack value={57} label="Meta" steps={[{ label: "Onda", state: "done" }, { label: "Oceano", state: "next" }]} />
<MixBar label="Formas de pagamento" parts={[{ key: "Pix", value: 62, tone: "teal" }, { key: "Cartão", value: 31 }, { key: "Boleto", value: 7, tone: "amber" }]} />

// Assinatura.
<BalanceCard label="Disponível para saque" amount={<Money size="hero" value={saldo} />}
  sub={<><span>A liberar <b className="cn-v">R$ 4.210,90</b></span><BalanceUp>R$ 3.842 hoje</BalanceUp></>}
  notch={{ label: "Abrir extrato financeiro", as: Link, to: "/financeiro/saques" }}
  actions={<>…botões white e glass…</>}
  aside={<BalanceAgenda title="A liberar" total="R$ 4.210,90" items={[{ key: "1", weekday: "dom", day: 20, label: "Amanhã", value: "R$ 1.820,40" }]} />} />
<FeatureCard title="Próxima premiação" description="Placa Oceano" art={<svg … />} figure="57" unit="%" figureNote={<><b>da meta</b>faltam R$ 443 mil</>}
  action={<Button variant="soft" size="sm">Ver premiações</Button>}><ProgressTrack … /></FeatureCard>
<ToastCard eyebrow="Venda aprovada" time="agora" title="Método Escala Pro" durationMs={9000} onClose={fechar}>você recebe <strong>R$ 278,42</strong></ToastCard>

// Estados e etiquetas.
<StatusTag tone="ok">Paga</StatusTag>  <StatusTag tone="warn" live>Pendente</StatusTag>  <Delta dir="up">12,4%</Delta>
<EmptyState title="Nenhum produto ainda" text="Crie o primeiro para gerar o link." actions={<Button variant="primary">Criar produto</Button>} />
<ErrorState title="Não foi possível carregar as vendas" onRetry={refetch} retrying={isFetching} />
<Notice tone="warn" title="Conta em análise">O saque abre depois da aprovação.</Notice>
<Avatar name="Ana Ribeiro" size="lg" />   <Avatar name="Marcos Teixeira" shape="soft" />   // soft: cor sai do nome
<IconChip tone="teal"><Icon name="pix" /></IconChip>   <CopyField value={id} label="ID da venda" />
```

Ícones: `<Icon name="…" />` tem os da maquete (`home, bag, wallet, box, megaphone, plug, trophy, user, support, search, eye, bell, arrow-up-right, arrow-up, arrow-down, arrow-right, withdraw, check, close, chevrons, calendar, card, boleto, pix, tag, chart, shield, dots, bulb`). Use-os na navegação, nos números e nas formas de pagamento; para o resto, `lucide-react` (dentro do escopo já sai com traço 1,8). Tons de pastilha: `blue, sky, teal, amber, coral, navy, slate`. Pix = `teal`, cartão = `blue`, boleto = `slate` ou `amber`.

## 5. Receitas de tela

**Grade.** `<main className="cn-page">` (largura máx. 1480; `cn-page--narrow cn-page--center` para formulário). Dentro, `cn-grid` de 12 colunas com `cn-col-3…9` (viram uma coluna até 1100 px). Entrada em cascata: `className="cn-rise" style={{ "--d": n }}` nos blocos de cima.

**5.1 Início.** `PageHeader` (saudação, frase com um `<b>` em azul; à direita `SearchPill`, olho, sino, avatar) → `cn-grid`: `BalanceCard` (`cn-col-7`) + coluna (`cn-col-5`) com `PeriodSwitch` e `MetricStrip` de 4 → `Card` do gráfico (`cn-col-8`: `CardHead` com `Segmented` e `Menu`, `Money xl` + `Delta` + `Legend`, `CapsuleBars`) + `FeatureCard` (`cn-col-4`) → `Card` das últimas vendas (`cn-col-8`) + coluna com `MixBar`/`RowList`. É a maquete; não reordene.

**5.2 Página de lista** (Vendas, Produtos, Saques, Sellers):
```tsx
<main className="cn-page">
  <PageHeader title="Vendas" subtitle="Tudo que entrou no período." stack actions={<Button variant="primary" icon={<Plus />}>Novo link</Button>} />
  <PillNav label="Telas de Vendas" value="transacoes" items={telas} />          {/* só se a seção tem mais de uma tela */}
  <MetricStrip label="Resumo das vendas" columns={4} items={numeros} />        {/* cada número com ícone e cor diferentes */}
  <Card>
    <Toolbar end={<><SearchInput label="Buscar vendas" value={q} onChange={…} /><Button icon={<Download />}>Exportar</Button></>}>
      <Segmented label="Situação" value={view} onChange={setView} items={situacoes} />
    </Toolbar>
    <DataTable caption="Vendas do período" columns={cols} rows={rows} rowKey={(r) => r.id} onRowClick={abrir}
      loading={isLoading} error={isError ? { title: "Não foi possível carregar as vendas", onRetry: refetch } : null} empty={{ title: "Nenhuma venda neste período" }} />
    <Pagination page={page} pageSize={20} total={total} noun="vendas" onPageChange={setPage} />
  </Card>
</main>
```
Colunas: a primeira é `primary` com `<Cell lead={<Avatar shape="soft" name={…} />} main={…} sub={…} />`; forma de pagamento com `IconChip size="sm"` + texto (`className="cn-pay"`); situação com `StatusTag`; dinheiro `align: "end"` com `<Money>` e `mobileEnd` (no celular vai para o canto da ficha); menu ⋯ em `actions`. Lista de cartões (produtos, checkouts) também é permitida, mas cada cartão precisa de imagem/cor própria: nunca uma grade de cartões brancos idênticos com ícone e três linhas.

**5.3 Detalhe.** `PageHeader` com `back`, `status={<StatusTag …/>}` e ações → `cn-grid`: conteúdo principal em `cn-col-8` (cartões com `CardHead`), lateral `cn-col-4` com `Card pad` + `DetailList` (valores com `Money`, IDs com `CopyField`). Se o detalhe tem um número que manda (saldo do seller, total da venda), ele abre a tela num `BalanceCard` sem `notch` ou num `Card variant="tint"` com `Money xl`.

**5.4 Formulário de página.** `cn-page cn-page--narrow` → `Card pad` → uma `FormSection` por assunto (título e explicação à esquerda, campos à direita; `cn-form-cols` para dois campos lado a lado) → última linha com `ghost` + `primary` à direita. Configuração liga/desliga é `ToggleRow`. Erro de campo no próprio `Field`; erro de envio num `Notice tone="bad"` acima dos botões.

**5.5 Popup.**
```tsx
<Dialog open={open} onOpenChange={setOpen} title="Cobrar via Pix" description="Gere um QR Code com o valor." size="md" busy={busy} error={erro}
  onSubmit={enviar} footerLead="Taxa de 1,99%" footer={<><Button variant="ghost" onClick={fechar}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>Gerar cobrança</Button></>}>
  <Field label="Valor">{(c) => <Input {...c} size="lg" money prefix="R$" />}</Field>
</Dialog>
<ConfirmDialog open={c} onOpenChange={setC} tone="danger" title="Apagar este produto?" description="O link para de funcionar na hora." confirmLabel="Apagar produto" onConfirm={apagar} />
```
Tamanhos: sm 430, md 520, lg 680, xl 920. Só o corpo rola. Enquanto `busy`, X, Esc e clique fora ficam travados. O botão diz o verbo ("Gerar cobrança"), nunca "Confirmar". Nunca `AlertDialog`, `window.confirm` ou `window.prompt`.

**5.6 Admin, tabela densa.** `<CnRoot area="admin">` já aperta linhas e respiros. Mesma receita da lista, com `MetricStrip columns={4}` (ou 5) e a tabela com mais colunas; coluna secundária leva `hideOnMobile`. As seções do admin ficam na ilha (uma `NavItem` por seção, em `NavGroup`s); as telas de cada seção vão num `PillNav` no topo da página, nunca em submenu dentro da ilha. Fila "esperando você" é `RowList` com `IconChip` e `Button soft` por linha. Ação sensível continua pedindo senha (`useSensitiveConfirm`), agora dentro do `Dialog` do kit.

**5.7 Página pública (landing, login, cadastro, status).** `<CnRoot area="site" canvas>`. Topo em cena: degradê do saldo ou marinho (`cn-feature` como base), título em `cn-display`, um `Button white lg bubble` e, ao lado, peças REAIS do kit montadas como produto (um `BalanceCard`, um `ToastCard`, um `StatTile`), com dados de exemplo avisados. Seções seguintes em cartões brancos sobre o `cn-canvas`. Login/cadastro: cartão branco raio 32 com os campos do kit e, ao lado, uma cena marinho. Nada de captura de tela, nada de grade de três cartões com ícone, título e parágrafo.

## 6. Celular (até 760 px)

- A ilha some e entra a **barra de baixo** flutuante marinho (`BottomBar`): dois itens, o botão central em losango (`BottomBarAction`, "Cobrar"), mais dois; o último é "Mais" e abre uma folha. A casca já reserva o espaço; conteúdo fixo seu fica acima de `bottom: 114px`.
- De 761 a 1100 px a ilha vira trilho de 78 px só com ícones; a grade já é uma coluna.
- No topo ficam o ladrilho da marca (`cn-brand-tile`), o título de 22 px e no máximo dois botões redondos; a busca vai para dentro do "Mais".
- `Dialog` vira **folha solta** que sobe de baixo (raio 30, alça, botões de 48 px lado a lado). Menu longo também vira folha: use `Dialog`, não `Menu`.
- `DataTable` vira fichas: `primary` em cima, `mobileEnd` no canto, o resto "rótulo: valor"; esconda o que sobra com `hideOnMobile`. Com `onRowClick`, esconda também a coluna de ações e ponha-as no detalhe.
- `MetricStrip` cai para 2 colunas; `Toolbar` empilha; `FilterChips scroll` rola de lado. Alvo de toque mínimo 44 px. Nada de rolagem lateral na página.

## 7. Movimento

Entrada dos blocos: `cn-rise` (sobe 14 px, 700 ms, cascata de 70 ms). Barras crescem de baixo (900 ms, 18 ms entre barras). Polegares deslizam com mola (320 ms). Cartão de número e botão sobem 1 a 3 px no hover; botão encolhe a 97% no clique. Aviso entra com mola de baixo. Popup aparece no lugar (sobe 10 px), nunca voa do botão. `prefers-reduced-motion` desliga tudo (já na base). Não anime layout nem faça nada piscar sem ser estado "ao vivo".

## 8. Proibido

- UI padrão de SaaS: barra de topo de ponta a ponta, menu lateral branco colado na borda, cartão branco com fio fino cinza e sombra nenhuma, tabela com faixa cinza no cabeçalho, botão retangular de raio 6 a 8.
- Ícone em quadradinho cinza; grade de cartões idênticos (ícone, título, três linhas); linha fina cinza como gráfico; "hero" com grade de três vantagens.
- Emoji em qualquer texto de interface. Verde ou roxo como cor de marca (turquesa só como estado "ok").
- **Qualquer semelhança de esqueleto com a Vemprapay:** rail branco de 272 px, submenu com linha pontilhada, cartão verde de saldo, pílulas `vp-*`, faixa de quatro células separadas por fio. Não copie estrutura de tela antiga: remonte pela receita.
- Restos do desenho recusado: laje com guilhochê, fio azul de 2 px como marca de ativo, cantos chanfrados, Chakra Petch/Funnel, grafite.
- Mais de um `primary`, mais de um `BalanceCard` ou `FeatureCard` por tela. Cartão dentro de cartão. Sombra preta ou cinza (a sombra é sempre azulada, vem dos tokens).
- Dinheiro fora do `<Money>`/`formatBRL`; cor em hex fora de cena marinho; texto que promete o que o produto não faz.

## 9. Armadilhas do legado

| Fora do escopo acontece | Dentro de `[data-cn]` |
|---|---|
| `button`/`input`/`select`/`[role=tab]` com raio 8 px `!important` | não se aplica; use o kit ou `rounded-cn-*` |
| classe com "border" no nome repintada; `box-shadow: none !important` em quase tudo | não se aplica; `border-*` e `shadow-cn-1/2/3` valem |
| `.rounded-xl/2xl` com raio menor e borda; `.grid-cols-3` vira 2 colunas; `thead th` em caixa alta | não se aplica |
| `.fixed.inset-0[aria-hidden]` invisível (véu de popup) | o véu do kit leva `data-cn` |
| fontes forçadas (Chakra Petch, Figtree, Manrope) | não se aplica; vêm dos tokens |
| peça antiga (`vp-*`, `cd-*`, `ax-*`) perde o estilo | refaça com o kit; ponte: `data-cn-old` |

Continuam valendo: grade com filho que pode estourar precisa de `grid-cols-[minmax(0,1fr)]`; `hidden`/`max-md:hidden` do Tailwind vencem classe `cn-*` com `display` (utilitário vem depois); `toLocaleString` traz espaço não separável (`formatBRL` usa espaço comum); canais realtime usam `uniqueChannelName`; toast `custom` do sonner não recebe largura (o `ToastCard` define a dele). O guarda só cobre três folhas: CSS antigo de OUTRA folha com seletor global (`auth.css`, `support.css`, `landing.css`) ainda alcança tela nova; ao refazer a tela, pare de importar a folha antiga dela. Tela fora da casca (editor de produto, construtores) chama `useSellerSkin()` para o tema e embrulha a raiz em `<CnRoot area="seller" canvas>`.

## 10. Arquivos compartilhados (só o orquestrador altera)

`src/styles/coinpag-base.css`, `src/components/kit/**`, `postcss.cn-guard.cjs`, `postcss.config.js`, `tailwind.config.ts`, `index.html`, o topo (`@import`) de `src/index.css`, `src/components/BrandLogo.tsx`, `public/favicon.svg`, `src/pages/KitDemo.tsx`, `src/test/kit.test.tsx`, `src/App.tsx` (rotas), a casca (`DashboardLayout`, `seller-shell/**`, casca do admin), `vite.config.ts`, `package.json`, `src/dev/mock/**`, `scripts/shot.mjs`, `docs/design/**` e este `DESIGN.md`. Faltou uma peça ou um token? Componha na sua tela com as classes `cn-*` e os tokens, no CSS ao lado dela, e anote no relatório; quem cuida da base decide se sobe para o kit.

## 11. Classes `cn-*` para compor

Tela: `cn-canvas`, `cn-page` (`--narrow`, `--center`), `cn-grid` + `cn-col-3…9`, `cn-stack` (`--tight`), `cn-row`, `cn-wrap`, `cn-head*`, `cn-section-head`, `cn-rise`.
Texto: `cn-display`, `cn-h1/h2/h3`, `cn-lead`, `cn-body`, `cn-small`, `cn-micro`, `cn-eyebrow`, `cn-muted`, `cn-faint`, `cn-num`, `cn-code`, `cn-link`, `cn-sr`, `cn-v` (valor que o "ocultar valores" desfoca).
Superfície: `cn-card` (`--pad`, `--tint`, `--quiet`, `--flat`, `--lift`), `cn-card-head/end/body/foot`, `cn-feature`, `cn-glass`, `cn-glasschip`, `cn-dl`, `cn-list`.
Ação: `cn-btn` + `--primary|soft|ghost|ink|danger|danger-quiet|white|glass|float|outline`, `--sm|--lg`, `--icon`, `--bubble`, `--block`; `cn-searchpill`, `cn-pillnav`.
Campo: `cn-field`, `cn-label`, `cn-hint`, `cn-error`, `cn-input` (`--sm|--lg|--money`), `cn-textarea`, `cn-select`, `cn-group` + `cn-affix`, `cn-search`, `cn-check`, `cn-switch`, `cn-toggle-row`, `cn-form-section`, `cn-form-cols`.
Escolha: `cn-tabs`/`cn-tab`, `cn-seg`/`cn-seg-item`, `cn-period`, `cn-chips`/`cn-chip`, `cn-count`, `cn-toolbar`.
Dado: `cn-tag[data-tone]`, `cn-money[data-size]`, `cn-delta[data-dir]`, `cn-ic[data-tone]`, `cn-tiles`/`cn-tile`, `cn-track`, `cn-steps`, `cn-bars`, `cn-legend`, `cn-mixbar`, `cn-dotlabel`, `cn-live`, `cn-table`, `cn-cell*`, `cn-pay`, `cn-pager`.
Estado e flutuante: `cn-empty`, `cn-skel`, `cn-notice[data-tone]`, `cn-toast`, `cn-overlay`, `cn-dialog[data-size]`, `cn-menu*`.
Miúdos: `cn-avatar`, `cn-kbd`, `cn-copy`, `cn-brand-tile`.

Estado sempre por atributo (`aria-pressed`, `aria-selected`, `aria-current`, `aria-invalid`, `data-state`, `data-tone`), nunca por classe extra.

## 12. Conferência antes de entregar

1. `npx tsc --noEmit -p tsconfig.app.json` sem erros e os testes da sua área passando.
2. A tela capturada em 1440 e 390 px, claro e escuro, posta lado a lado com `docs/design/referencia-inicio-computador.png`: mesma família? Sem rolagem lateral, sem `data-cn-old` sobrando.
3. Teclado: Tab chega em tudo, o foco aparece (anel azul claro), Esc fecha popup e menu.
4. Um `primary`, no máximo um `BalanceCard` e um `FeatureCard`, nenhum item da seção 8, todo dinheiro em `<Money>`.
