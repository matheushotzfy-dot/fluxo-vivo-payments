/**
 * Tela Sacar da CoinPag Sub. O saque é um ENVIO PIX da Sub (`sub_pix_transfers` com `purpose = 'saque'`) para a
 * chave Pix cadastrada da empresa: mesmos limites, alçada, senha recente e idempotência de Transferências, e o
 * dinheiro sai do balde `disponivel` de `sub_balances` (valor + tarifa reservados na criação).
 *
 *  - Site real: lê `sub_withdraw_overview` e cria pela função `sub-pix`, ação `withdraw_create`.
 *  - Vitrine (`VITE_MOCK=1`): os números de `src/dev/mock/subWorld.ts` (o mesmo saldo da Visão geral, o "a liberar"
 *    da Liquidação e o saque de cada dia do Extrato). Um saque pedido no vitrine fica só na tela.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePixKeys } from "@/hooks/useQueryData";
import { SHOWCASE_ON } from "./useSubShowcase";
import { PANEL_ENV, useVitrine } from "./useSubMoney";
import { useSubShowcase } from "./useSubShowcase";
import { ALCADA } from "@/components/sub-money/NovaTransferencia";

export type SaqueStatus = "aguardando" | "andamento" | "concluido" | "falhou" | "cancelado";

export interface SaqueItem {
  id: string;
  criadoEm: string;
  /** Valor que vai para a conta da empresa (reais). A tarifa sai do saldo à parte. */
  valor: number;
  tarifa: number;
  status: SaqueStatus;
  motivo: string | null;
  /** Quem pediu ("Você", o nome do membro). */
  por: string;
  destino: string | null;
  e2e: string | null;
  aprovacoes: { precisa: number; recebidas: number };
}

export interface SaqueDestino {
  id: string;
  /** cnpj, email, phone/telefone, random/aleatoria, cpf */
  tipo: string;
  mascarada: string;
  cadastradaEm: string | null;
  /** false = o servidor recusa (chave CPF, ou CNPJ diferente do da empresa). */
  aceita: boolean;
}

export interface SaquesData {
  disponivel: number;
  aLiberar: number;
  proxima: { em: string; valor: number } | null;
  /** Tarifa por envio, em reais (a mesma de Transferências). */
  tarifa: number;
  destinos: SaqueDestino[];
  saques: SaqueItem[];
  hoje: { total: number; count: number };
  /** Limites da empresa em reais (null = a CoinPag Sub ainda não definiu); `usadoHoje` soma todos os envios da conta principal. */
  limites: { porEnvio: number | null; diario: number | null; usadoHoje: number };
  /** Acima de `uma`, 1 aprovação; acima de `duas`, 2 (reais; null = sem alçada). */
  alcadas: { uma: number | null; duas: number | null };
  podeSacar: boolean;
  empresaStatus: string | null;
  souDono: boolean;
}

export interface SaquesView {
  data: SaquesData | undefined;
  loading: boolean;
  error: boolean;
  fetching: boolean;
  refetch: () => void;
  vitrine: boolean;
}

interface OverviewApi {
  empresa: { status: string; cnpj_mascarado: string | null };
  eu_dono: boolean;
  pode_sacar: boolean;
  saldo: { disponivel_cents: number; a_liberar_cents: number };
  proxima_liberacao: { em: string; valor_cents: number } | null;
  tarifa_cents: number;
  destinos: Array<{ id: string; tipo: string; mascarada: string | null; cadastrada_em: string | null; aceita: boolean }>;
  saques: Array<{ id: string; public_id: string; amount_cents: number; fee_cents: number; status: string; dest_key_masked: string | null; failure_reason: string | null;
    e2e_id: string | null; required_approvals: number; approvals_count: number; mine: boolean; created_by_name: string | null; created_at: string }>;
  hoje: { pedido_cents: number; quantidade: number; envios_pedido_cents: number };
  limites: { per_tx_cents?: number | null; daily_cents?: number | null } | null;
  alcadas: { uma: number | null; duas: number | null } | null;
}

const STATUS_DB: Record<string, SaqueStatus> = {
  aguardando_aprovacao: "aguardando", pronto: "andamento", enviando: "andamento", em_processamento: "andamento",
  concluido: "concluido", falhou: "falhou", cancelado: "cancelado", recusado: "cancelado", expirado: "cancelado",
};
const reais = (c: number | null | undefined) => (c == null ? null : Number(c) / 100);

