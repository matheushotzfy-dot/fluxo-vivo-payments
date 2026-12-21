import { lazy, Suspense, useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uniqueChannelName } from "@/lib/realtime";
import { useAuth } from "@/hooks/useAuth";
import { BrandLogo } from "@/components/BrandLogo";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTheme } from "@/hooks/useTheme";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import { useTableCards } from "@/hooks/useTableCards";
import { useReason } from "@/components/seller-ui/confirm";
import { useIdleLogout } from "@/hooks/useIdleLogout";
import { useMinWidth } from "@/hooks/useMinWidth";
import { LogOut, RefreshCw, Sun, Moon, Settings2, Search } from "lucide-react";
import {
  Avatar, BottomBar, BottomBarAction, BottomBarItem, Button, CnRoot, ErrorState, Icon, IconButton, Menu, MenuItem, MenuLabel,
  MenuSeparator, NavGroup, NavIsland, NavItem, NavUser, Notice, PillNav, SearchPill, Shell, Skeleton, Spinner, type ChipTone,
} from "@/components/kit";
import { AdminNavigator } from "@/components/admin/AdminNavigator";
import { useAdminPortals } from "@/components/admin/useAdminPortals";
import "./admin-next.css";

/** Ícone e cor de cada seção (ilha, busca de telas, barra de baixo). */
const SECTION_LOOK: Record<string, { icon: ReactNode; tone: ChipTone }> = {
  core: { icon: <Icon name="home" />, tone: "blue" },
  treasury: { icon: <Icon name="wallet" />, tone: "teal" },
  team: { icon: <Icon name="user" />, tone: "sky" },
  risk: { icon: <Icon name="shield" />, tone: "coral" },
  content: { icon: <Icon name="box" />, tone: "amber" },
  system: { icon: <Settings2 />, tone: "navy" },
};
const sectionLook = (id: string) => SECTION_LOOK[id] ?? SECTION_LOOK.core;
/** As seções na ilha, em dois grupos. */
const ISLAND_GROUPS: { label: string; ids: string[] }[] = [
  { label: "Operação", ids: ["core", "treasury", "team"] },
  { label: "Controle", ids: ["risk", "content", "system"] },
];
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { logAdminAction } from "@/lib/auditLog";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { startOfDay, endOfDay } from "date-fns";
import { todayInSaoPaulo } from "@/components/period/periodMeta";
import type { AdminFinancialOverview } from "./tabs/AdminOverviewTab";
import AdminDateBar from "./AdminDateBar";
/** Atalhos da barra de baixo do celular. O resto das telas abre pelo "Mais"; Saques é o botão do meio. */
const ADMIN_TABBAR = [
  { id: "god-mode", label: "Início", icon: <Icon name="home" /> },
  { id: "transactions", label: "Vendas", icon: <Icon name="card" /> },
] as const;
const ADMIN_TABBAR_END = [{ id: "sellers", label: "Sellers", icon: <Icon name="user" /> }] as const;

import { canOpenTab, resolveActiveTab, sectionsFor, NAV_SECTIONS, PERIOD_TABS } from "./adminNav";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

