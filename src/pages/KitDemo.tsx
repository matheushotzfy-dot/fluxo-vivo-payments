import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Link2, Moon, Pencil, Plus, Sun, Trash2 } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  Avatar, BalanceAgenda, BalanceCard, BalanceUp, BottomBar, BottomBarAction, BottomBarItem, Button, CapsuleBars, Card, CardBody, CardHead, Cell, Checkbox, CnRoot,
  ConfirmDialog, CopyField, DataTable, Delta, DetailList, Dialog, DotLabel, EmptyState, ErrorState, FeatureCard, Field, FilterChips, FormSection, GaugeArc, Icon, IconButton,
  IconChip, ICON_NAMES, Input, Kbd, Legend, LiveBadge, Menu, MenuItem, MenuLabel, MenuSeparator, MetricStrip, MixBar, Money, NavGroup, NavIsland, NavItem, NavUser, Notice,
  PageHeader, Pagination, PeriodSwitch, PillNav, ProgressTrack, RowList, SearchInput, SearchPill, Section, Segmented, Select, Shell, SkeletonRows, StatTile, StatusTag, Tabs,
  Textarea, ToastCard, ToggleRow, Toolbar, formatBRL,
  type CapsuleBar, type CnArea, type CnTheme, type Column, type SortState, type Tone,
} from "@/components/kit";

/**
 * Demonstração do kit (rota /kit, só em desenvolvimento). É a referência viva do DESIGN.md:
 * a primeira parte remonta o Início da maquete só com peças do kit; depois vem o catálogo.
 * Endereço aceita ?tema=claro|escuro e ?area=seller|admin|site.
 */

interface Sale { id: string; buyer: string; email: string; product: string; method: "Pix" | "Cartão 3x" | "Boleto"; status: "paga" | "pendente" | "recusada" | "reembolsada"; net: number; when: string }

const SALES: Sale[] = [
  { id: "a81f09c2", buyer: "Marcos Teixeira", email: "marcos@exemplo.com", product: "Método Escala Pro", method: "Pix", status: "paga", net: 278.42, when: "há 2 min" },
  { id: "c3d7e410", buyer: "Juliana Prado", email: "juliana@exemplo.com", product: "Mentoria Tráfego 360", method: "Cartão 3x", status: "paga", net: 452.18, when: "há 14 min" },
  { id: "5b20aa9e", buyer: "Rafael Nogueira", email: "rafael@exemplo.com", product: "Planilha Fluxo Fácil", method: "Boleto", status: "pendente", net: 43.7, when: "há 31 min" },
  { id: "0f6c1d77", buyer: "Camila Duarte", email: "camila@exemplo.com", product: "Método Escala Pro", method: "Pix", status: "recusada", net: 0, when: "há 48 min" },
  { id: "9e44b0a3", buyer: "Thiago Bessa", email: "thiago@exemplo.com", product: "Comunidade Lançadores", method: "Cartão 3x", status: "reembolsada", net: -91.3, when: "há 1 h" },
];

const STATUS: Record<Sale["status"], { tone: Tone; label: string; live?: boolean }> = {
  paga: { tone: "ok", label: "Paga" },
  pendente: { tone: "warn", label: "Pendente", live: true },
  recusada: { tone: "bad", label: "Recusada" },
  reembolsada: { tone: "bad", label: "Reembolsada" },
};
const METHOD = { Pix: { icon: "pix", tone: "teal" }, "Cartão 3x": { icon: "card", tone: "blue" }, Boleto: { icon: "boleto", tone: "slate" } } as const;

const DAYS = [1180, 1420, 980, 1260, 1510, 1730, 1340, 1120, 1290, 1650, 1880, 2140, 1560, 1210, 1380, 1490, 1720, 2050, 2380, 1840, 1460, 1320, 1610, 1930, 2260, 2840, 2120, 1540, 1705.35, 1040];
const PREV = [1050, 1180, 1010, 1120, 1300, 1480, 1260, 1090, 1150, 1380, 1520, 1700, 1420, 1160, 1230, 1310, 1480, 1690, 1880, 1610, 1350, 1240, 1420, 1600, 1820, 2080, 1790, 1420, 1500, 1380];
const BARS: CapsuleBar[] = DAYS.map((value, i) => {
  const d = new Date(2026, 10, 20 + i);
  const label = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  const peak = value === Math.max(...DAYS);
  return { value, label: i === 29 ? "hoje" : label, tipLabel: i === 29 ? "Hoje, parcial" : peak ? `Melhor dia · ${label}` : label, kind: i === 29 ? "partial" : d.getDay() === 0 || d.getDay() === 6 ? "soft" : undefined };
});

