import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfDay, startOfDay, subDays } from "date-fns";
import { Coins, CreditCard, Gauge, LifeBuoy, LogOut, Moon, RefreshCw, Send, Sun, Users, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTheme } from "@/hooks/useTheme";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import { useIdleLogout } from "@/hooks/useIdleLogout";
import { useMinWidth } from "@/hooks/useMinWidth";
import { cn } from "@/lib/utils";
import AdminDateBar from "@/pages/admin/AdminDateBar";
import {
  Avatar, BottomBar, BottomBarItem, Button, CnRoot, Dialog, Icon, IconButton, Menu, MenuItem, MenuLabel, MenuSeparator, NavGroup, NavIsland,
  NavItem, NavUser, Notice, Shell, Skeleton,
} from "@/components/kit";
import { useAdminPortals } from "@/components/admin/useAdminPortals";
import "@/pages/admin/admin-next.css";
import { ROLE_LABEL, firstName, parsePortfolio, staffError, type Portfolio, type SectionId } from "./staffPanelModel";
import { useAuth } from "@/hooks/useAuth";
import { BrandLogo } from "@/components/BrandLogo";
import { PlatformScopeProvider } from "./scope";
import { PortfolioSection } from "./PortfolioSection";
import { SellersSection } from "./SellersSection";
import { SellerSheet } from "./SellerSheet";

const TransactionsSection = lazy(() => import("./TransactionsSection"));
const CommissionSection = lazy(() => import("./CommissionSection"));
const RequestsSection = lazy(() => import("./RequestsSection"));
const SupportCenter = lazy(() => import("@/features/admin-support/SupportCenter"));

interface NavEntry { id: SectionId; label: string; icon: LucideIcon; hint: string }

/** Seções que a conta pode abrir: depende do papel (gerente tem comissão e pedidos) e das permissões. */
export function sectionsFor(p: Pick<Portfolio, "role" | "flags"> | null): NavEntry[] {
  const platform = p?.role === "employee";
  const all: (NavEntry & { show: boolean })[] = [
    { id: "carteira", label: platform ? "Visão geral" : "Carteira", icon: Gauge, hint: platform ? "A plataforma no período" : "Sua carteira no período", show: true },
    { id: "sellers", label: "Sellers", icon: Users, hint: platform ? "Todos os sellers da plataforma" : "Sellers da sua carteira", show: true },
    { id: "vendas", label: "Vendas", icon: CreditCard, hint: platform ? "Vendas da plataforma" : "Vendas da carteira", show: !!p?.flags.viewTransactions },
    { id: "suporte", label: "Suporte", icon: LifeBuoy, hint: "Chamados dos sellers", show: !!p?.flags.viewSupport },
    { id: "comissao", label: "Comissão", icon: Coins, hint: "Seu saldo e pagamentos", show: p?.role === "manager" },
    { id: "pedidos", label: "Pedidos ao dono", icon: Send, hint: "Pedidos que só o dono aprova", show: p?.role === "manager" },
  ];
  return all.filter((s) => s.show).map(({ show: _show, ...s }) => s);
}

const PERIOD_SECTIONS = new Set<SectionId>(["carteira", "sellers", "vendas", "comissao"]);

/**
 * Painel da equipe. Gerente: só a carteira dele, desde o vínculo, com comissão e pedidos ao dono. Funcionário:
 * todos os sellers da plataforma, cada coisa com a permissão que o dono marcou. Quem decide o alcance é o servidor
 * (`app_private.staff_reach`); cada ação é conferida de novo lá (permissão + alcance).
 */
