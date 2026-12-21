/** Formato dos dados de exemplo da CoinPag Sub (modo vitrine). Ver `src/dev/mock/subShowcase.ts`. */
export type SubTone = "ok" | "warn" | "bad" | "run";
export interface SubShowcase {
  company: { name: string; account: string; agency: string };
  manager: { name: string; status: string };
  counts: { lotes: number; med: number; webhooks: number };
  balance: {
    available: number; dayDelta: number;
    toSettle: number; toSettleNote: string;
    med: number; medOpen: number;
    success: { rate: number; fails: number; ops: number };
  };
  today: Record<"in" | "out", { amount: number; count: number; delta: number; spark: number[] }>;
  flow: Partial<Record<"24h" | "7d" | "30d", { in: number[]; out: number[] }>>;
  subaccounts: number;
  nextSettleShort: string;
  pending: Array<{ id: string; tone: SubTone; icon: "med" | "lote" | "webhook"; title: string; desc: string; strong?: string; action: string; to: string; primary?: boolean }>;
  limit: { used: number; total: number };
  transactions: Array<{ id: string; dir: "in" | "out"; who: string; sub: string; e2e: string; status: SubTone; at: string; amount: number }>;
  settlements: Array<{ id: string; at: string; count: number; amount: number }>;
  health: Array<{ label: string; ok: boolean }>;
}
