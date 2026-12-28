/**
 * Navegação do painel da operação (admin da CoinPag Sub) e regras puras da casca (sem React), para o painel e os
 * testes usarem o mesmo código. Quem pode abrir cada aba vem de `employeeAccess` (uma fonte só): admin abre tudo,
 * staff só o que está marcado (mais "Suporte" quando tem a permissão `view_support`).
 *
 * Menu da maquete aprovada (`docs/design/sub/admin-*.html`, 28/12/2026): Operação, Risco, Financeiro e Plataforma.
 * Telas com mais de uma parte têm "vistas" (`?tab=<id>&v=<vista>`). Endereços antigos (`?tab=sellers`,
 * `?tab=medpix`…) continuam abrindo a tela nova certa por `LEGACY_TABS`.
 */
import {
  Activity, ArrowLeftRight, Ban, Building2, ChartColumn, CircleDollarSign, FileClock, Gauge, Inbox, Landmark, Layers,
  LayoutDashboard, Megaphone, MessageSquare, Radar, ScrollText, SendToBack, Settings, ShieldAlert, UserCog, Users,
  type LucideIcon,
} from "lucide-react";
import { differenceInCalendarDays, endOfDay, startOfDay, subDays } from "date-fns";

export interface NavView { id: string; label: string }
export interface NavItem { id: string; label: string; icon: LucideIcon; employeeAccess: boolean; views?: NavView[] }
export interface NavSection { id: string; label: string; items: NavItem[] }

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "ops", label: "Operação",
    items: [
      { id: "overview", label: "Visão geral", icon: LayoutDashboard, employeeAccess: false },
      { id: "approvals", label: "Fila de aprovações", icon: Inbox, employeeAccess: false, views: [
        { id: "kyb", label: "KYB das gateways" }, { id: "owner", label: "KYC do titular" }, { id: "money", label: "Saques e devoluções" }, { id: "staff", label: "Pedidos da equipe" },
      ] },
      { id: "gateways", label: "Gateways clientes", icon: Building2, employeeAccess: false, views: [
        { id: "all", label: "Todas" }, { id: "volume", label: "Por volume" }, { id: "inactive", label: "Sem movimento" },
      ] },
      { id: "subaccounts", label: "Subcontas", icon: Users, employeeAccess: false },
      { id: "transactions", label: "Transações Pix", icon: ArrowLeftRight, employeeAccess: true, views: [
        { id: "pix", label: "Cobranças Pix" }, { id: "legacy", label: "Conta antiga" },
      ] },
      { id: "payouts", label: "Envios e lotes", icon: Layers, employeeAccess: false, views: [
        { id: "pix", label: "Envios Pix e lotes" }, { id: "withdrawals", label: "Saques da conta antiga" },
      ] },
      { id: "med", label: "MED", icon: ShieldAlert, employeeAccess: false, views: [
        { id: "sub", label: "MED da Sub" }, { id: "medpix", label: "MED Pix (antigo)" }, { id: "premed", label: "Pré-MED" }, { id: "refunds", label: "Devoluções" }, { id: "chargeback", label: "Contestações" },
      ] },
      { id: "settlement", label: "Liquidação e conciliação", icon: Landmark, employeeAccess: false, views: [
        { id: "schedule", label: "Agenda e saldos" }, { id: "recon", label: "Conciliação com a parceira" }, { id: "audit", label: "Conciliação do livro (antiga)" }, { id: "partner", label: "Instituição parceira" },
      ] },
    ],
  },
  {
    id: "risk", label: "Risco",
    items: [
      { id: "antifraud", label: "Antifraude", icon: Radar, employeeAccess: false, views: [
        { id: "radar", label: "Regras e bloqueios" }, { id: "abuse", label: "Abuso e acesso" },
      ] },
      { id: "limits", label: "Limites", icon: Gauge, employeeAccess: false },
      { id: "blocklists", label: "Listas restritivas", icon: Ban, employeeAccess: false },
      { id: "api-logs", label: "Logs de API", icon: ScrollText, employeeAccess: false },
    ],
  },
  {
    id: "finance", label: "Financeiro",
    items: [
      { id: "revenue", label: "Receita e tarifas", icon: CircleDollarSign, employeeAccess: false },
      { id: "partner-payouts", label: "Repasses à instituição", icon: SendToBack, employeeAccess: false },
      { id: "reports", label: "Relatórios", icon: ChartColumn, employeeAccess: false },
    ],
  },
  {
    id: "platform", label: "Plataforma",
    items: [
      { id: "team", label: "Equipe interna", icon: UserCog, employeeAccess: false, views: [
        { id: "employees", label: "Pessoas e acessos" }, { id: "managers", label: "Gerentes de conta" }, { id: "commissions", label: "Comissões" },
      ] },
      { id: "settings", label: "Configurações", icon: Settings, employeeAccess: false, views: [
        { id: "general", label: "Regras da plataforma" }, { id: "tools", label: "Ferramentas" },
      ] },
      { id: "notices", label: "Avisos", icon: Megaphone, employeeAccess: false },
      { id: "support", label: "Suporte", icon: MessageSquare, employeeAccess: false },
      { id: "audit", label: "Auditoria", icon: FileClock, employeeAccess: false },
      { id: "status", label: "Status", icon: Activity, employeeAccess: false, views: [
        { id: "services", label: "Serviços" }, { id: "errors", label: "Erros registrados" },
      ] },
    ],
  },
];

