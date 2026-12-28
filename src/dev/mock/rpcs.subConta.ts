/**
 * Funções do painel do cliente da Sub no banco falso, para quem NÃO está no vitrine da gateway de exemplo: a conta
 * nova (persona `seller-novo`) vê o site real, que chama estas RPCs. Respondem no formato do servidor, vazias e
 * coerentes com uma empresa recém-aberta, ainda em análise: sem saldo, sem cobranças, sem envios, sem lotes, sem
 * agenda, sem extrato e sem chamadas de API. Sem elas o console enchia de "rpc sem fixture" e algumas telas liam
 * `null` como erro. Valores em centavos, como o servidor manda.
 */
import { me } from "./core";
import { table, visible } from "./db";

type Args = Record<string, any>;

const LIMITES = { per_tx_cents: null, daily_cents: null, nightly_cents: null };
const ALCADAS = { uma: null, duas: null };
const pageSize = (a: Args) => Math.max(1, Number(a._page_size ?? 25));

export const subContaHandlers: Record<string, (a: Args) => unknown> = {
  // Sacar: empresa em análise, saldo zero, as chaves Pix que a conta tiver (só máscara), nenhum saque.
  sub_withdraw_overview: () => {
    const keys = visible("pix_keys", table("pix_keys")).filter((k) => k.user_id === me()?.id);
    return {
      empresa: { status: "analise", cnpj_mascarado: null }, eu_dono: true, pode_sacar: true,
      saldo: { disponivel_cents: 0, a_liberar_cents: 0 }, proxima_liberacao: null, tarifa_cents: 0,
      destinos: keys.map((k) => ({ id: k.id, tipo: String(k.key_type ?? ""), mascarada: k.key_value_masked ?? null, cadastrada_em: k.created_at ?? null, aceita: k.key_type !== "cpf" })),
      saques: [], hoje: { pedido_cents: 0, quantidade: 0, envios_pedido_cents: 0 }, limites: LIMITES, alcadas: ALCADAS,
    };
  },
  sub_pix_transfers_page: () => ({
    rows: [], total: 0, counts: { todos: 0, aprovar: 0, processando: 0, concluido: 0, falhou: 0 },
    hoje: { enviado_cents: 0, pedido_cents: 0 }, limites: LIMITES, alcadas: ALCADAS,
  }),
  sub_pix_charges_page: () => ({ rows: [], total: 0, all: 0, counts: {}, resumo: { criadas: 0, pagas: 0, recebido_cents: 0 } }),
  sub_pix_batches_list: () => [],
  sub_list_settlements: () => ({ items: [], capped: false, regra: { settlement_days: 0, reserve_pct: 0, reserve_days: 0 } }),
  sub_extrato: () => ({ saldo_inicial: 0, limitado: false, linhas: [] }),
  sub_conciliacao_dias: () => [],
  sub_api_logs_page: (a) => ({ rows: [], total: 0, page: Number(a._page ?? 1), page_size: pageSize(a), counts: { all: 0, ok: 0, "4xx": 0, "5xx": 0 } }),
};