/** A leitura do servidor no formato da tela. Exportada para o teste. */
export function saquesDoBanco(o: OverviewApi): SaquesData {
  return {
    disponivel: Number(o.saldo?.disponivel_cents ?? 0) / 100,
    aLiberar: Number(o.saldo?.a_liberar_cents ?? 0) / 100,
    proxima: o.proxima_liberacao ? { em: o.proxima_liberacao.em, valor: Number(o.proxima_liberacao.valor_cents) / 100 } : null,
    tarifa: Number(o.tarifa_cents ?? 0) / 100,
    destinos: (o.destinos ?? []).map((d) => ({ id: d.id, tipo: d.tipo, mascarada: d.mascarada ?? "Chave cadastrada", cadastradaEm: d.cadastrada_em, aceita: !!d.aceita })),
    saques: (o.saques ?? []).map((s) => ({
      id: s.public_id || s.id, criadoEm: s.created_at, valor: s.amount_cents / 100, tarifa: s.fee_cents / 100, status: STATUS_DB[s.status] ?? "cancelado",
      motivo: s.failure_reason, por: s.mine ? "Você" : s.created_by_name ?? "Membro da equipe", destino: s.dest_key_masked, e2e: s.e2e_id,
      aprovacoes: { precisa: s.required_approvals ?? 0, recebidas: s.approvals_count ?? 0 },
    })),
    hoje: { total: Number(o.hoje?.pedido_cents ?? 0) / 100, count: Number(o.hoje?.quantidade ?? 0) },
    limites: { porEnvio: reais(o.limites?.per_tx_cents), diario: reais(o.limites?.daily_cents), usadoHoje: Number(o.hoje?.envios_pedido_cents ?? 0) / 100 },
    alcadas: { uma: reais(o.alcadas?.uma), duas: reais(o.alcadas?.duas) },
    podeSacar: !!o.pode_sacar,
    empresaStatus: o.empresa?.status ?? null,
    souDono: !!o.eu_dono,
  };
}

/** Quantas aprovações um saque desse valor vai pedir (mesma regra de `sub_required_approvals`). */
export function aprovacoesPara(valor: number, a: SaquesData["alcadas"]): 0 | 1 | 2 {
  if (a.duas != null && valor > a.duas) return 2;
  if (a.uma != null && valor > a.uma) return 1;
  return 0;
}

const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export function useSaques(): SaquesView {
  const { user } = useAuth();
  const v = useVitrine();
  const show = useSubShowcase();
  const { data: pixKeys = [] } = usePixKeys();
  const q = useQuery<SaquesData>({
    queryKey: ["sub-saques", user?.id],
    enabled: !SHOWCASE_ON && !!user?.id,
    staleTime: 10_000,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("sub_withdraw_overview" as never, { _env: PANEL_ENV } as never);
      if (error) throw error;
      return saquesDoBanco(data as unknown as OverviewApi);
    },
  });

  const vit = useMemo<SaquesData | null>(() => {
    if (!SHOWCASE_ON || !v || !show) return null;
    // O mesmo "a liberar" que a tela mostrava antes (a agenda inteira prevista, como na Visão geral).
    const previstas = v.agendaVitrine().filter((a) => a.status === "prevista");
    const prox = previstas.filter((a) => a.data).sort((a, b) => String(a.data).localeCompare(String(b.data)))[0];
    const saques: SaqueItem[] = v.saquesVitrine().map((e) => ({
      id: e.id, criadoEm: e.criadoEm, valor: e.valor, tarifa: e.tarifa, status: "concluido", motivo: null, por: e.criadoPor, destino: e.destino, e2e: e.e2e ?? null,
      aprovacoes: { precisa: e.aprovacoesPrecisa, recebidas: e.aprovadoPor?.length ?? 0 },
    }));
    const hoje = SP_DAY.format(new Date());
    const deHoje = saques.filter((s) => SP_DAY.format(new Date(s.criadoEm)) === hoje);
    return {
      disponivel: show.balance.available,
      aLiberar: Math.round(previstas.reduce((s, a) => s + a.valor, 0) * 100) / 100,
      proxima: prox?.data ? { em: prox.data, valor: Math.round(previstas.filter((a) => a.data === prox.data).reduce((s, a) => s + a.valor, 0) * 100) / 100 } : null,
      tarifa: v.SAQUE_TARIFA,
      destinos: pixKeys.map((k) => ({ id: k.id, tipo: k.key_type, mascarada: k.key_value_masked ?? "Chave cadastrada", cadastradaEm: k.created_at ?? null, aceita: k.key_type !== "cpf" })),
      saques,
      hoje: { total: deHoje.reduce((s, x) => s + x.valor, 0), count: deHoje.length },
      limites: { porEnvio: null, diario: show.limit.total, usadoHoje: show.limit.used },
      alcadas: { uma: ALCADA.a1, duas: ALCADA.a2 },
      podeSacar: true,
      empresaStatus: "ativa",
      souDono: true,
    };
  }, [v, show, pixKeys]);

  if (SHOWCASE_ON) return { data: vit ?? undefined, loading: !vit, error: false, fetching: false, refetch: () => {}, vitrine: true };
  return { data: q.data, loading: q.isLoading, error: q.isError, fetching: q.isFetching, refetch: () => { void q.refetch(); }, vitrine: false };
}