const SWATCHES = ["bg", "surface", "surface-2", "surface-3", "line", "ink", "ink-2", "ink-3", "ink-4", "abyss", "navy", "navy-2", "blue", "blue-2", "sky", "sky-hi", "sky-lo", "sky-soft", "ok-fill", "ok-soft", "warn-fill", "warn-soft", "bad-fill", "bad-soft"];

const PrizeArt = () => (
  <svg viewBox="0 0 210 158" width="164" height="124">
    <defs>
      <linearGradient id="kd-pl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#BFEAFF" /><stop offset=".5" stopColor="#57C7FF" /><stop offset="1" stopColor="#1B5BFF" /></linearGradient>
      <linearGradient id="kd-pl2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#D6F3FF" /></linearGradient>
      <linearGradient id="kd-gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFE7A8" /><stop offset="1" stopColor="#FFB020" /></linearGradient>
    </defs>
    <ellipse cx="105" cy="146" rx="62" ry="8" fill="#051230" opacity=".55" />
    <rect x="56" y="24" width="110" height="118" rx="20" fill="#0B2559" opacity=".6" />
    <rect x="50" y="18" width="110" height="118" rx="20" fill="url(#kd-pl)" />
    <rect x="60" y="28" width="90" height="98" rx="13" fill="url(#kd-pl2)" />
    <g transform="translate(105 64) rotate(45)"><rect x="-17" y="-17" width="15.5" height="15.5" rx="4.5" fill="#0B2559" /><rect x="1.5" y="-17" width="15.5" height="15.5" rx="7.75" fill="url(#kd-gd)" /><rect x="-17" y="1.5" width="15.5" height="15.5" rx="4.5" fill="#1B5BFF" /><rect x="1.5" y="1.5" width="15.5" height="15.5" rx="4.5" fill="#57C7FF" /></g>
    <rect x="78" y="98" width="54" height="6" rx="3" fill="#0B2559" opacity=".8" /><rect x="88" y="109" width="34" height="5" rx="2.5" fill="#0B2559" opacity=".3" />
    <path d="M60 41a13 13 0 0 1 13-13h28L60 82z" fill="#fff" opacity=".55" />
    <path d="M28 44l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="url(#kd-gd)" /><path d="M184 86l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#8BDBFF" />
    <circle cx="178" cy="34" r="5" fill="#FFB020" /><circle cx="36" cy="108" r="4" fill="#57C7FF" />
  </svg>
);

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <Section title={title} description={note}>{children}</Section>;
}