export const ALL_TAB_IDS = new Set(NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.id)));
export const EMPLOYEE_ALLOWED_TABS = new Set(NAV_SECTIONS.flatMap((s) => s.items.filter((i) => i.employeeAccess).map((i) => i.id)));
export const DEFAULT_TAB = "overview";
/** A equipe (papel `employee`) não vê a Central (os números são do administrador): abre em Transações Pix. */
export const EMPLOYEE_DEFAULT_TAB = "transactions";

/**
 * Endereços do admin antigo (gateway de infoproduto) que ainda podem estar em favoritos, avisos ou links:
 * abrem a tela nova equivalente. As abas de infoproduto que saíram (produtos, cupons, cursos…) caem na Visão geral.
 */
export const LEGACY_TABS: Record<string, { tab: string; view?: string }> = {
  "god-mode": { tab: "overview" }, "command-center": { tab: "overview" },
  sellers: { tab: "gateways" }, "top-sellers": { tab: "gateways", view: "volume" }, "inactive-sellers": { tab: "gateways", view: "inactive" },
  kyc: { tab: "approvals", view: "owner" }, "refund-approvals": { tab: "approvals", view: "money" }, "staff-requests": { tab: "approvals", view: "staff" },
  withdrawals: { tab: "payouts", view: "withdrawals" },
  medpix: { tab: "med", view: "medpix" }, premed: { tab: "med", view: "premed" }, refunds: { tab: "med", view: "refunds" }, chargeback: { tab: "med", view: "chargeback" },
  "financial-audit": { tab: "settlement", view: "audit" }, "acquirers-panel": { tab: "settlement", view: "partner" },
  "risk-compliance": { tab: "antifraud", view: "radar" }, "abuse-metrics": { tab: "antifraud", view: "abuse" },
  "fin-metrics": { tab: "revenue" }, analytics: { tab: "reports" },
  employees: { tab: "team", view: "employees" }, managers: { tab: "team", view: "managers" }, "staff-commissions": { tab: "team", view: "commissions" },
  tools: { tab: "settings", view: "tools" }, notifications: { tab: "notices" }, "error-logs": { tab: "status", view: "errors" },
};

export interface Access { isEmployee: boolean; hasSupportPerm: boolean }

/** Admin abre tudo; staff abre só o que está liberado (e o Suporte, se tiver a permissão). */
export function canOpenTab(tabId: string, { isEmployee, hasSupportPerm }: Access): boolean {
  if (!ALL_TAB_IDS.has(tabId)) return false;
  if (!isEmployee) return true;
  return EMPLOYEE_ALLOWED_TABS.has(tabId) || (tabId === "support" && hasSupportPerm);
}

const defaultFor = (access: Access) => (access.isEmployee ? EMPLOYEE_DEFAULT_TAB : DEFAULT_TAB);