const AdminOverviewTab = lazy(() => import("./tabs/AdminOverviewTab"));
const AdminSellersTab = lazy(() => import("./tabs/AdminSellersTab"));
const KycCenter = lazy(() => import("@/features/admin-kyc/KycCenter"));
const ProductsCenter = lazy(() => import("@/features/admin-products/ProductsCenter"));
const FinancialAuditTab = lazy(() => import("@/features/admin-finance/FinancialAuditTab"));
const DisputesCenter = lazy(() => import("@/features/admin-disputes/DisputesCenter"));
const RefundApprovalsTab = lazy(() => import("@/features/admin-finance/RefundApprovalsTab"));
const StaffRequestsTab = lazy(() => import("@/features/admin-finance/StaffRequestsTab"));
const AcquirersPanel = lazy(() => import("@/features/admin-finance/AcquirersPanel"));
const FinancialMetricsPanel = lazy(() => import("@/features/admin-finance/FinancialMetricsPanel").then((m) => ({ default: m.FinancialMetricsPanel })));
const AdminTransactionsTab = lazy(() => import("./tabs/AdminTransactionsTab"));
const AdminWithdrawalsTab = lazy(() => import("./tabs/AdminWithdrawalsTab"));
const CouponsCenter = lazy(() => import("@/features/admin-coupons/CouponsCenter"));
const CoursesCenter = lazy(() => import("@/features/admin-courses/CoursesCenter"));
const AuditCenter = lazy(() => import("@/features/admin-audit/AuditCenter"));
const SettingsCenter = lazy(() => import("@/features/admin-settings/SettingsCenter"));
const AdminEmployeesTab = lazy(() => import("./tabs/AdminEmployeesTab"));
const AdminTopSellersTab = lazy(() => import("./tabs/AdminTopSellersTab"));
const TopProductsCenter = lazy(() => import("@/features/admin-top-products/TopProductsCenter"));
const ErrorsCenter = lazy(() => import("@/features/admin-errors/ErrorsCenter"));
const AdminInactiveSellersTab = lazy(() => import("./tabs/AdminInactiveSellersTab"));
const AdminRiskComplianceTab = lazy(() => import("./tabs/AdminRiskComplianceTab"));
const AdminAbuseMetricsTab = lazy(() => import("./tabs/AdminAbuseMetricsTab"));
const AdminAnalyticsTab = lazy(() => import("./tabs/AdminAnalyticsTab"));
const AdminManagersTab = lazy(() => import("./tabs/AdminManagersTab"));
const AdminStaffCommissionsTab = lazy(() => import("./tabs/AdminStaffCommissionsTab"));
const NotificationsCenter = lazy(() => import("@/features/admin-notifications/NotificationsCenter"));
const AffiliatesCenter = lazy(() => import("@/features/admin-affiliates/AffiliatesCenter"));
const SupportCenter = lazy(() => import("@/features/admin-support/SupportCenter"));
const SubscriptionsCenter = lazy(() => import("@/features/admin-subscriptions/SubscriptionsCenter"));
const ReferralsCenter = lazy(() => import("@/features/admin-referrals/ReferralsCenter"));
const RewardsCenter = lazy(() => import("@/features/admin-rewards/RewardsCenter"));
const RaceCenter = lazy(() => import("@/features/admin-race/RaceCenter"));
const GoalsCenter = lazy(() => import("@/features/admin-goals/GoalsCenter"));
const AdminCommandCenterTab = lazy(() => import("./tabs/AdminCommandCenterTab"));
const ToolsCenter = lazy(() => import("@/features/admin-tools/ToolsCenter"));
const AdminPaymentLinksTab = lazy(() => import("./tabs/AdminPaymentLinksTab"));
const AdminCheckoutDeliveriesTab = lazy(() => import("./tabs/AdminCheckoutDeliveriesTab"));

type TabId = string;

