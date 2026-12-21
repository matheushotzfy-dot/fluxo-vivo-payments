import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { SELLER_MOVED_ROUTES, SELLER_OFF_ROUTES, SUB_PLACEHOLDERS } from "@/components/seller-shell/navConfig";
import { Suspense, lazy } from "react";
import { Loader2 } from "lucide-react";
import Index from "./pages/Index";
import ScrollToTop from "@/components/ScrollToTop";
import { RequireAuth } from "@/hooks/useAuth";
import { RequireAdmin } from "@/hooks/useAdminGuard";
import { RequireManager } from "@/hooks/useManagerGuard";
import { ThemeProvider } from "@/hooks/useTheme";
import ImpersonationBanner from "./components/ImpersonationBanner";
import CookieConsent from "./components/CookieConsent";

/**
 * Route-level code splitting.
 * Only the landing page, auth and the seller dashboard ship in the main bundle;
 * every other route is fetched on demand, which keeps the initial payload small.
 */
// Só a landing (Index) vai no pacote inicial: quem abre o site não baixa o painel, o login nem os gráficos.
const Auth = lazy(() => import("./pages/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const DashboardLayout = lazy(() => import("@/components/layout/DashboardLayout").then((m) => ({ default: m.DashboardLayout })));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const DocumentacaoPublica = lazy(() => import("./pages/DocumentacaoPublica"));
const PerfilHub = lazy(() => import("./pages/PerfilHub"));
const SaquesHub = lazy(() => import("./pages/financeiro/SaquesHub"));
const ConfigFinanceiro = lazy(() => import("./pages/financeiro/ConfigFinanceiro"));
const IntegracoesHub = lazy(() => import("./pages/IntegracoesHub"));
const EmImplantacao = lazy(() => import("./pages/sub/EmImplantacao"));
const SubExtrato = lazy(() => import("./pages/sub/Extrato"));
const SubCobrancas = lazy(() => import("./pages/sub/PixCobrancas"));
const SubTransferencias = lazy(() => import("./pages/sub/PixTransferencias"));
const SubLote = lazy(() => import("./pages/sub/PixLote"));
const SubLiquidacao = lazy(() => import("./pages/sub/Liquidacao"));
const SubSubcontas = lazy(() => import("./pages/sub/Subcontas"));
const SubSplit = lazy(() => import("./pages/sub/Split"));
const SubMed = lazy(() => import("./pages/sub/Med"));
const SubRelatorios = lazy(() => import("./pages/sub/Relatorios"));
const SubApiLogs = lazy(() => import("./pages/sub/ApiLogs"));
const SubTaxas = lazy(() => import("./pages/sub/TaxasLimites"));
const SubEquipe = lazy(() => import("./pages/sub/Equipe"));
const SubConfiguracoes = lazy(() => import("./pages/sub/Configuracoes"));
const Suporte = lazy(() => import("./pages/Suporte"));
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const ImpersonateReceiver = lazy(() => import("./pages/ImpersonateReceiver"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ManagerLogin = lazy(() => import("./pages/manager/ManagerLogin"));
const ManagerDashboard = lazy(() => import("./pages/manager/ManagerDashboard"));
const PartnerPanel = lazy(() => import("./pages/partner/PartnerPanel"));
const TermosDeUso = lazy(() => import("./pages/TermosDeUso"));
const PoliticaDePrivacidade = lazy(() => import("./pages/PoliticaDePrivacidade"));

/** Redireciona mantendo `?venda=`, `?search=` e o resto da query. */
function KeepQueryRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}
const StatusPage = lazy(() => import("./pages/StatusPage"));
/** Demonstração do kit do desenho novo: só existe em desenvolvimento (ver DESIGN.md). */
const KitDemo = import.meta.env.DEV ? lazy(() => import("./pages/KitDemo")) : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 2 * 60 * 1000,
      gcTime: 24 * 60 * 60 * 1000, // keep cached data 24h so it persists across tab switches
    },
    mutations: {
      retry: 0,
    },
  },
});

const persister = typeof window !== "undefined"
  ? createSyncStoragePersister({
      storage: window.localStorage,
      key: "coinpag-query-cache",
      throttleTime: 1000,
    })
  : undefined;

/** Faixa de impersonação e aviso de cookies. */
function GlobalChrome() {
  return (
    <>
      <ImpersonationBanner />
      <CookieConsent />
    </>
  );
}

const RouteFallback = () => (
  <div className="vp-late flex min-h-[60vh] w-full items-center justify-center bg-background">
    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />
  </div>
);

