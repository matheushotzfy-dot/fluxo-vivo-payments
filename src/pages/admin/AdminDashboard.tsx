import { lazy, Suspense, useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uniqueChannelName } from "@/lib/realtime";
import { useAuth } from "@/hooks/useAuth";
import { BrandLogo } from "@/components/BrandLogo";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import { useTableCards } from "@/hooks/useTableCards";
import { useIdleLogout } from "@/hooks/useIdleLogout";
import { useMinWidth } from "@/hooks/useMinWidth";
import { Bell, Building2, ChevronRight, ChevronsUpDown, Inbox, LayoutDashboard, LogOut, Menu as MenuIcon, RefreshCw, Search, ShieldAlert } from "lucide-react";
import {
  BottomBar, BottomBarItem, Button, CnRoot, ErrorState, LineTabs, Menu, MenuItem, MenuLabel,
  MenuSeparator, NavGroup, NavIsland, NavItem, Notice, Shell, Skeleton, Spinner, type ChipTone,
} from "@/components/kit";
import { AdminNavigator } from "@/components/admin/AdminNavigator";
import { useAdminPortals } from "@/components/admin/useAdminPortals";
import "@/components/seller-shell/subShell.css";
import "./admin-next.css";
import "./admin-sub.css";
import type { Tables } from "@/integrations/supabase/types";
import { logAdminAction } from "@/lib/auditLog";
import { useQueryClient } from "@tanstack/react-query";
import { startOfDay, endOfDay } from "date-fns";
import { todayInSaoPaulo } from "@/components/period/periodMeta";
import AdminDateBar from "./AdminDateBar";
import { LEGACY_TABS, canOpenTab, findItem, resolveActiveTab, resolveView, sectionsFor, usesPeriod } from "./adminNav";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ADMIN_SHOWCASE_ON, useAdminShowcase } from "@/features/admin-sub/useAdminShowcase";
import { useCentralReal, useShellCountsReal } from "@/features/admin-sub/centralReal";
import type { OpLink } from "@/features/admin-sub/types";
import { CentralOperacao } from "@/features/admin-sub/CentralOperacao";
import { AdminSoon } from "@/features/admin-sub/AdminSoon";

/** Ícone e cor de cada seção (busca de telas). */
const SECTION_LOOK: Record<string, { icon: ReactNode; tone: ChipTone }> = {
  ops: { icon: <LayoutDashboard />, tone: "blue" },
  risk: { icon: <ShieldAlert />, tone: "coral" },
  finance: { icon: <Building2 />, tone: "teal" },
  platform: { icon: <MenuIcon />, tone: "navy" },
};
const sectionLook = (id: string) => SECTION_LOOK[id] ?? SECTION_LOOK.ops;

/** Linha de apoio do topo em cada tela (o título é o nome da tela no menu). */
const TAB_SUB: Record<string, string> = {
  approvals: "Cadastros, saques e pedidos que esperam decisão da equipe.",
  gateways: "As gateways clientes da sub, com volume, situação e a ficha de cada uma.",
  subaccounts: "Subcontas das gateways clientes.",
  transactions: "Todas as transações Pix, de todas as gateways.",
  payouts: "Envios Pix e lotes das gateways, e os saques da conta antiga.",
  med: "Infrações do Mecanismo Especial de Devolução da Sub e o histórico das disputas antigas.",
  settlement: "Agenda D+N e reserva, saldos das gateways e a conferência com a instituição parceira.",
  antifraud: "O que o servidor barra, quem está com risco alto e o histórico.",
  limits: "Limites do Pix, prazo D+N e reserva de cada gateway.",
  blocklists: "CPF, CNPJ, e-mail, IP e chaves bloqueados em toda a sub.",
  "api-logs": "Chamadas das gateways à API da sub.",
  revenue: "Quanto a sub recebe em tarifas, por período, gateway e operação.",
  "partner-payouts": "O que a sub repassa à instituição parceira.",
  reports: "Números do período por gateway, para acompanhar e exportar.",
  team: "Pessoas da equipe interna, gerentes de conta e comissões.",
  settings: "Regras da plataforma e ferramentas da operação.",
  notices: "Avisos enviados às gateways e o que cada uma leu.",
  support: "Chamados das gateways clientes.",
  audit: "Tudo o que a equipe fez no painel, com quem e quando.",
  status: "Saúde dos serviços e os erros registrados.",
};

