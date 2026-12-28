import { Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { SidebarProvider } from "@/components/ui/sidebar";
import { CnRoot, Shell, Spinner } from "@/components/kit";
import { SellerTopbar } from "@/components/seller-shell/SellerTopbar";
import { SellerSidebar } from "@/components/seller-shell/SellerSidebar";
import { pageTitleFor } from "@/components/seller-shell/pageTitle";
import { NotificationPanel, useNotificationCount } from "@/components/NotificationPanel";
import { KycOnboardingPopup } from "@/components/KycOnboardingPopup";
import { PinnedNotices } from "@/features/notifications/PinnedNotices";
import { useNotificationsLive } from "@/features/notifications/useNotificationsLive";
import { useTheme } from "@/hooks/useTheme";
import { ProfileProvider, useProfile } from "@/hooks/useProfile";
import { usePrefetchDashboardData } from "@/hooks/useQueryData";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { useSupportAlerts } from "@/hooks/useSupportUnread";
import { useKycStatus } from "@/hooks/useKycStatus";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSubAcceptInvites } from "@/features/sub/data/useSubCompany";
import { prefetchIdleRoutes } from "@/lib/routePrefetch";
import { kycBanner, topbarKyc, type KycKey } from "@/components/account/accountMeta";
import { MobileBottomNav } from "./MobileBottomNav";
import { GlobalSearchDialog } from "./GlobalSearchDialog";
import "./shell.css";

/** Enquanto a página do painel carrega, a casca (ilha, pílulas) continua na tela. */
function PageFallback() {
  return (
    <div className="sh-fallback">
      <Spinner label="Carregando a página" />
    </div>
  );
}

function DashboardLayoutInner() {
  const { theme } = useTheme();
  const { profile } = useProfile();
  const kyc = useKycStatus();
  const kycKey = kyc.resolved ? (kyc.state as KycKey) : undefined;
  const kycLook = kycKey ? topbarKyc(kycKey) : { label: "Verificação pendente", tone: "warn" as const };
  const banner = kycKey ? kycBanner(kycKey) : null;
  usePrefetchDashboardData();
  useRealtimeSync();
  useSupportAlerts();
  // CoinPag Sub: quem foi convidado para a equipe de uma empresa entra nela ao abrir o painel.
  useSubAcceptInvites();
  // Sino, avisos fixados da equipe e "Pix recebido" / "Pix gerado" na tela.
  useNotificationsLive();
  // Aquece os chunks das abas mais usadas em segundo plano (evita "só carregando").
  useEffect(() => { prefetchIdleRoutes(); }, []);
  // As classes do <html> continuam para o que ainda é legado e abre em portal (popups antigos, toasts).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("vp-seller");
    root.classList.toggle("vp-noir", theme === "dark");
    return () => root.classList.remove("vp-seller", "vp-noir");
  }, [theme]);

  const { pathname, search } = useLocation();
  // O Suporte guarda rascunhos e a conversa aberta no estado da página e limpa ?novo=/?chamado= depois de usar;
  // o Início faz o mesmo com ?cobrar=pix (o "Cobrar" do celular): trocar a query ali não pode remontar a tela.
  const routeKey = pathname === "/suporte" || pathname === "/dashboard" ? pathname : pathname + search;
  const full = pathname === "/suporte";
  const scrollRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = useNotificationCount();
  const { hidden: privacyHidden, toggle: togglePrivacy } = usePrivacyMode();
  const mobileTitle = pageTitleFor(pathname, search);

  useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0, left: 0 });
  }, [routeKey]);

  // Ctrl/Cmd + K abre a busca.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const who = { name: profile?.full_name, email: profile?.email, avatarUrl: profile?.avatar_url, kyc: kycKey };

  return (
    <SidebarProvider open={false} onOpenChange={() => {}} className="block">
      <CnRoot area="seller" canvas hideValues={privacyHidden} className="sh-root">
        <Shell
          nav={<SellerSidebar {...who} statusLabel={kycLook.label} />}
          bottom={<MobileBottomNav {...who} onOpenSearch={() => setSearchOpen(true)} />}
        >
          <div
            ref={scrollRef}
            className="sh-scroll"
            data-full={full || undefined}
            data-mtitle={mobileTitle ? "" : undefined}
          >
            <SellerTopbar
              {...who}
              title={mobileTitle}
              banner={banner}
              unread={unreadCount}
              notificationsOpen={notifOpen}
              onOpenNotifications={() => setNotifOpen((v) => !v)}
              onOpenSearch={() => setSearchOpen(true)}
              hidden={privacyHidden}
              onToggleHidden={togglePrivacy}
            />
            <PinnedNotices className="sh-pinned" />
            <div key={routeKey} className="sh-page">
              <Suspense fallback={<PageFallback />}><Outlet /></Suspense>
            </div>
          </div>
        </Shell>

        <GlobalSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
        <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} />
      </CnRoot>
      <KycOnboardingPopup />
    </SidebarProvider>
  );
}

export function DashboardLayout() {
  return (
    <ProfileProvider>
      <DashboardLayoutInner />
    </ProfileProvider>
  );
}
