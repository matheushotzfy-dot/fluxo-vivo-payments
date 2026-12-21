/**
 * Route prefetching.
 *
 * As rotas do app usam code splitting (React.lazy). Sem prefetch, cada troca de
 * aba baixa o chunk no momento do clique — é isso que causa a sensação de
 * "fica só carregando". Aqui pré-carregamos os chunks:
 *  - no hover/touch do item da sidebar (prefetchRoute)
 *  - em segundo plano quando o browser está ocioso (prefetchIdleRoutes)
 *
 * Os specifiers são idênticos aos de App.tsx, então o Vite resolve para o
 * MESMO chunk — o prefetch apenas aquece o cache do módulo.
 */

type Loader = () => Promise<unknown>;

export const routeLoaders: Record<string, Loader> = {
  "/dashboard": () => import("@/pages/Dashboard"),
  "/pix/cobrancas": () => import("@/pages/sub/PixCobrancas"),
  "/extrato": () => import("@/pages/sub/Extrato"),
  "/med": () => import("@/pages/sub/Med"),
  "/financeiro/saques": () => import("@/pages/financeiro/SaquesHub"),
  "/taxas": () => import("@/pages/sub/TaxasLimites"),
  "/financeiro/config": () => import("@/pages/financeiro/ConfigFinanceiro"),
  "/integracoes": () => import("@/pages/IntegracoesHub"),
  "/perfil": () => import("@/pages/PerfilHub"),
  "/suporte": () => import("@/pages/Suporte"),
};

/** Rotas priorizadas no prefetch ocioso (as mais acessadas). */
const IDLE_PRIORITY = [
  "/dashboard",
  "/extrato",
  "/pix/cobrancas",
  "/financeiro/saques",
  "/integracoes",
  "/perfil",
  "/taxas",
];

const started = new Set<string>();

function resolveLoader(path: string): Loader | undefined {
  if (routeLoaders[path]) return routeLoaders[path];
  // fallback: match do prefixo mais longo (ex.: /pix/cobrancas?venda=…)
  const key = Object.keys(routeLoaders)
    .filter((k) => path.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return key ? routeLoaders[key] : undefined;
}

/** Pré-carrega o chunk de uma rota. Seguro para chamar várias vezes. */
export function prefetchRoute(path: string): void {
  if (typeof window === "undefined" || !path) return;
  const loader = resolveLoader(path);
  if (!loader || started.has(path)) return;
  started.add(path);
  // Falha de rede aqui não pode quebrar a navegação — o lazy tenta de novo.
  loader().catch(() => started.delete(path));
}

/** Pré-carrega as rotas mais usadas quando o browser estiver ocioso. */
export function prefetchIdleRoutes(): void {
  if (typeof window === "undefined") return;
  const schedule = (cb: () => void, delay: number) => {
    const ric = (window as unknown as { requestIdleCallback?: (fn: () => void) => void })
      .requestIdleCallback;
    if (ric) ric(() => cb());
    else window.setTimeout(cb, delay);
  };
  IDLE_PRIORITY.forEach((path, index) => {
    // escalonado para não competir com o carregamento inicial
    schedule(() => prefetchRoute(path), 600 + index * 250);
  });
}