const AdminSellersTab = lazy(() => import("./tabs/AdminSellersTab"));
const SubAdmin = () => import("@/features/admin-sub/SubAdminScreens");
const CompaniesQueue = lazy(() => SubAdmin().then((m) => ({ default: m.CompaniesQueue })));
const SubaccountsAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.SubaccountsAdmin })));
const MedAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.MedAdmin })));
const SettlementsAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.SettlementsAdmin })));
const TransfersAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.TransfersAdmin })));
const PixAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.PixAdmin })));
const ReconAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.ReconAdmin })));
const ApiLogsAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.ApiLogsAdmin })));
const LimitsAdmin = lazy(() => SubAdmin().then((m) => ({ default: m.LimitsAdmin })));
const KycCenter = lazy(() => import("@/features/admin-kyc/KycCenter"));
const FinancialAuditTab = lazy(() => import("@/features/admin-finance/FinancialAuditTab"));
const DisputesCenter = lazy(() => import("@/features/admin-disputes/DisputesCenter"));
const RefundApprovalsTab = lazy(() => import("@/features/admin-finance/RefundApprovalsTab"));
const StaffRequestsTab = lazy(() => import("@/features/admin-finance/StaffRequestsTab"));
const AcquirersPanel = lazy(() => import("@/features/admin-finance/AcquirersPanel"));
const FinancialMetricsPanel = lazy(() => import("@/features/admin-finance/FinancialMetricsPanel").then((m) => ({ default: m.FinancialMetricsPanel })));
const AdminTransactionsTab = lazy(() => import("./tabs/AdminTransactionsTab"));
const AdminWithdrawalsTab = lazy(() => import("./tabs/AdminWithdrawalsTab"));
const AuditCenter = lazy(() => import("@/features/admin-audit/AuditCenter"));
const SettingsCenter = lazy(() => import("@/features/admin-settings/SettingsCenter"));
const AdminEmployeesTab = lazy(() => import("./tabs/AdminEmployeesTab"));
const AdminTopSellersTab = lazy(() => import("./tabs/AdminTopSellersTab"));
const ErrorsCenter = lazy(() => import("@/features/admin-errors/ErrorsCenter"));
const AdminInactiveSellersTab = lazy(() => import("./tabs/AdminInactiveSellersTab"));
const AdminRiskComplianceTab = lazy(() => import("./tabs/AdminRiskComplianceTab"));
const AdminAbuseMetricsTab = lazy(() => import("./tabs/AdminAbuseMetricsTab"));
const AdminAnalyticsTab = lazy(() => import("./tabs/AdminAnalyticsTab"));
const AdminManagersTab = lazy(() => import("./tabs/AdminManagersTab"));
const AdminStaffCommissionsTab = lazy(() => import("./tabs/AdminStaffCommissionsTab"));
const NotificationsCenter = lazy(() => import("@/features/admin-notifications/NotificationsCenter"));
const SupportCenter = lazy(() => import("@/features/admin-support/SupportCenter"));
const ToolsCenter = lazy(() => import("@/features/admin-tools/ToolsCenter"));
const BlocklistsTab = lazy(() => import("@/features/admin-sub/BlocklistsTab"));
const StatusServices = lazy(() => import("@/features/admin-sub/StatusServices"));