/** Aba que de fato abre para o `?tab=` da URL (endereço antigo vira o novo); desconhecida ou proibida cai na inicial. */
export function resolveActiveTab(urlTab: string, access: Access): string {
  const tab = LEGACY_TABS[urlTab]?.tab ?? urlTab;
  if (canOpenTab(tab, access)) return tab;
  return defaultFor(access);
}

export const findItem = (tabId: string): NavItem | undefined => NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.id === tabId);

/** Vista aberta dentro da tela: a do `?v=`, a que o endereço antigo pedia ou a primeira. */
export function resolveView(tabId: string, urlView: string | null, urlTab = ""): string | undefined {
  const views = findItem(tabId)?.views;
  const wanted = urlView || LEGACY_TABS[urlTab]?.view;
  if (!views?.length) return undefined;
  return views.some((v) => v.id === wanted) ? wanted : views[0]!.id;
}

/** Telas que usam o período do topo; nas outras a barra de período some (cada uma tem o seu filtro, quando precisa). */
export function usesPeriod(tabId: string, view?: string): boolean {
  if (tabId === "gateways") return view !== "inactive";
  if (tabId === "settings") return view === "tools";
  if (tabId === "payouts") return view === "withdrawals";
  return ["transactions", "reports"].includes(tabId);
}

export function sectionsFor(access: Access): NavSection[] {
  if (!access.isEmployee) return NAV_SECTIONS;
  return NAV_SECTIONS
    .map((s) => ({ ...s, items: s.items.filter((i) => canOpenTab(i.id, access)) }))
    .filter((s) => s.items.length > 0);
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Filtro da busca do menu: ignora acento e caixa ("conciliacao" acha "Liquidação e conciliação"). */
export function searchSections(sections: NavSection[], query: string): NavSection[] {
  const q = fold(query);
  if (!q) return sections;
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => fold(i.label).includes(q) || fold(s.label).includes(q) || (i.views ?? []).some((v) => fold(v.label).includes(q))) }))
    .filter((s) => s.items.length > 0);
}

/* ───────────── Período ───────────── */

export type DatePresetId = "today" | "yesterday" | "7d" | "14d" | "30d" | "40d" | "90d" | "180d" | "365d";

export const DATE_PRESETS: { id: DatePresetId; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "yesterday", label: "Ontem" },
  { id: "7d", label: "7d" },
  { id: "14d", label: "14d" },
  { id: "30d", label: "30d" },
  { id: "40d", label: "40d" },
  { id: "90d", label: "90d" },
  { id: "180d", label: "180d" },
  { id: "365d", label: "1 ano" },
];

/** Intervalo de cada atalho, sempre de 00:00 do primeiro dia até 23:59:59 do último ("7d" = hoje e os 6 dias antes). */
export function presetRange(id: DatePresetId, today: Date): { from: Date; to: Date } {
  if (id === "today") return { from: startOfDay(today), to: endOfDay(today) };
  if (id === "yesterday") { const y = subDays(today, 1); return { from: startOfDay(y), to: endOfDay(y) }; }
  const days = Number(id.replace("d", ""));
  return { from: startOfDay(subDays(today, days - 1)), to: endOfDay(today) };
}

/** Qual atalho corresponde ao intervalo (null = intervalo livre). Vira "Ontem" sozinho depois da meia-noite. */
export function matchDatePreset(range: { from: Date; to: Date }, today: Date): DatePresetId | null {
  for (const p of DATE_PRESETS) {
    const r = presetRange(p.id, today);
    if (differenceInCalendarDays(r.from, range.from) === 0 && differenceInCalendarDays(r.to, range.to) === 0) return p.id;
  }
  return null;
}

/* ───────────── Texto ───────────── */

/** "R$ 980,00", "R$ 12,4 mil", "R$ 2,3 mi": cabe no topo sem virar "R$ 1234.5K". */
export function compactBRL(value: number): string {
  const v = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(v);
  const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
  if (abs >= 1_000_000) return `R$ ${num(v / 1_000_000)} mi`;
  if (abs >= 10_000) return `R$ ${num(v / 1_000)} mil`;
  return `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