export default function StaffPanel() {
  useSellerSkin();
  // Popups e fichas abrem em portal: este gancho põe neles o escopo do desenho novo (o mesmo do admin).
  useAdminPortals();
  useIdleLogout(30, "/gerentes");
  useEffect(() => {
    document.documentElement.classList.add("vp-admin");
    return () => document.documentElement.classList.remove("vp-admin");
  }, []);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const [params, setParams] = useSearchParams();
  const [range, setRange] = useState(() => ({ from: startOfDay(subDays(new Date(), 29)), to: endOfDay(new Date()) }));
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [openSeller, setOpenSeller] = useState<string | null>(null);
  // No celular as seções que não cabem na barra de baixo, o tema e o sair ficam no "Mais" (folha de baixo).
  const [menuOpen, setMenuOpen] = useState(false);
  const roomyTop = useMinWidth(1560);

  const q = useQuery({
    queryKey: ["staff-portfolio", range.from.toISOString(), range.to.toISOString(), page, search],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_staff_portfolio_dashboard", { _from: range.from.toISOString(), _to: range.to.toISOString(), _page: page, _search: search });
      if (error) throw error;
      return parsePortfolio(data);
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  // O nome de quem entrou, para a saudação. A chave leva o id da conta: o nome de um nunca aparece para outro.
  const { user } = useAuth();
  const me = useQuery({
    queryKey: ["staff-me", user?.id ?? null],
    enabled: !!user?.id,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      try {
        const { data: row } = await supabase.from("profiles").select("full_name").eq("user_id", user!.id).maybeSingle();
        return firstName((row as { full_name?: string | null } | null)?.full_name) || null;
      } catch { return null; }
    },
  });

  const data = q.data ?? null;
  const sections = useMemo(() => sectionsFor(data), [data]);
  const requested = (params.get("s") ?? "carteira") as SectionId;
  const active: SectionId = sections.some((s) => s.id === requested) ? requested : "carteira";
  const current = sections.find((s) => s.id === active);

  const go = (id: SectionId) => {
    setMenuOpen(false);
    setParams((p) => { const n = new URLSearchParams(p); if (id === "carteira") n.delete("s"); else n.set("s", id); return n; }, { replace: true });
  };

  const logout = async () => {
    await supabase.auth.signOut();
    qc.clear();
    navigate("/gerentes", { replace: true });
  };

  const refreshAll = () => { void qc.invalidateQueries({ queryKey: ["staff-portfolio"] }); void qc.invalidateQueries({ queryKey: ["staff-seller"] }); void qc.invalidateQueries({ queryKey: ["staff-tx"] }); void qc.invalidateQueries({ queryKey: ["staff-commission"] }); };
  const themeLabel = theme === "dark" ? "Tema claro" : "Tema escuro";

  const platform = data?.role === "employee";
  const kyc = data?.metrics.kycPending ?? 0;
  const canReview = !!data && (data.flags.approveKyc || data.flags.rejectKyc);

  const ThemeIcon = theme === "dark" ? Sun : Moon;
  const who = me.data || (data ? ROLE_LABEL[data.role] : "Equipe");
  const scopeLabel = data ? (platform ? "Toda a plataforma" : "Sellers da carteira") : "Painel da equipe";
  // Barra de baixo: até três seções; o resto vai para o "Mais".
  const barSections = sections.slice(0, 3);
  const moreSections = sections.slice(3);
  const sectionIcon = (id: SectionId, Fallback: LucideIcon) =>
    id === "carteira" ? <Icon name="home" /> : id === "sellers" ? <Icon name="user" /> : id === "vendas" ? <Icon name="card" /> : id === "suporte" ? <Icon name="support" /> : id === "comissao" ? <Icon name="wallet" /> : <Fallback />;

  const island = (
    <NavIsland
      label="Menu do painel da equipe"
      className="adx-island"
      brand={<><BrandLogo size={34} withWordmark inverse plate={false} variant="classic" /><span className="adx-island-tag">equipe</span></>}
      foot={<>
        {canReview && kyc > 0 && (
          <button type="button" className="adx-island-queue" onClick={() => go("sellers")}>
            <span className="adx-island-queue-n">{kyc}</span>
            <span className="adx-island-queue-text"><b>{kyc === 1 ? "verificação esperando" : "verificações esperando"}</b><small>Documentos para analisar</small></span>
            <span className="adx-island-queue-go" aria-hidden><Icon name="arrow-right" /></span>
          </button>
        )}
        <Menu side="top" align="start" label="Conta e preferências" trigger={
          <NavUser avatar={<Avatar name={who} />} name={who} status={scopeLabel} aria-label="Conta e preferências" />
        }>
          <MenuLabel>{data ? ROLE_LABEL[data.role] : "Equipe"}</MenuLabel>
          <MenuItem icon={<ThemeIcon />} onSelect={toggleTheme}>{themeLabel}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<LogOut />} tone="danger" onSelect={() => void logout()}>Sair do painel</MenuItem>
        </Menu>
      </>}
    >
      <nav aria-label="Seções do painel" className="contents">
        <NavGroup label="Painel">
          {sections.map((sec) => (
            <NavItem key={sec.id} icon={sectionIcon(sec.id, sec.icon)} active={active === sec.id} onClick={() => go(sec.id)}
              badge={sec.id === "sellers" && kyc > 0 ? kyc : undefined}>
              {sec.label}
            </NavItem>
          ))}
        </NavGroup>
      </nav>
      {data && !data.flags.viewTransactions && !data.flags.viewSupport && data.role === "employee" && (
        <p className="stx-island-hint">Vendas e suporte aparecem aqui quando o dono liberar essas permissões para você.</p>
      )}
    </NavIsland>
  );

  const bottom = (
    <BottomBar label="Atalhos do painel da equipe">
      {barSections.map((sec) => (
        <BottomBarItem key={sec.id} icon={sectionIcon(sec.id, sec.icon)} active={active === sec.id} onClick={() => go(sec.id)}>{sec.id === "pedidos" ? "Pedidos" : sec.label}</BottomBarItem>
      ))}
      <BottomBarItem icon={<Icon name="dots" />} active={menuOpen || moreSections.some((m) => m.id === active)} onClick={() => setMenuOpen(true)}>Mais</BottomBarItem>
    </BottomBar>
  );

  return (
    <PlatformScopeProvider value={platform}>
    <CnRoot area="admin" canvas className="adx-app">
      <Shell nav={island} bottom={bottom}>
        <main className="cn-page adx-page stx-root">
          <header className="adx-top">
            <div className="adx-top-lead">
              <span className="cn-brand-tile"><BrandLogo size={28} plate={false} inverse variant="classic" /></span>
              <div className="min-w-0">
                <p className="adx-top-eyebrow">{scopeLabel}</p>
                <p className="adx-top-title">{current?.label ?? (platform ? "Visão geral" : "Carteira")}</p>
              </div>
            </div>
            <div className="adx-top-end">
              {PERIOD_SECTIONS.has(active) && (
                <AdminDateBar range={range} onChange={(r) => { setRange(r); setPage(1); }} className="adx-top-period"
                  presets={roomyTop ? ["today", "7d", "30d", "90d", "365d"] : ["today", "7d", "30d", "90d"]} />
              )}
              <IconButton label="Atualizar" title="Atualizar agora. O painel também atualiza sozinho a cada minuto." variant="float" size="lg" onClick={refreshAll} disabled={q.isFetching} className="adx-orb">
                <RefreshCw className={cn(q.isFetching && "animate-spin")} />
              </IconButton>
              <IconButton label={themeLabel} title={themeLabel} variant="float" size="lg" onClick={toggleTheme} className="adx-orb adx-orb--wide"><ThemeIcon /></IconButton>
              <IconButton label="Sair do painel" title="Sair" variant="float" size="lg" onClick={() => void logout()} className="adx-orb adx-orb--wide"><LogOut /></IconButton>
            </div>
          </header>

          {q.isError && (
            <Notice tone="bad"
              actions={<Button size="sm" variant="secondary" icon={<RefreshCw />} onClick={() => void q.refetch()}>Tentar de novo</Button>}>
              {data ? "Não foi possível atualizar. Os números abaixo são da última leitura." : `Não foi possível carregar sua carteira. ${staffError(q.error)}`}
            </Notice>
          )}

          <div className="adx-root cn-rise" key={active} data-admin-content>
            <Suspense fallback={<div className="adx-loading" aria-label="Carregando"><Skeleton height={64} width="42%" /><Skeleton height={132} /><Skeleton height={320} /></div>}>
              {active === "carteira" && <PortfolioSection data={data} loading={q.isPending} range={range} onOpenSeller={setOpenSeller} onGo={go} name={me.data ?? null} />}
              {active === "sellers" && (
                <SellersSection data={data} loading={q.isPending} fetching={q.isFetching} search={search} page={page}
                  onSearch={(v) => { setSearch(v); setPage(1); }} onPage={setPage} onOpen={setOpenSeller} />
              )}
              {active === "vendas" && data && <TransactionsSection range={range} />}
              {active === "suporte" && data && <SupportCenter isAdmin={false} hasSupportAccess={data.flags.viewSupport} />}
              {active === "comissao" && data && <CommissionSection data={data} range={range} />}
              {active === "pedidos" && data && <RequestsSection />}
            </Suspense>
          </div>
        </main>
      </Shell>

      <Dialog open={menuOpen} onOpenChange={setMenuOpen} size="sm" title="Mais" description={scopeLabel}>
        <div className="stx-more">
          {sections.map((sec) => (
            <button key={sec.id} type="button" className="adx-nav-hit" aria-current={active === sec.id ? "page" : undefined} onClick={() => go(sec.id)}>
              <span className="stx-more-ic" aria-hidden>{sectionIcon(sec.id, sec.icon)}</span>
              <span className="adx-nav-hit-text"><b>{sec.label}</b><small>{sec.hint}</small></span>
              {sec.id === "sellers" && kyc > 0 && <span className="cn-count">{kyc}</span>}
            </button>
          ))}
        </div>
        <div className="stx-more-foot">
          <Button variant="ghost" size="sm" icon={<ThemeIcon />} onClick={toggleTheme}>{themeLabel}</Button>
          <Button variant="danger-quiet" size="sm" icon={<LogOut />} onClick={() => void logout()}>Sair do painel</Button>
        </div>
      </Dialog>

      <SellerSheet sellerId={openSeller} portfolio={data} onClose={() => setOpenSeller(null)} onChanged={() => void qc.invalidateQueries({ queryKey: ["staff-portfolio"] })} />
    </CnRoot>
    </PlatformScopeProvider>
  );
}