const App = () => (
  <ErrorBoundary>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: persister!,
        maxAge: 24 * 60 * 60 * 1000,
        buster: "v1",
      }}
    >
      <BrowserRouter>
        <ThemeProvider>
          <TooltipProvider>
            <Sonner />
            <GlobalChrome />
            <ScrollToTop />

            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {KitDemo && <Route path="/kit" element={<KitDemo />} />}
                <Route path="/auth" element={<Auth />} />
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/impersonate-receiver" element={<ImpersonateReceiver />} />
                <Route path="/termos-de-uso" element={<TermosDeUso />} />
                <Route path="/politica-de-privacidade" element={<PoliticaDePrivacidade />} />
                <Route path="/status" element={<StatusPage />} />
               <Route path="/documentacao" element={<DocumentacaoPublica />} />
               <Route path="/docs" element={<Navigate to="/documentacao" replace />} />
                <Route path="/financeiro/identidade" element={<Navigate to="/perfil?tab=identidade" replace />} />
                <Route path="/" element={<Index />} />

                <Route path="/central" element={<AdminLogin />} />
                <Route path="/central/dashboard" element={<RequireAdmin><AdminDashboard /></RequireAdmin>} />
                <Route path="/central/configuracoes" element={<Navigate to="/central/dashboard?tab=settings" replace />} />

                <Route path="/gerentes" element={<ManagerLogin />} />
                <Route path="/gerentes/dashboard" element={<RequireManager><ManagerDashboard /></RequireManager>} />
                <Route path="/socio" element={<PartnerPanel />} />

                <Route
                  element={
                    <RequireAuth>
                      <DashboardLayout />
                    </RequireAuth>
                  }
                >
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/perfil" element={<PerfilHub />} />
                  {/* /financeiro/identidade já redirecionado na rota pública acima */}
                  <Route path="/suporte" element={<Suporte />} />
                  <Route path="/financeiro/extrato" element={<Navigate to="/extrato" replace />} />
                  <Route path="/financeiro/saques" element={<SaquesHub />} />
                  <Route path="/financeiro/config" element={<ConfigFinanceiro />} />
                  <Route path="/integracoes" element={<IntegracoesHub />} />
                  <Route path="/integracoes/webhooks" element={<Navigate to="/integracoes?tab=webhooks" replace />} />
                  <Route path="/integracoes/documentacao" element={<Navigate to="/integracoes?tab=api" replace />} />
                  <Route path="/integracoes/credenciais" element={<Navigate to="/integracoes?tab=keys" replace />} />
                  <Route path="/vendas/webhooks" element={<Navigate to="/integracoes?tab=webhooks" replace />} />
                  <Route path="/vendas/documentacao" element={<Navigate to="/integracoes?tab=api" replace />} />
                  {/* Telas que saíram (a conta virou sub): o endereço e tudo abaixo dele (ex.: /vendas/produtos/:id/editar) cai no Início. */}
                  {Object.entries(SELLER_OFF_ROUTES).map(([path, to]) => (
                    <Route key={path} path={`${path}/*`} element={<Navigate to={to} replace />} />
                  ))}
                  <Route path="/vendas/calculadora-lucro" element={<Navigate to="/taxas" replace />} />
                  <Route path="/vendas/central-ajuda" element={<Navigate to="/suporte" replace />} />
                  {/* Telas repetidas que viraram uma só (Transações Pix = Cobranças, Contestações = MED): o endereço antigo leva à nova
                      com a mesma query (os avisos do sino, gravados pelo servidor, usam `/vendas?venda=<id>`). */}
                  {Object.entries(SELLER_MOVED_ROUTES).map(([path, to]) => (
                    <Route key={path} path={path} element={<KeepQueryRedirect to={to} />} />
                  ))}

                  {/* A tela antiga de taxas (com cartão e boleto) virou Taxas e limites da Sub. */}
                  <Route path="/financeiro/taxas" element={<Navigate to="/taxas" replace />} />
                  {/* CoinPag Sub: telas de dinheiro (extrato, Pix e liquidação). */}
                  <Route path="/extrato" element={<SubExtrato />} />
                  <Route path="/pix/cobrancas" element={<SubCobrancas />} />
                  <Route path="/pix/transferencias" element={<SubTransferencias />} />
                  <Route path="/pix/lote" element={<SubLote />} />
                  <Route path="/liquidacao" element={<SubLiquidacao />} />
                  <Route path="/subcontas" element={<SubSubcontas />} />
                  <Route path="/split" element={<SubSplit />} />
                  <Route path="/med" element={<SubMed />} />
                  <Route path="/relatorios" element={<SubRelatorios />} />
                  <Route path="/desenvolvedores/logs" element={<SubApiLogs />} />
                  <Route path="/taxas" element={<SubTaxas />} />
                  <Route path="/equipe" element={<SubEquipe />} />
                  <Route path="/configuracoes" element={<SubConfiguracoes />} />
                  {/* CoinPag Sub: telas do menu novo que ainda não existem mostram "Em implantação" (SUB_PLACEHOLDERS). */}
                  {Object.keys(SUB_PLACEHOLDERS).map((path) => <Route key={path} path={path} element={<EmImplantacao />} />)}
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </TooltipProvider>
        </ThemeProvider>
      </BrowserRouter>
    </PersistQueryClientProvider>
  </ErrorBoundary>
);

export default App;