export default function AdminDashboard() {
  const { user, loading: authLoading } = useAuth();
  useIdleLogout(15);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme, toggleTheme } = useTheme();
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
  const { ask: askReason, dialog: reasonDialog } = useReason();
  const [transactions, setTransactions] = useState<Tables<"transactions">[]>([]);
  const [profiles, setProfiles] = useState<Tables<"profiles">[]>([]);
  const [products, setProducts] = useState<Tables<"products">[]>([]);
  const [withdrawals, setWithdrawals] = useState<Tables<"withdrawals">[]>([]);
  const [financialOverview, setFinancialOverview] = useState<AdminFinancialOverview | null>(null);
  const [dataCapHit, setDataCapHit] = useState<{ field: string; count: number }[]>([]);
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
  // Falha ao carregar/atualizar os dados do painel: fica na tela até a próxima carga dar certo.
  const [loadError, setLoadError] = useState(false);
  // A aba ativa vive na URL (?tab=...) para sobreviver a refresh e voltar/avançar.
  const urlTab = searchParams.get("tab") ?? "";
  const access = { isEmployee, hasSupportPerm };
  const activeTab: TabId = resolveActiveTab(urlTab, access);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  // "Ir para uma tela": Ctrl K, a pílula de busca do topo e o "Mais" da barra de baixo abrem o mesmo popup.
  const [navOpen, setNavOpen] = useState(false);
  // Última aba aberta em cada seção: voltar à seção reabre onde a pessoa estava.
  const lastTabBySection = useRef<Record<string, TabId>>({});
  // Com muito espaço o período mostra mais atalhos no trilho.
  const roomyTop = useMinWidth(1560);
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>(() => {
    const today = todayInSaoPaulo();
    return { from: startOfDay(today), to: endOfDay(today) };
  });
  const latestRangeRef = useRef(dateRange);
  latestRangeRef.current = dateRange;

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
      const [dashboardResult, overviewResult] = await Promise.all([
        supabase.rpc("get_admin_dashboard_data" as never, {
          _from: fromIso, _to: toIso,
          _tx_limit: 5000, _profile_limit: 2000, _product_limit: 2000, _withdrawal_limit: 5000,
        } as never),
        supabase.rpc("get_admin_financial_overview" as never, { _from: fromIso, _to: toIso, _bucket: "day" } as never),
      ]);
      if (dashboardResult.error) throw dashboardResult.error;
      if (overviewResult.error) throw overviewResult.error;
      const data = dashboardResult.data;
      const payload = (data ?? {}) as {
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
      setFinancialOverview((overviewResult.data ?? null) as AdminFinancialOverview | null);
      const caps: { field: string; count: number }[] = [];
      if ((payload.transactions?.length ?? 0) >= 5000) caps.push({ field: "transações", count: 5000 });
      if ((payload.profiles?.length ?? 0) >= 2000) caps.push({ field: "perfis", count: 2000 });
      if ((payload.products?.length ?? 0) >= 2000) caps.push({ field: "produtos", count: 2000 });
      if ((payload.withdrawals?.length ?? 0) >= 5000) caps.push({ field: "saques", count: 5000 });
      setDataCapHit(caps);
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
  }, [dateRange.from, dateRange.to]);

  latestLoadRef.current = loadData;

  // ── Role check (runs ONCE when user is available) ──
  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate("/central", { replace: true }); return; }
    let cancelled = false;
    setRoleFailed(false);
    (async () => {
      try {
        const [adminRes, employeeRes, permRes] = await Promise.all([
          supabase.rpc("current_user_has_role", { _role: "admin" }),
          supabase.rpc("current_user_has_role", { _role: "employee" }),
          supabase.from("staff_permissions").select("permission_key").eq("user_id", user.id).eq("permission_key", "view_support"),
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
        setRoleChecked(true);
      } catch {
        if (!cancelled) setRoleFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [user, authLoading, navigate, roleAttempt]);

  // ── Data load (independent: reacts to date range changes, no role re-check) ──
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

  const handleWithdrawalAction = async (id: string, action: "approved" | "rejected") => {
    if (!isAdmin) { toast.error("Sem permissão"); return; }
    if (action === "approved") {
      toast.error("Saques estão indisponíveis sem uma adquirente configurada.");
      return;
    } else {
      const reason = await askReason({
        title: "Recusar este saque",
        description: "O valor reservado volta para o saldo do seller. O motivo fica registrado na auditoria; o seller recebe só o aviso de saque recusado.",
        label: "Motivo da recusa",
        minLength: 5,
        confirmLabel: "Recusar saque",
        tone: "danger",
      });
      if (!reason) return;
      const { error, data: updated } = await supabase.from("withdrawals").update({ status: "rejected", rejection_reason: reason.slice(0, 500), processed_by: user?.id ?? null }).eq("id", id).eq("status", "pending").select("id");
      if (error) { toast.error("Erro ao recusar"); return; }
      if (!updated || updated.length === 0) { toast.error("Saque já foi processado"); loadData(); return; }
      toast.success("Saque recusado");
      await logAdminAction("reject_withdrawal", "withdrawal", id, { reason });
    }
    loadData();
  };

  const queryClient = useQueryClient();
  const handleLogout = async () => {
    await logAdminAction("admin_logout", "session", user?.id ?? "unknown");
    try { await supabase.auth.signOut(); } catch { /* sem rede: a sessão local é descartada do mesmo jeito */ }
    queryClient.clear();
    navigate("/central", { replace: true });
  };

  const fmtCurrency = (v: number) => v === 0 ? "R$ 0,00" : `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pendingWdCount = withdrawals.filter(w => w.status === "pending").length;
  const activeTabLabel = NAV_SECTIONS.flatMap(s => s.items).find(i => i.id === activeTab)?.label || "";
  const activeSectionLabel = NAV_SECTIONS.find(s => s.items.some(i => i.id === activeTab))?.label || "";

  const handleTabChange = useCallback((tabId: TabId) => {
    if (!canOpenTab(tabId, { isEmployee, hasSupportPerm })) {
      toast.error("Sem permissão para acessar esta área");
      return;
    }
    // Clicar na aba que já está aberta não empilha outra entrada no histórico do navegador.
    if (tabId !== activeTab) setSearchParams({ tab: tabId });
    // A casca nova rola a página inteira (não há mais uma área de conteúdo com rolagem própria).
    window.scrollTo(0, 0);
    // No celular quem rola é o #root (regra antiga `overflow-x: hidden` em html, body e #root).
    document.getElementById("root")?.scrollTo?.(0, 0);
  }, [isEmployee, hasSupportPerm, activeTab, setSearchParams]);

  // ── Auto refresh silencioso a cada 60s (só com a aba do navegador visível) ──
  useEffect(() => {
    if (!roleChecked) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") loadData();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [roleChecked, loadData]);

  // ── Atalho: ⌘K/Ctrl+K abre a busca de telas (o Esc fecha o próprio popup) ──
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

  // Volume aprovado do período: vem do agregado do servidor (não é limitado como as listas abaixo).
  const periodVolume = financialOverview?.summary?.gross_volume;
  const allSections = sectionsFor(access);
  const activeSection = allSections.find(sec => sec.items.some(i => i.id === activeTab)) ?? allSections[0];
  if (activeSection) lastTabBySection.current[activeSection.id] = activeTab;
  const openSection = (sectionId: string) => {
    const sec = allSections.find(x => x.id === sectionId);
    if (!sec) return;
    const remembered = lastTabBySection.current[sectionId];
    const target = remembered && sec.items.some(i => i.id === remembered) ? remembered : sec.items[0]?.id;
    if (target) handleTabChange(target as TabId);
  };

  const themeButtonLabel = theme === "dark" ? "Tema claro" : "Tema escuro";
  const ThemeIcon = theme === "dark" ? Sun : Moon;
  const syncTime = lastSync ? lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;

  if (roleFailed || loading) {
    return (
      <CnRoot area="admin" canvas className="adx-gate">
        <div className="adx-gate-card cn-card" role={roleFailed ? "alert" : "status"}>
          <span className="cn-brand-tile"><BrandLogo size={28} plate={false} inverse variant="classic" /></span>
          {roleFailed ? (
            <>
              <ErrorState title="Não deu para confirmar seu acesso" text="Costuma ser a conexão. Nenhuma permissão foi alterada. Tente de novo; se continuar, saia e entre outra vez." onRetry={() => setRoleAttempt((n) => n + 1)} />
              <Button variant="ghost" icon={<LogOut />} onClick={handleLogout}>Sair</Button>
            </>
          ) : (
            <>
              <p className="cn-h2">Abrindo o painel</p>
              <Spinner label="Carregando painel..." />
            </>
          )}
        </div>
      </CnRoot>
    );
  }

  const withdrawalsLabel = pendingWdCount === 1 ? "1 saque pendente" : `${pendingWdCount} saques pendentes`;
  const countFor = (tabId: string) => (tabId === "withdrawals" && isAdmin ? pendingWdCount : 0);
  const sectionBadge = (sectionId: string) => allSections.find((s) => s.id === sectionId)?.items.reduce((n, i) => n + countFor(i.id), 0) ?? 0;
  const canOpen = (tabId: string) => canOpenTab(tabId, access);

  const island = (
    <NavIsland
      label="Seções do painel"
      className="adx-island"
      brand={<>
        <BrandLogo size={34} withWordmark inverse plate={false} variant="classic" />
        <span className="adx-island-tag">{isEmployee ? "equipe" : "admin"}</span>
      </>}
      foot={<>
        {isAdmin && pendingWdCount > 0 && (
          <button type="button" className="adx-island-queue" onClick={() => handleTabChange("withdrawals")}>
            <span className="adx-island-queue-n">{pendingWdCount}</span>
            <span className="adx-island-queue-text"><b>{pendingWdCount === 1 ? "saque esperando" : "saques esperando"}</b><small>Na fila de revisão</small></span>
            <span className="adx-island-queue-go" aria-hidden><Icon name="arrow-right" /></span>
          </button>
        )}
        <Menu side="top" align="start" label="Conta e preferências" trigger={
          <NavUser avatar={<Avatar name={isEmployee ? "Equipe" : "Administrador"} />} name={isEmployee ? "Equipe" : "Administrador"} status={isEmployee ? "Painel da equipe" : "Acesso total"} aria-label="Conta e preferências" />
        }>
          <MenuLabel>Painel admin</MenuLabel>
          <MenuItem icon={<Search />} hint="Ctrl K" onSelect={() => setNavOpen(true)}>Ir para uma tela</MenuItem>
          <MenuItem icon={<ThemeIcon />} onSelect={toggleTheme}>{themeButtonLabel}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<LogOut />} tone="danger" onSelect={handleLogout}>Sair do painel</MenuItem>
        </Menu>
      </>}
    >
      {ISLAND_GROUPS.map((group) => {
        const secs = group.ids.map((id) => allSections.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
        if (secs.length === 0) return null;
        return (
          <NavGroup key={group.label} label={group.label}>
            {secs.map((sec) => (
              <NavItem key={sec.id} icon={sectionLook(sec.id).icon} active={sec.id === activeSection?.id} badge={sectionBadge(sec.id) || undefined} onClick={() => openSection(sec.id)}>
                {sec.label}
              </NavItem>
            ))}
          </NavGroup>
        );
      })}
    </NavIsland>
  );

  const bottom = (
    <BottomBar label="Atalhos do painel" className="adx-tabbar">
      {ADMIN_TABBAR.filter((i) => canOpen(i.id)).map((item) => (
        <BottomBarItem key={item.id} icon={item.icon} active={activeTab === item.id} onClick={() => handleTabChange(item.id)}>{item.label}</BottomBarItem>
      ))}
      {canOpen("withdrawals") && (
        <BottomBarAction icon={<Icon name="withdraw" />} onClick={() => handleTabChange("withdrawals")} className="adx-tabbar-fab">
          Saques
        </BottomBarAction>
      )}
      {ADMIN_TABBAR_END.filter((i) => canOpen(i.id)).map((item) => (
        <BottomBarItem key={item.id} icon={item.icon} active={activeTab === item.id} onClick={() => handleTabChange(item.id)}>{item.label}</BottomBarItem>
      ))}
      <BottomBarItem icon={<Icon name="dots" />} active={navOpen || ![...ADMIN_TABBAR, ...ADMIN_TABBAR_END].some((i) => i.id === activeTab) && activeTab !== "withdrawals"} onClick={() => setNavOpen(true)}>Mais</BottomBarItem>
    </BottomBar>
  );

  const screens = (activeSection?.items ?? []).map((item) => ({
    value: item.id,
    label: <>{item.label}{countFor(item.id) > 0 && <span className="cn-count" aria-label={withdrawalsLabel}>{countFor(item.id)}</span>}</>,
  }));

  return (
    <CnRoot area="admin" canvas className="adx-app">
      <Shell nav={island} bottom={bottom}>
        <main className="cn-page adx-page">
          {/* Topo sem barra: busca, período e botões redondos soltos sobre o fundo. */}
          <header className="adx-top">
            <div className="adx-top-lead">
              <span className="cn-brand-tile"><BrandLogo size={28} plate={false} inverse variant="classic" /></span>
              <div className="min-w-0">
                <p className="adx-top-eyebrow">{activeSectionLabel}</p>
                <p className="adx-top-title">{activeTabLabel}</p>
              </div>
            </div>
            <SearchPill placeholder="Buscar tela do admin" onClick={() => setNavOpen(true)} className="adx-top-search" />
            <div className="adx-top-end">
              {loadError ? (
                <span className="adx-sync" data-tone="bad"><i aria-hidden />Falha ao atualizar</span>
              ) : syncTime ? (
                <span className="adx-sync" title="Atualiza sozinho a cada minuto"><i aria-hidden />Atualizado às {syncTime}</span>
              ) : null}
              {PERIOD_TABS.has(activeTab) && (
                <AdminDateBar range={dateRange} onChange={setDateRange} className="adx-top-period"
                  presets={roomyTop ? ["today", "yesterday", "7d", "30d", "90d"] : ["today", "7d", "30d", "90d"]} />
              )}
              <IconButton label="Atualizar dados" variant="float" size="lg" onClick={loadData} disabled={syncing} className="adx-orb adx-orb--wide"
                title={syncTime ? `Atualizar agora. Última atualização às ${syncTime}; o painel atualiza sozinho a cada minuto.` : "Atualizar agora"}>
                <RefreshCw className={cn(syncing && "animate-spin")} />
              </IconButton>
              <IconButton label={themeButtonLabel} title={themeButtonLabel} variant="float" size="lg" onClick={toggleTheme} className="adx-orb adx-orb--wide"><ThemeIcon /></IconButton>
              <IconButton
                variant="float" size="lg" className="adx-orb"
                count={isAdmin && pendingWdCount > 0 ? pendingWdCount : undefined}
                label={pendingWdCount > 0 && isAdmin ? `${withdrawalsLabel}. Abrir Saques` : "Abrir Notificações"}
                title={pendingWdCount > 0 && isAdmin ? withdrawalsLabel : "Notificações"}
                onClick={() => handleTabChange(pendingWdCount > 0 && isAdmin ? "withdrawals" : isAdmin ? "notifications" : "god-mode")}
              >
                <Icon name="bell" />
              </IconButton>
              <IconButton label="Sair do painel" title="Sair" variant="float" size="lg" onClick={handleLogout} className="adx-orb adx-orb--wide"><LogOut /></IconButton>
            </div>
          </header>

          {screens.length > 1 && (
            <div className="adx-screens">
              <PillNav label={`Telas de ${activeSectionLabel}`} value={activeTab} onChange={(id) => handleTabChange(id)} items={screens} className="adx-pillnav" />
            </div>
          )}

          {loadError && (
            <Notice tone="bad" title="Não foi possível atualizar o painel"
              actions={<Button size="sm" variant="secondary" icon={<RefreshCw />} onClick={loadData} disabled={syncing}>Tentar de novo</Button>}>
              {syncTime
                ? `Vendas, sellers e saques abaixo são de ${syncTime}.`
                : "Os dados do período (vendas, sellers, produtos e saques) ainda não foram carregados."}
            </Notice>
          )}

          <div className="adx-root cn-rise" key={activeTab} data-admin-content>
            <Suspense fallback={<div className="adx-loading" aria-label="Carregando área administrativa"><Skeleton height={64} width="42%" /><Skeleton height={132} /><Skeleton height={320} /></div>}>
          {activeTab === "god-mode" && (
            <>
            {dataCapHit.length > 0 && (
              <Notice tone="warn" title="Parte dos dados do período">
                Mostrando os {dataCapHit.map(c => `${c.count} ${c.field} mais recentes`).join(", ")}. Pode haver mais registros no período escolhido.
              </Notice>
            )}
            <AdminOverviewTab
              transactions={transactions} profiles={profiles} products={products}
              withdrawals={withdrawals} onWithdrawalAction={handleWithdrawalAction}
              fmtCurrency={fmtCurrency}
              isEmployee={isEmployee} dateRange={dateRange}
               financialOverview={financialOverview}
              onNavigate={(id) => handleTabChange(id as TabId)}
            />
            </>
          )}
          {activeTab === "tools" && <ToolsCenter isAdmin={isAdmin} dateRange={dateRange} />}
          {activeTab === "command-center" && isAdmin && (
            <AdminCommandCenterTab
              dateRange={dateRange}
              fmtCurrency={fmtCurrency}
              onNavigate={(id) => handleTabChange(id as TabId)}
            />
          )}
          {activeTab === "analytics" && isAdmin && (
            <AdminAnalyticsTab dateRange={dateRange} fmtCurrency={fmtCurrency} />
          )}
          {activeTab === "transactions" && (
            <AdminTransactionsTab profiles={profiles} products={products} dateRange={dateRange} onNavigate={isAdmin ? (id) => handleTabChange(id as TabId) : undefined} />
          )}
          {activeTab === "sellers" && isAdmin && (
            <AdminSellersTab profiles={profiles} transactions={transactions} withdrawals={withdrawals} onReload={loadData} fmtCurrency={fmtCurrency} isAdmin={isAdmin} dateRange={dateRange} />
          )}
          {activeTab === "kyc" && isAdmin && <KycCenter isAdmin={isAdmin} />}
          {activeTab === "products" && <ProductsCenter isAdmin={isAdmin} />}
          {activeTab === "top-sellers" && isAdmin && (
            <AdminTopSellersTab dateRange={dateRange} fmtCurrency={fmtCurrency} />
          )}
          {activeTab === "top-products" && isAdmin && (
            <TopProductsCenter dateRange={dateRange} fmtCurrency={fmtCurrency} />
          )}
          {activeTab === "withdrawals" && isAdmin && (
            <AdminWithdrawalsTab withdrawals={withdrawals} profiles={profiles} onReload={loadData} />
          )}
          {activeTab === "risk-compliance" && isAdmin && (
            <AdminRiskComplianceTab />
          )}
          {activeTab === "abuse-metrics" && isAdmin && <AdminAbuseMetricsTab />}
          {activeTab === "financial-audit" && isAdmin && <FinancialAuditTab profiles={profiles} />}
          {activeTab === "refund-approvals" && isAdmin && <RefundApprovalsTab />}
          {activeTab === "staff-requests" && isAdmin && <StaffRequestsTab profiles={profiles} />}
          {activeTab === "acquirers-panel" && isAdmin && <AcquirersPanel profiles={profiles} />}
          {activeTab === "fin-metrics" && isAdmin && (
            <CnRoot area="admin" className="adx-fin">
              <AdminPageHeader
                title="Métricas financeiras"
                subtitle="Quanto entra, quanto sai e cada tipo de taxa, por período, seller e adquirente. O período daqui é próprio e não segue o seletor do topo."
              />
              <FinancialMetricsPanel profiles={profiles} />
            </CnRoot>
          )}
          {["medpix", "refunds", "chargeback", "premed"].includes(activeTab) && isAdmin && (
            <DisputesCenter
              onNavigate={(id) => handleTabChange(id as TabId)}
              initialType={activeTab === "refunds" ? "refund" : activeTab === "premed" ? "pre_med_pix" : activeTab === "chargeback" ? "chargeback" : "medpix"}
            />
          )}
          {activeTab === "employees" && isAdmin && <AdminEmployeesTab profiles={profiles} onReload={loadData} />}
          {activeTab === "managers" && isAdmin && <AdminManagersTab profiles={profiles} onReload={loadData} />}
          {activeTab === "staff-commissions" && isAdmin && <AdminStaffCommissionsTab profiles={profiles} />}
          {activeTab === "notifications" && isAdmin && <NotificationsCenter isAdmin={isAdmin} />}
          {activeTab === "coupons" && isAdmin && <CouponsCenter isAdmin={isAdmin} />}
          {activeTab === "courses" && isAdmin && <CoursesCenter isAdmin={isAdmin} />}
          {activeTab === "affiliates" && isAdmin && <AffiliatesCenter isAdmin={isAdmin} />}
          {activeTab === "subscriptions" && isAdmin && <SubscriptionsCenter isAdmin={isAdmin} />}
          {activeTab === "referrals" && isAdmin && <ReferralsCenter isAdmin={isAdmin} />}
          {activeTab === "payment-links" && isAdmin && <AdminPaymentLinksTab />}
          {activeTab === "checkout-deliveries" && isAdmin && <AdminCheckoutDeliveriesTab />}
          {activeTab === "support" && (isAdmin || hasSupportPerm) && <SupportCenter isAdmin={isAdmin} hasSupportAccess={hasSupportPerm} />}
          {activeTab === "rewards" && <RewardsCenter isAdmin={isAdmin} />}
          {activeTab === "corridas" && <RaceCenter isAdmin={isAdmin} />}
          {activeTab === "goals" && <GoalsCenter isAdmin={isAdmin} />}
          {activeTab === "audit" && isAdmin && <AuditCenter isAdmin={isAdmin} />}
          {activeTab === "error-logs" && isAdmin && <ErrorsCenter isAdmin={isAdmin} />}
          {activeTab === "inactive-sellers" && isAdmin && (
            <AdminInactiveSellersTab fmtCurrency={fmtCurrency} />
          )}
          {activeTab === "settings" && isAdmin && <SettingsCenter isAdmin={isAdmin} onNavigate={(id) => handleTabChange(id as TabId)} />}
            </Suspense>
          </div>
        </main>
      </Shell>
      <AdminNavigator open={navOpen} onOpenChange={setNavOpen} sections={allSections} activeTab={activeTab} onOpen={(id) => handleTabChange(id)}
        sectionLook={sectionLook} countFor={countFor}
        foot={<>
          <Button variant="ghost" size="sm" icon={<ThemeIcon />} onClick={toggleTheme}>{themeButtonLabel}</Button>
          <Button variant="danger-quiet" size="sm" icon={<LogOut />} onClick={handleLogout}>Sair do painel</Button>
        </>} />
      {reasonDialog}
    </CnRoot>
  );
}