/** Título do topo que uma tela pode trocar (a ficha da gateway põe o nome dela e o caminho). */
export interface PageTitle { title: string; sub?: string; crumb?: { label: string; onClick: () => void } }

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export default function AdminDashboard() {
  const { user, loading: authLoading } = useAuth();
  useIdleLogout(15);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Os diálogos do admin (portais fora da casca) usam o kit seller-ui, que depende destas classes no <html>.
  useSellerSkin();
  useTableCards();
  // Diálogos, fichas e menus abrem em portal, fora da casca: este gancho põe neles o escopo do admin (data-cn).
  useAdminPortals();
  // A marca no <html> fica para o que ainda abre fora do escopo (avisos do sonner, páginas antigas).
  useEffect(() => {
    document.documentElement.classList.add("vp-admin");
    return () => document.documentElement.classList.remove("vp-admin");
  }, []);
  const [transactions, setTransactions] = useState<Tables<"transactions">[]>([]);
  const [profiles, setProfiles] = useState<Tables<"profiles">[]>([]);
  const [products, setProducts] = useState<Tables<"products">[]>([]);
  const [withdrawals, setWithdrawals] = useState<Tables<"withdrawals">[]>([]);
  const lastLoadAtRef = useRef<number>(0);
  const loadRequestRef = useRef(0);
  const loadInFlightRef = useRef(false);
  const reloadQueuedRef = useRef(false);
  const latestLoadRef = useRef<() => Promise<void>>(async () => {});
  const [isAdmin, setIsAdmin] = useState(false);
  const [isEmployee, setIsEmployee] = useState(false);
  const [hasSupportPerm, setHasSupportPerm] = useState(false);
  const [roleChecked, setRoleChecked] = useState(false);
  const [roleFailed, setRoleFailed] = useState(false);
  const [roleAttempt, setRoleAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [myName, setMyName] = useState<string | null>(null);
  // Falha ao carregar/atualizar os dados do painel: fica na tela até a próxima carga dar certo.
  const [loadError, setLoadError] = useState(false);
  // A aba ativa vive na URL (?tab=...&v=...&gw=...) para sobreviver a refresh e voltar/avançar.
  const urlTab = searchParams.get("tab") ?? "";
  const access = { isEmployee, hasSupportPerm };
  const activeTab = resolveActiveTab(urlTab, access);
  const activeView = resolveView(activeTab, searchParams.get("v"), urlTab);
  const gatewayKey = activeTab === "gateways" ? searchParams.get("gw") : null;
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [pageTitle, setPageTitle] = useState<PageTitle | null>(null);
  // "Ir para uma tela": Ctrl K, a busca do topo e o "Mais" da barra de baixo abrem o mesmo popup.
  const [navOpen, setNavOpen] = useState(false);
  const roomyTop = useMinWidth(1560);
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>(() => {
    const today = todayInSaoPaulo();
    return { from: startOfDay(today), to: endOfDay(today) };
  });
  const latestRangeRef = useRef(dateRange);
  latestRangeRef.current = dateRange;

  const showcase = useAdminShowcase();
  const central = useCentralReal(roleChecked && isAdmin && !ADMIN_SHOWCASE_ON && activeTab === "overview");
  const realCounts = useShellCountsReal(roleChecked && isAdmin && !ADMIN_SHOWCASE_ON);
  const counts = showcase?.counts ?? realCounts.data ?? null;

  const loadData = useCallback(async () => {
    if (loadInFlightRef.current) {
      reloadQueuedRef.current = true;
      return;
    }
    loadInFlightRef.current = true;
    const requestId = ++loadRequestRef.current;
    setSyncing(true);
    try {
      const fromIso = dateRange.from.toISOString();
      const toIso = dateRange.to.toISOString();
      const dashboardResult = await supabase.rpc("get_admin_dashboard_data" as never, {
        _from: fromIso, _to: toIso,
        _tx_limit: 5000, _profile_limit: 2000, _product_limit: 2000, _withdrawal_limit: 5000,
      } as never);
      if (dashboardResult.error) throw dashboardResult.error;
      const payload = (dashboardResult.data ?? {}) as {
        transactions?: Tables<"transactions">[];
        profiles?: Tables<"profiles">[];
        products?: Tables<"products">[];
        withdrawals?: Tables<"withdrawals">[];
      };
      if (requestId !== loadRequestRef.current || latestRangeRef.current !== dateRange) return;
      setTransactions(payload.transactions ?? []);
      setProfiles(payload.profiles ?? []);
      setProducts(payload.products ?? []);
      setWithdrawals(payload.withdrawals ?? []);
      setLastSync(new Date());
      setLoadError(false);
      lastLoadAtRef.current = Date.now();
    } catch {
      // Sem toast: a atualização automática roda a cada minuto e empilharia avisos. O aviso fixo da tela basta.
      if (requestId === loadRequestRef.current) setLoadError(true);
    } finally {
      loadInFlightRef.current = false;
      if (requestId === loadRequestRef.current) setSyncing(false);
      if (reloadQueuedRef.current) {
        reloadQueuedRef.current = false;
        void latestLoadRef.current();
      }
    }
  }, [dateRange.from, dateRange.to]); // eslint-disable-line react-hooks/exhaustive-deps

  latestLoadRef.current = loadData;

  // ── Papel (uma vez, quando o usuário está disponível) ──
  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate("/central", { replace: true }); return; }
    let cancelled = false;
    setRoleFailed(false);
    (async () => {
      try {
        const [adminRes, employeeRes, permRes, meRes] = await Promise.all([
          supabase.rpc("current_user_has_role", { _role: "admin" }),
          supabase.rpc("current_user_has_role", { _role: "employee" }),
          supabase.from("staff_permissions").select("permission_key").eq("user_id", user.id).eq("permission_key", "view_support"),
          supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle(),
        ]);
        if (cancelled) return;
        // Erro de rede/servidor não é "sem permissão": não manda para o login, deixa tentar de novo.
        if (adminRes.error || employeeRes.error) throw adminRes.error ?? employeeRes.error;
        const hasAdmin = adminRes.data === true;
        const hasEmployee = employeeRes.data === true;
        const hasSupport = (permRes.data?.length ?? 0) > 0;
        if (!hasAdmin && !hasEmployee) { navigate("/central"); return; }
        if (hasAdmin) setIsAdmin(true);
        else if (hasEmployee) setIsEmployee(true);
        setHasSupportPerm(hasSupport);
        setMyName(meRes.data?.full_name ?? null);
        setRoleChecked(true);
      } catch {
        if (!cancelled) setRoleFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [user, authLoading, navigate, roleAttempt]);

  // ── Carga dos dados da casca (reage ao período, sem conferir o papel de novo) ──
  useEffect(() => {
    if (!roleChecked) return;
    let cancelled = false;
    (async () => {
      await loadData();
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [roleChecked, loadData]);

  useEffect(() => {
    if (!roleChecked) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reconcile = () => {
      if (timer) return;
      const elapsed = Date.now() - lastLoadAtRef.current;
      const wait = Math.max(500, 10_000 - elapsed);
      timer = setTimeout(() => { timer = null; void loadData(); }, wait);
    };
    const channel = supabase.channel(uniqueChannelName("admin-financial-sync"))
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, reconcile)
      .on("postgres_changes", { event: "*", schema: "public", table: "withdrawals" }, reconcile)
      .on("postgres_changes", { event: "*", schema: "public", table: "disputes" }, reconcile)
      .on("postgres_changes", { event: "*", schema: "public", table: "financial_ledger" }, reconcile)
      .on("postgres_changes", { event: "*", schema: "public", table: "balance_adjustments" }, reconcile)
      .subscribe((status) => { if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reconcile(); });
    const onFocus = () => { if (document.visibilityState === "visible") void loadData(); };
    window.addEventListener("focus", onFocus);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [roleChecked, loadData]);

  const queryClient = useQueryClient();
  const handleLogout = async () => {
    await logAdminAction("admin_logout", "session", user?.id ?? "unknown");
    try { await supabase.auth.signOut(); } catch { /* sem rede: a sessão local é descartada do mesmo jeito */ }
    queryClient.clear();
    navigate("/central", { replace: true });
  };

  const fmtCurrency = (v: number) => v === 0 ? "R$ 0,00" : `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /** Abre uma tela (aceita os ids antigos: `sellers`, `medpix`, `refund-approvals`…). */
  const go = useCallback((to: OpLink | string) => {
    const link: OpLink = typeof to === "string" ? (LEGACY_TABS[to] ? { tab: LEGACY_TABS[to]!.tab, view: LEGACY_TABS[to]!.view } : { tab: to }) : to;
    if (!canOpenTab(link.tab, { isEmployee, hasSupportPerm })) return;
    const next: Record<string, string> = { tab: link.tab };
    if (link.view) next.v = link.view;
    if (link.gw) next.gw = link.gw;
    const same = next.tab === activeTab && (next.v ?? "") === (searchParams.get("v") ?? "") && (next.gw ?? "") === (searchParams.get("gw") ?? "");
    // Clicar na tela que já está aberta não empilha outra entrada no histórico do navegador.
    if (!same) setSearchParams(next);
    setPageTitle(null);
    window.scrollTo(0, 0);
    // No celular quem rola é o #root (regra antiga `overflow-x: hidden` em html, body e #root).
    document.getElementById("root")?.scrollTo?.(0, 0);
  }, [isEmployee, hasSupportPerm, activeTab, searchParams, setSearchParams]);
  const goTab = useCallback((id: string) => go(id), [go]);

  // ── Atualização silenciosa a cada 60s (só com a aba do navegador visível) ──
  useEffect(() => {
    if (!roleChecked) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") loadData();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [roleChecked, loadData]);

  // ── Atalho: ⌘K/Ctrl+K abre a busca (o Esc fecha o próprio popup) ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setNavOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const allSections = sectionsFor(access);
  const item = findItem(activeTab);
  const syncTime = lastSync ? lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
  const who = myName || (isEmployee ? "Equipe" : "Administrador");
  const role = isEmployee ? "Equipe da operação" : "Administração da sub";

  if (roleFailed || loading) {
    return (
      <CnRoot area="admin" canvas className="adx-gate">
        <div className="adx-gate-card cn-card" role={roleFailed ? "alert" : "status"}>
          <BrandLogo size={36} />
          {roleFailed ? (
            <>
              <ErrorState title="Não deu para confirmar seu acesso" text="Costuma ser a conexão. Nenhuma permissão foi alterada. Tente de novo; se continuar, saia e entre outra vez." onRetry={() => setRoleAttempt((n) => n + 1)} />
              <Button variant="ghost" icon={<LogOut />} onClick={handleLogout}>Sair</Button>
            </>
          ) : (
            <>
              <p className="cn-h2">Abrindo o painel da operação</p>
              <Spinner label="Carregando painel..." />
            </>
          )}
        </div>
      </CnRoot>
    );
  }

  const countFor = (tabId: string): number => {
    if (!counts) return 0;
    if (tabId === "approvals") return counts.approvals;
    if (tabId === "payouts") return counts.payouts;
    if (tabId === "med") return counts.med;
    if (tabId === "antifraud") return counts.antifraud;
    return 0;
  };
  const canOpen = (tabId: string) => canOpenTab(tabId, access);
  const centralData = showcase?.central ?? central.data;

  const accountMenu = (trigger: ReactNode) => (
    <Menu side="top" align="start" label="Conta e preferências" trigger={trigger}>
      <MenuLabel>{who}</MenuLabel>
      <MenuItem icon={<Search />} hint="Ctrl K" onSelect={() => setNavOpen(true)}>Ir para uma tela</MenuItem>
      <MenuItem icon={<RefreshCw />} onSelect={() => { void loadData(); void queryClient.invalidateQueries(); }}>Atualizar os dados</MenuItem>
      <MenuSeparator />
      <MenuItem icon={<LogOut />} tone="danger" onSelect={handleLogout}>Sair do painel</MenuItem>
    </Menu>
  );

  const island = (
    <NavIsland
      label="Menu do painel da operação"
      className="ss-side ao-side"
      brand={<button type="button" className="ao-brand" onClick={() => go({ tab: isEmployee ? "transactions" : "overview" })} aria-label="CoinPag Sub, painel da operação">
        <BrandLogo size={30} withWordmark /><span className="ao-tag">Operação</span>
      </button>}
      foot={accountMenu(
        <button type="button" className="ss-manager ao-me" aria-label={`${who}, ${role}. Conta e preferências`}>
          <span className="ss-manager-ph ao-me-ph" aria-hidden>{initials(who)}</span>
          <span className="ss-manager-text"><b>{who}</b><small><i aria-hidden />{role}</small></span>
          <ChevronsUpDown aria-hidden className="ss-manager-go" />
        </button>,
      )}
    >
      {allSections.map((sec) => (
        <NavGroup key={sec.id} label={sec.label}>
          {sec.items.map((it) => {
            const Glyph = it.icon;
            const n = countFor(it.id);
            return (
              <NavItem key={it.id} icon={<Glyph aria-hidden />} active={it.id === activeTab} badge={n > 0 ? n : undefined} onClick={() => go({ tab: it.id })}>
                {it.label}
              </NavItem>
            );
          })}
        </NavGroup>
      ))}
    </NavIsland>
  );

  const TABBAR = [
    { id: "overview", label: "Visão", icon: <LayoutDashboard /> },
    { id: "approvals", label: "Fila", icon: <Inbox /> },
    { id: "gateways", label: "Gateways", icon: <Building2 /> },
    { id: "med", label: "MED", icon: <ShieldAlert /> },
  ].filter((i) => canOpen(i.id));
  const bottom = (
    <BottomBar label="Atalhos do painel" className="adx-tabbar">
      {TABBAR.map((it) => (
        <BottomBarItem key={it.id} icon={it.icon} active={activeTab === it.id} onClick={() => go({ tab: it.id })}>{it.label}</BottomBarItem>
      ))}
      <BottomBarItem icon={<MenuIcon />} active={navOpen || !TABBAR.some((i) => i.id === activeTab)} onClick={() => setNavOpen(true)}>Mais</BottomBarItem>
    </BottomBar>
  );

  const title = pageTitle?.title ?? (activeTab === "overview" ? "Central de operação" : item?.label ?? "");
  const sub = pageTitle?.sub ?? (activeTab === "overview" ? (centralData?.headline ?? "Carregando os números de hoje…") : TAB_SUB[activeTab] ?? "");
  const bellCount = counts?.approvals ?? 0;

  const env = (
    <div className="ss-seg ao-env" role="group" aria-label="Ambiente">
      <button type="button" className="ss-seg-item" aria-pressed="true"><i className="ss-seg-dot ao-env-dot" aria-hidden />Produção</button>
      <button type="button" className="ss-seg-item" aria-pressed="false" aria-disabled="true" title="Ambiente de teste: em implantação">
        Teste<span className="cn-sr"> (em implantação)</span>
      </button>
    </div>
  );
  const bell = (
    <button type="button" className="ss-orb" aria-label={bellCount > 0 ? `Fila de aprovações, ${bellCount} esperando` : "Avisos"} title={bellCount > 0 ? "Fila de aprovações" : "Avisos"}
      onClick={() => go({ tab: bellCount > 0 && canOpen("approvals") ? "approvals" : canOpen("notices") ? "notices" : activeTab })}>
      <Bell aria-hidden />{bellCount > 0 && <i className="ss-pip" aria-hidden />}
    </button>
  );
  const me = accountMenu(<button type="button" className="ss-me" aria-label={`Conta de ${who}. Abrir o menu da conta`}>{initials(who)}</button>);

  const views = item?.views;
  const showViews = views && views.length > 1 && !gatewayKey && (isAdmin || activeTab !== "transactions");
  const periodOn = usesPeriod(activeTab, activeView) && !gatewayKey;

  return (
    <CnRoot area="admin" canvas className="adx-app ao-app">
      <Shell nav={island} bottom={bottom}>
        <main className="cn-page adx-page ao-page">
          <header className="ao-top">
            <div className="ao-top-ti">
              {pageTitle?.crumb && (
                <nav className="ao-crumb" aria-label="Caminho">
                  <Building2 aria-hidden /><button type="button" onClick={pageTitle.crumb.onClick}>{pageTitle.crumb.label}</button>
                  <ChevronRight aria-hidden /><b>{pageTitle.title}</b>
                </nav>
              )}
              <h1>{title}</h1>
              {sub && <p>{sub}</p>}
            </div>
            <span className="ss-sp" />
            <button type="button" className="ss-search ao-search" onClick={() => setNavOpen(true)} aria-keyshortcuts="Control+K Meta+K">
              <Search aria-hidden /><span>Buscar tela ou gateway</span><kbd className="cn-kbd">Ctrl K</kbd>
            </button>
            {env}
            {bell}
            {me}
          </header>

          {(showViews || periodOn) && (
            <div className="ao-subbar">
              {showViews ? (
                <LineTabs label={`Partes de ${item!.label}`} value={activeView ?? views[0]!.id} onChange={(v) => go({ tab: activeTab, view: v })}
                  items={views.map((v) => ({ value: v.id, label: v.label }))} className="ao-views" />
              ) : <span />}
              {periodOn && (
                <AdminDateBar range={dateRange} onChange={setDateRange} className="adx-top-period ao-period"
                  presets={roomyTop ? ["today", "yesterday", "7d", "30d", "90d"] : ["today", "7d", "30d", "90d"]} />
              )}
            </div>
          )}

          {loadError && activeTab !== "overview" && (
            <Notice tone="bad" title="Não foi possível atualizar o painel"
              actions={<Button size="sm" variant="secondary" icon={<RefreshCw />} onClick={loadData} disabled={syncing}>Tentar de novo</Button>}>
              {syncTime
                ? `Transações, contas e saques abaixo são de ${syncTime}.`
                : "Os dados do período (transações, contas e saques) ainda não foram carregados."}
            </Notice>
          )}

          <div className="adx-root cn-rise" key={`${activeTab}:${activeView ?? ""}:${gatewayKey ?? ""}`} data-admin-content>
            <Suspense fallback={<div className="adx-loading" aria-label="Carregando área administrativa"><Skeleton height={64} width="42%" /><Skeleton height={132} /><Skeleton height={320} /></div>}>
              {activeTab === "overview" && isAdmin && (
                <CentralOperacao data={centralData} loading={!centralData && (ADMIN_SHOWCASE_ON || central.isPending)} error={central.error}
                  refreshing={central.isFetching} onRefresh={() => void central.refetch()} onGo={go} />
              )}

              {activeTab === "approvals" && isAdmin && (
                activeView === "money" ? <RefundApprovalsTab />
                  : activeView === "staff" ? <StaffRequestsTab profiles={profiles} />
                    : activeView === "owner" ? <KycCenter isAdmin={isAdmin} />
                      : <CompaniesQueue onGo={go} />
              )}

              {activeTab === "gateways" && isAdmin && (
                activeView === "volume" && !gatewayKey ? <AdminTopSellersTab dateRange={dateRange} fmtCurrency={fmtCurrency} />
                  : activeView === "inactive" && !gatewayKey ? <AdminInactiveSellersTab fmtCurrency={fmtCurrency} />
                    : (
                      <AdminSellersTab profiles={profiles} transactions={transactions} withdrawals={withdrawals} onReload={loadData} fmtCurrency={fmtCurrency}
                        isAdmin={isAdmin} dateRange={dateRange} gatewayKey={gatewayKey}
                        onOpenGateway={(gw) => go({ tab: "gateways", gw })} onCloseGateway={() => go({ tab: "gateways" })}
                        onTitle={setPageTitle} onGo={go} />
                    )
              )}

              {activeTab === "subaccounts" && isAdmin && <SubaccountsAdmin onGo={go} />}

              {activeTab === "transactions" && (
                isAdmin && activeView !== "legacy" ? <PixAdmin dateRange={dateRange} onGo={go} />
                  : <AdminTransactionsTab profiles={profiles} products={products} dateRange={dateRange} onNavigate={isAdmin ? goTab : undefined} />
              )}

              {activeTab === "payouts" && isAdmin && (
                activeView === "withdrawals" ? <AdminWithdrawalsTab withdrawals={withdrawals} profiles={profiles} onReload={loadData} /> : <TransfersAdmin onGo={go} />
              )}

              {activeTab === "med" && isAdmin && (
                activeView === "sub" ? <MedAdmin onGo={go} /> : <DisputesCenter onNavigate={goTab}
                  initialType={activeView === "refunds" ? "refund" : activeView === "premed" ? "pre_med_pix" : activeView === "chargeback" ? "chargeback" : "medpix"} />
              )}

              {activeTab === "settlement" && isAdmin && (
                activeView === "partner" ? <AcquirersPanel profiles={profiles} />
                  : activeView === "audit" ? <FinancialAuditTab profiles={profiles} />
                    : activeView === "recon" ? <ReconAdmin /> : <SettlementsAdmin onGo={go} />
              )}

              {activeTab === "antifraud" && isAdmin && (activeView === "abuse" ? <AdminAbuseMetricsTab /> : <AdminRiskComplianceTab />)}
              {activeTab === "limits" && isAdmin && <LimitsAdmin onGo={go} />}
              {activeTab === "blocklists" && isAdmin && <BlocklistsTab />}
              {activeTab === "api-logs" && isAdmin && <ApiLogsAdmin onGo={go} />}

              {activeTab === "revenue" && isAdmin && (
                <CnRoot area="admin" className="adx-fin">
                  <AdminPageHeader
                    title="Receita e tarifas"
                    subtitle="Quanto entra, quanto sai e cada tarifa, por período, gateway e instituição. O período daqui é próprio e não segue o seletor do topo."
                  />
                  <FinancialMetricsPanel profiles={profiles} />
                </CnRoot>
              )}
              {activeTab === "partner-payouts" && <AdminSoon id="partner-payouts" onGo={go} />}
              {activeTab === "reports" && isAdmin && <AdminAnalyticsTab dateRange={dateRange} fmtCurrency={fmtCurrency} />}

              {activeTab === "team" && isAdmin && (
                activeView === "managers" ? <AdminManagersTab profiles={profiles} onReload={loadData} />
                  : activeView === "commissions" ? <AdminStaffCommissionsTab profiles={profiles} />
                    : <AdminEmployeesTab profiles={profiles} onReload={loadData} />
              )}
              {activeTab === "settings" && isAdmin && (
                activeView === "tools" ? <ToolsCenter isAdmin={isAdmin} dateRange={dateRange} /> : <SettingsCenter isAdmin={isAdmin} onNavigate={goTab} />
              )}
              {activeTab === "notices" && isAdmin && <NotificationsCenter isAdmin={isAdmin} />}
              {activeTab === "support" && (isAdmin || hasSupportPerm) && <SupportCenter isAdmin={isAdmin} hasSupportAccess={hasSupportPerm} />}
              {activeTab === "audit" && isAdmin && <AuditCenter isAdmin={isAdmin} />}
              {activeTab === "status" && isAdmin && (activeView === "errors" ? <ErrorsCenter isAdmin={isAdmin} /> : <StatusServices />)}
            </Suspense>
          </div>
        </main>
      </Shell>
      <AdminNavigator open={navOpen} onOpenChange={setNavOpen} sections={allSections} activeTab={activeTab} onOpen={(id) => go({ tab: id })}
        sectionLook={sectionLook} countFor={countFor}
        onOpenGateway={isAdmin ? (gw) => go({ tab: "gateways", gw }) : undefined}
        foot={<Button variant="danger-quiet" size="sm" icon={<LogOut />} onClick={handleLogout}>Sair do painel</Button>} />
    </CnRoot>
  );
}