export default function KitDemo() {
  const [params, setParams] = useSearchParams();
  const theme = (params.get("tema") === "escuro" ? "dark" : "light") as CnTheme;
  const area = (["seller", "admin", "site"].includes(params.get("area") ?? "") ? params.get("area") : "seller") as CnArea;
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); next.set(key, value); setParams(next, { replace: true }); };

  const [period, setPeriod] = useState("30");
  const [metric, setMetric] = useState("liquido");
  const [view, setView] = useState("todas");
  const [methods, setMethods] = useState<string[]>(["pix"]);
  const [tab, setTab] = useState("resumo");
  const [screen, setScreen] = useState("transacoes");
  const [sort, setSort] = useState<SortState>({ key: "when", dir: "desc" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [toast, setToast] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bank, setBank] = useState<string>();
  const [auto, setAuto] = useState(true);
  const [email, setEmail] = useState("ana@exemplo");

  const columns = useMemo<Column<Sale>[]>(() => [
    { key: "buyer", header: "Cliente", primary: true, cell: (s) => <Cell lead={<Avatar name={s.buyer} shape="soft" />} main={s.buyer} sub={s.when} /> },
    { key: "product", header: "Produto", cell: (s) => s.product },
    { key: "method", header: "Forma", hideOnMobile: true, cell: (s) => <span className="cn-pay"><IconChip size="sm" tone={METHOD[s.method].tone}><Icon name={METHOD[s.method].icon} /></IconChip>{s.method}</span> },
    { key: "status", header: "Situação", cell: (s) => <StatusTag tone={STATUS[s.status].tone} live={STATUS[s.status].live}>{STATUS[s.status].label}</StatusTag> },
    { key: "net", header: "Você recebe", align: "end", sortable: true, mobileEnd: true, cell: (s) => <Money value={s.net} tone={s.net < 0 ? "bad" : s.status === "pendente" ? "muted" : "default"} /> },
    { key: "acoes", header: <span className="cn-sr">Ações</span>, actions: true, align: "end", width: "56px", cell: (s) => (
      <Menu label={`Ações da venda de ${s.buyer}`}>
        <MenuLabel>Venda #{s.id}</MenuLabel>
        <MenuItem icon={<Link2 />}>Copiar link do recibo</MenuItem>
        <MenuItem icon={<Download />}>Baixar comprovante</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 />} tone="danger">Reembolsar</MenuItem>
      </Menu>
    ) },
  ], []);

  const island = (
    <NavIsland brand={<BrandLogo size={34} withWordmark inverse plate={false} />} foot={<NavUser avatar={<Avatar name="Ana Ribeiro" />} name="Ana Ribeiro" status="Conta verificada" aria-label="Trocar de conta" />}>
      <NavGroup label="Operação">
        <NavItem icon={<Icon name="home" />} active>Início</NavItem>
        <NavItem icon={<Icon name="bag" />} badge={14}>Vendas</NavItem>
        <NavItem icon={<Icon name="wallet" />}>Financeiro</NavItem>
        <NavItem icon={<Icon name="box" />}>Produtos</NavItem>
      </NavGroup>
      <NavGroup label="Crescer">
        <NavItem icon={<Icon name="megaphone" />}>Marketing</NavItem>
        <NavItem icon={<Icon name="plug" />}>Integrações</NavItem>
      </NavGroup>
      <NavGroup label="Você">
        <NavItem icon={<Icon name="trophy" />} dot>Premiações</NavItem>
        <NavItem icon={<Icon name="user" />}>Minha conta</NavItem>
        <NavItem icon={<Icon name="support" />}>Suporte</NavItem>
      </NavGroup>
    </NavIsland>
  );
  const bottom = (
    <BottomBar>
      <BottomBarItem icon={<Icon name="home" />} active>Início</BottomBarItem>
      <BottomBarItem icon={<Icon name="bag" />}>Vendas</BottomBarItem>
      <BottomBarAction icon={<Icon name="pix" />}>Cobrar</BottomBarAction>
      <BottomBarItem icon={<Icon name="wallet" />}>Financeiro</BottomBarItem>
      <BottomBarItem icon={<Icon name="dots" data-solid />}>Mais</BottomBarItem>
    </BottomBar>
  );

  return (
    <CnRoot area={area} theme={theme} canvas hideValues={hidden} className="min-h-screen">
      <Shell nav={island} bottom={bottom}>
        <main className="cn-page">
          <PageHeader
            lead={<span className="cn-brand-tile md:!hidden"><BrandLogo size={28} plate={false} inverse /></span>}
            title="Boa tarde, Ana"
            subtitle={<>Sábado, 19 de dezembro<span className="max-md:hidden"> · suas vendas estão <b>18% acima</b> da semana passada</span></>}
            actions={<>
              <SearchPill placeholder="Buscar venda ou cliente" className="max-md:!hidden" />
              <IconButton label={hidden ? "Mostrar valores" : "Ocultar valores"} variant="float" size="lg" aria-pressed={hidden} onClick={() => setHidden((v) => !v)}><Icon name="eye" /></IconButton>
              <IconButton label="Notificações" variant="float" size="lg" count={3}><Icon name="bell" /></IconButton>
              <IconButton label={theme === "dark" ? "Tema claro" : "Tema escuro"} variant="float" size="lg" className="max-md:!hidden" onClick={() => set("tema", theme === "dark" ? "claro" : "escuro")}>{theme === "dark" ? <Sun /> : <Moon />}</IconButton>
              <span className="max-md:hidden"><Avatar name="Ana Ribeiro" size="lg" /></span>
            </>}
          />

          {/* ── Início remontado com o kit ── */}
          <div className="cn-grid">
            <BalanceCard className="cn-col-7 cn-rise" label="Disponível para saque" amount={<Money size="hero" value={128430.75} />}
              sub={<><span>A liberar <b className="cn-v">R$ 4.210,90</b></span><BalanceUp>R$ 3.842 hoje</BalanceUp></>}
              notch={{ label: "Abrir extrato financeiro", onClick: () => undefined }}
              actions={<>
                <Button variant="white" size="lg" bubble icon={<Icon name="pix" />}>Cobrar via Pix</Button>
                <Button variant="glass" size="lg" bubble icon={<Icon name="withdraw" />}>Sacar</Button>
              </>}
              aside={<BalanceAgenda title="A liberar" total="R$ 4.210,90" items={[
                { key: "1", weekday: "dom", day: 20, label: "Amanhã", value: "R$ 1.820,40" },
                { key: "2", weekday: "seg", day: 21, label: "Cartão 3x", value: "R$ 1.390,50" },
                { key: "3", weekday: "ter", day: 22, label: "Boletos", value: "R$ 1.000,00" },
              ]} />}
            />
            <div className="cn-col-5 flex min-w-0 flex-col gap-[14px]">
              <PeriodSwitch value={period} onChange={setPeriod} onPickDates={() => undefined}
                items={[{ value: "1", label: "Hoje" }, { value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }, { value: "90", label: "90 dias" }]} />
              <MetricStrip label="Resumo do período" className="flex-1" items={[
                { label: "Faturamento líquido", icon: <Icon name="chart" />, tone: "blue", value: <Money size="lg" value={48210.35} />, delta: { dir: "up", text: "12,4%" }, foot: "no período", spark: [12, 14, 22, 20, 16, 26, 38, 40, 52, 58] },
                { label: "Vendas pagas", icon: <Icon name="bag" />, tone: "sky", value: "184", delta: { dir: "up", text: "9,1%" }, foot: "6,1 por dia" },
                { label: "Ticket médio", icon: <Icon name="tag" />, tone: "amber", value: <Money size="lg" value={262.01} />, delta: { dir: "down", text: "1,8%" }, foot: "antes R$ 266,81" },
                { label: "Aprovação", icon: <Icon name="shield" />, tone: "teal", value: <>91,4<sub>%</sub></>, corner: <GaugeArc value={91.4} />, foot: <><DotLabel color="#0DB7A4" label="Pix" value="100%" /><DotLabel color="#1B5BFF" label="Cartão" value="78,2%" /></> },
              ]} />
            </div>

            <Card pad className="cn-col-8">
              <CardHead title="Faturamento" description="Últimos 30 dias, valor líquido por dia" action={<>
                <Segmented label="Valor" value={metric} onChange={setMetric} items={[{ value: "liquido", label: "Líquido" }, { value: "bruto", label: "Bruto" }]} />
                <Menu label="Mais opções do gráfico"><MenuItem icon={<Download />}>Baixar em CSV</MenuItem></Menu>
              </>} />
              <div className="mt-4 flex flex-wrap items-end gap-x-[18px] gap-y-2">
                <Money size="xl" value={48210.35} />
                <span className="mb-1.5"><Delta dir="up">12,4%</Delta></span>
                <Legend className="mb-1 md:ml-auto" items={[{ label: "Este período" }, { label: "30 dias anteriores", line: true }]} />
              </div>
              <CapsuleBars className="mt-[22px]" label="Faturamento líquido por dia, últimos 30 dias" data={BARS} compare={PREV} max={4000} labelEvery={5} formatValue={formatBRL} />
            </Card>

            <FeatureCard className="cn-col-4" title="Próxima premiação" description="Placa Oceano, a terceira da sua jornada" art={<PrizeArt />} figure="57" unit="%"
              figureNote={<><b>da meta</b>faltam <span className="cn-v">R$ 443 mil</span></>}
              action={<Button variant="soft" size="sm" iconEnd={<Icon name="arrow-right" size={15} />}>Ver premiações</Button>}>
              <ProgressTrack className="mt-4" value={57} label="Progresso da meta" steps={[{ label: "Onda", state: "done" }, { label: "Maré", state: "done" }, { label: "Oceano", state: "next" }]} />
            </FeatureCard>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-6">
            <h2 className="cn-h1">Catálogo do kit</h2>
            <span className="grow" />
            <Segmented label="Tema" value={theme === "dark" ? "escuro" : "claro"} onChange={(v) => set("tema", v)} items={[{ value: "claro", label: "Claro" }, { value: "escuro", label: "Escuro" }]} />
            <Segmented label="Área" value={area} onChange={(v) => set("area", v)} items={[{ value: "seller", label: "Seller" }, { value: "admin", label: "Admin (denso)" }, { value: "site", label: "Site" }]} />
          </div>

          <Block title="Tipografia, cores e ícones" note="Bricolage Grotesque 800 em títulos e números, Onest no texto, IBM Plex Mono só em código, ID e chave.">
            <Card>
              <CardBody className="grid gap-8 lg:grid-cols-2">
                <div className="flex flex-col gap-3">
                  <p className="cn-display">R$ 128.430</p>
                  <p className="cn-h1">Título de página, 31px</p>
                  <p className="cn-h2">Título de cartão, 19px</p>
                  <p className="cn-h3">Subtítulo, 14,5px, peso 650</p>
                  <p className="cn-body">Texto corrido, 14px. Frase curta, verbo no início, sem floreio.</p>
                  <p className="cn-small cn-muted">Apoio, 13px, em cinza-azulado.</p>
                  <p className="cn-eyebrow">Rótulo de coluna</p>
                  <p className="cn-code">whsec_8f2a…c41d</p>
                  <div className="flex flex-wrap items-end gap-6 pt-1">
                    <Money size="xl" value={48210.35} /><Money size="lg" value={262.01} /><Money size="md" value={278.42} /><Money value={-89.61} tone="bad" /><Money size="md" value={10} hidden />
                  </div>
                </div>
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-[repeat(6,minmax(0,1fr))] gap-2 sm:grid-cols-[repeat(8,minmax(0,1fr))]">
                    {SWATCHES.map((name) => (
                      <div key={name} className="flex min-w-0 flex-col gap-1">
                        <span className="h-10 rounded-[14px] shadow-[inset_0_0_0_1px_rgb(var(--cn-line))]" style={{ background: `rgb(var(--cn-${name}))` }} />
                        <span className="cn-micro cn-muted truncate">{name}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ICON_NAMES.map((name, i) => <IconChip key={name} tone={(["blue", "sky", "teal", "amber", "coral", "navy", "slate"] as const)[i % 7]}><Icon name={name} /></IconChip>)}
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <BrandLogo size={36} withWordmark />
                    <span className="rounded-[18px] bg-[#071A3F] px-4 py-2.5"><BrandLogo size={30} withWordmark inverse plate={false} /></span>
                    <Avatar name="Ana Ribeiro" size="lg" /><Avatar name="Ana Ribeiro" /><Avatar name="Marcos Teixeira" shape="soft" /><Avatar name="Juliana Prado" shape="soft" /><Avatar name="Camila Duarte" shape="soft" />
                  </div>
                </div>
              </CardBody>
            </Card>
          </Block>

          <Block title="Botões, etiquetas e alternadores" note="Tudo em pílula ou redondo. Uma ação principal por tela ou popup.">
            <Card>
              <CardBody className="flex flex-col gap-5">
                <div className="cn-wrap">
                  <Button variant="primary" icon={<Plus />}>Criar produto</Button>
                  <Button variant="ink">Solicitar saque</Button>
                  <Button>Exportar</Button>
                  <Button variant="soft" iconEnd={<Icon name="arrow-right" size={15} />}>Ver todas</Button>
                  <Button variant="ghost">Cancelar</Button>
                  <Button variant="danger">Apagar produto</Button>
                  <Button variant="danger-quiet">Revogar chave</Button>
                  <Button variant="primary" busy>Salvando</Button>
                  <Button disabled>Indisponível</Button>
                </div>
                <div className="cn-wrap">
                  <Button variant="primary" size="lg" bubble icon={<Icon name="pix" />}>Cobrar via Pix</Button>
                  <Button size="lg" bubble icon={<Icon name="withdraw" />}>Sacar</Button>
                  <Button size="sm" variant="primary">Pequeno</Button>
                  <Button size="sm">Pequeno</Button>
                  <IconButton label="Ocultar valores" variant="float" size="lg"><Icon name="eye" /></IconButton>
                  <IconButton label="Notificações" variant="secondary" count={3}><Icon name="bell" /></IconButton>
                  <IconButton label="Editar" variant="outline" size="sm"><Pencil /></IconButton>
                  <IconButton label="Mais" variant="soft" size="sm"><Icon name="dots" data-solid /></IconButton>
                  <SearchPill placeholder="Buscar venda ou cliente" />
                </div>
                <div className="cn-wrap">
                  <StatusTag tone="ok">Paga</StatusTag>
                  <StatusTag tone="warn" live>Pendente</StatusTag>
                  <StatusTag tone="bad">Reembolsada</StatusTag>
                  <StatusTag tone="info">Em análise</StatusTag>
                  <StatusTag>Rascunho</StatusTag>
                  <StatusTag tone="ok" size="sm">Paga</StatusTag>
                  <Delta dir="up">12,4%</Delta><Delta dir="down">1,8%</Delta><Delta dir="flat">igual</Delta>
                  <LiveBadge />
                  <CopyField value="a81f09c2-77e1-4c1b-9a10" label="ID da venda" display="a81f09c2…9a10" />
                  <Kbd>Ctrl K</Kbd>
                </div>
                <div className="flex flex-col gap-3">
                  <PillNav label="Telas de Vendas" value={screen} onChange={setScreen} items={[{ value: "transacoes", label: "Transações", icon: <Icon name="bag" /> }, { value: "links", label: "Links de pagamento", icon: <Link2 /> }, { value: "checkouts", label: "Checkouts", icon: <Icon name="card" /> }]} />
                  <Tabs label="Seções da conta" value={tab} onChange={setTab} items={[{ value: "resumo", label: "Resumo" }, { value: "taxas", label: "Taxas" }, { value: "docs", label: "Documentos", count: 2 }, { value: "hist", label: "Histórico" }]} />
                  <div className="cn-wrap">
                    <Segmented label="Situação" value={view} onChange={setView} items={[{ value: "todas", label: "Todas", count: 134 }, { value: "pagas", label: "Pagas" }, { value: "pendentes", label: "Pendentes" }]} />
                    <FilterChips label="Forma de pagamento" value={methods} onChange={setMethods} items={[{ value: "pix", label: "Pix" }, { value: "cartao", label: "Cartão" }, { value: "boleto", label: "Boleto", count: 12 }]} />
                  </div>
                </div>
              </CardBody>
            </Card>
          </Block>

          <Block title="Números e gráficos" note="StatTile, GaugeArc, ProgressTrack, MixBar e RowList. O gráfico cheio está no Início acima.">
            <div className="cn-grid">
              <MetricStrip className="cn-col-8 self-start" columns={4} label="Resumo das vendas" items={[
                { label: "Faturamento", icon: <Icon name="chart" />, value: <Money size="lg" value={18420.5} />, delta: { dir: "up", text: "8,2%" }, foot: "no período" },
                { label: "Pedidos", icon: <Icon name="box" />, tone: "navy", value: "64", foot: "9 hoje" },
                { label: "Reembolsos", icon: <Icon name="withdraw" />, tone: "coral", value: "3", delta: { dir: "down", text: "2" }, foot: "a menos" },
                { label: "Carregando", icon: <Icon name="tag" />, tone: "amber", value: "", loading: true },
              ]} />
              <Card pad className="cn-col-4">
                <CardHead title="Como te pagaram" description="Participação no faturamento" />
                <MixBar className="mt-5" label="Formas de pagamento" parts={[{ key: "Pix", value: 62, tone: "teal" }, { key: "Cartão", value: 31 }, { key: "Boleto", value: 7, tone: "amber" }]} />
                <RowList className="mt-3" items={[
                  { key: "pix", lead: <IconChip tone="teal" size="lg"><Icon name="pix" /></IconChip>, title: "Pix", sub: "118 vendas", end: <Money value={29890.42} />, endSub: "62%" },
                  { key: "card", lead: <IconChip tone="blue" size="lg"><Icon name="card" /></IconChip>, title: "Cartão", sub: "54 vendas", end: <Money value={14945.21} />, endSub: "31%" },
                ]} />
              </Card>
              <Card pad className="cn-col-4">
                <CardHead title="Medidores" description="Segmentos e barras" />
                <div className="mt-4 flex items-center gap-5">
                  <GaugeArc value={91.4} size={118} label="Aprovação" />
                  <div><p className="cn-tile-v">91,4<sub>%</sub></p><p className="cn-small cn-muted mt-1">aprovação no período</p></div>
                </div>
                <ProgressTrack className="mt-5" value={57} label="Meta" steps={[{ label: "Onda", state: "done" }, { label: "Maré", state: "done" }, { label: "Oceano", state: "next" }]} />
                <ProgressTrack className="mt-4" value={82} label="Limite usado" thin tone="warn" />
              </Card>
              <div className="cn-col-8 flex flex-col gap-4">
                <div className="cn-wrap items-start">
                  <ToastCard eyebrow="Venda aprovada" time="agora" title="Método Escala Pro" durationMs={9000} onClose={() => undefined}>você recebe <strong>R$ 278,42</strong></ToastCard>
                  <ToastCard eyebrow="Saque recusado" time="há 2 min" title="Confira a chave Pix" tone="bad" icon={<Icon name="close" />}>o banco devolveu <strong>R$ 500,00</strong></ToastCard>
                </div>
                <Notice title="Dica">Quem paga com Pix aprova <b>100%</b> das vezes. Deixe o Pix como primeira opção do checkout.</Notice>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Notice tone="warn" title="Conta em análise" actions={<Button size="sm">Ver documentos</Button>}>Você já pode montar o checkout; o saque abre depois da aprovação.</Notice>
                  <Notice tone="bad" title="Não foi possível salvar">O banco recusou a chave Pix. Confira os números e tente de novo.</Notice>
                </div>
              </div>
            </div>
          </Block>

          <Block title="Página de lista" note="Um cartão: barra de filtros, tabela e paginação. No celular cada linha vira ficha.">
            <Card>
              <Toolbar end={<><SearchInput label="Buscar vendas" /><Button icon={<Download />}>Exportar</Button></>}>
                <Segmented label="Situação" value={view} onChange={setView} items={[{ value: "todas", label: "Todas", count: 134 }, { value: "pagas", label: "Pagas" }, { value: "pendentes", label: "Pendentes" }]} />
              </Toolbar>
              <DataTable caption="Vendas do período" columns={columns} rows={SALES} rowKey={(s) => s.id} onRowClick={(s) => setSelected(s.id)} selectedKey={selected} sort={sort} onSortChange={setSort}
                empty={{ title: "Nenhuma venda neste período" }} />
              <Pagination page={page} pageSize={5} total={134} noun="vendas" onPageChange={setPage} />
            </Card>
          </Block>

          <Block title="Estados" note="Vazio, erro e carregando. Nunca esqueleto eterno nem vazio falso.">
            <div className="grid gap-[var(--cn-gap)] lg:grid-cols-3">
              <Card><EmptyState title="Nenhum produto ainda" text="Crie o primeiro produto para gerar o link do checkout." actions={<Button variant="primary" icon={<Plus />}>Criar produto</Button>} /></Card>
              <Card><ErrorState title="Não foi possível carregar as vendas" onRetry={() => undefined} /></Card>
              <Card><SkeletonRows rows={4} className="py-2" /></Card>
            </div>
          </Block>

          <Block title="Formulário, detalhe e popups" note="Campos de 52px com raio 18; rótulo em cima; erro diz como acertar.">
            <div className="cn-grid">
              <Card pad className="cn-col-8">
                <FormSection title="Dados para saque" description="Para onde o dinheiro vai quando você pede um saque.">
                  <div className="cn-form-cols">
                    <Field label="E-mail" error={email.includes(".") ? undefined : "Falta o final do endereço, como .com"}>{(c) => <Input {...c} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
                    <Field label="Banco" hint="O titular precisa ser o mesmo da conta.">{(c) => <Select {...c} value={bank} onValueChange={setBank} options={[{ value: "260", label: "Nubank", hint: "260" }, { value: "341", label: "Itaú", hint: "341" }, { value: "077", label: "Inter", hint: "077" }]} placeholder="Escolha o banco" />}</Field>
                  </div>
                  <Field label="Valor do saque">{(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" defaultValue="1.250,00" />}</Field>
                  <Field label="Observação" optional>{(c) => <Textarea {...c} placeholder="Aparece só para você" />}</Field>
                </FormSection>
                <FormSection title="Avisos" description="O que chega no seu e-mail.">
                  <ToggleRow title="Saque automático" description="Envia o saldo disponível todo dia às 9h." checked={auto} onCheckedChange={setAuto} />
                  <Checkbox label="Li e aceito os termos de uso" defaultChecked />
                  <div className="cn-wrap justify-end"><Button variant="ghost">Descartar</Button><Button variant="primary">Salvar alterações</Button></div>
                </FormSection>
              </Card>
              <Card pad className="cn-col-4">
                <CardHead title="Venda #a81f09c2" description="Pix, hoje às 14:32" action={<StatusTag tone="ok">Paga</StatusTag>} />
                <DetailList className="mt-3" items={[
                  { label: "Cliente pagou", value: <Money value={297} /> },
                  { label: "Taxa", value: <Money value={-18.58} /> },
                  { label: "Você recebe", value: <Money size="md" value={278.42} /> },
                  { label: "ID", value: <CopyField value="a81f09c2" label="ID" /> },
                ]} />
                <div className="cn-wrap mt-4">
                  <Button variant="primary" onClick={() => setFormOpen(true)}>Abrir popup</Button>
                  <Button variant="danger-quiet" onClick={() => setConfirmOpen(true)}>Confirmação</Button>
                </div>
              </Card>
            </div>
          </Block>

          <Block title="Barra de baixo (celular)" note="Flutuante, marinho, com o botão central Cobrar. Aparece sozinha até 760px; aqui está em modo estático.">
            <div className="max-w-[390px] pt-5">
              <BottomBar static>
                <BottomBarItem icon={<Icon name="home" />} active>Início</BottomBarItem>
                <BottomBarItem icon={<Icon name="bag" />}>Vendas</BottomBarItem>
                <BottomBarAction icon={<Icon name="pix" />}>Cobrar</BottomBarAction>
                <BottomBarItem icon={<Icon name="wallet" />}>Financeiro</BottomBarItem>
                <BottomBarItem icon={<Icon name="dots" data-solid />}>Mais</BottomBarItem>
              </BottomBar>
            </div>
          </Block>
        </main>
      </Shell>

      {toast && <ToastCard floating eyebrow="Venda aprovada" time="agora" title="Método Escala Pro" durationMs={9000} onClose={() => setToast(false)}>você recebe <strong>R$ 278,42</strong></ToastCard>}

      <Dialog open={formOpen} onOpenChange={setFormOpen} title="Cobrar via Pix" description="Gere um QR Code com o valor que você escolher." busy={busy}
        onSubmit={(e) => { e.preventDefault(); setBusy(true); window.setTimeout(() => { setBusy(false); setFormOpen(false); }, 900); }}
        footerLead="Taxa de 1,99% por cobrança"
        footer={<><Button variant="ghost" disabled={busy} onClick={() => setFormOpen(false)}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>Gerar cobrança</Button></>}>
        <Field label="Valor">{(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" defaultValue="297,00" />}</Field>
        <Field label="Descrição" optional>{(c) => <Input {...c} placeholder="Aparece para quem paga" />}</Field>
        <Notice>O Pix vence em 30 minutos. Depois disso é só gerar outro.</Notice>
      </Dialog>
      <ConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} tone="danger" title="Apagar este produto?" description="O link do checkout para de funcionar na hora. As vendas já feitas continuam no extrato." confirmLabel="Apagar produto" onConfirm={() => setConfirmOpen(false)} />
    </CnRoot>
  );
}
