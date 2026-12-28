/** Resultado de `admin_search_sellers` (nome ou e-mail de uma conta), usado pelos seletores e pela busca do painel. */
export interface SellerHit { user_id: string; name: string; email: string | null }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export function parseSellers(raw: unknown): SellerHit[] {
  return Array.isArray(raw)
    ? raw.filter(isObj).map((s) => ({ user_id: str(s.user_id), name: str(s.name) || "Conta sem nome", email: typeof s.email === "string" && s.email ? s.email : null })).filter((s) => s.user_id)
    : [];
}

/** Letras mínimas para perguntar ao servidor. */
export const SELLER_SEARCH_MIN = 2;

/** Situação da conta (cadastro/KYC) em português; o banco guarda em inglês. */
export function accountLabel(s: string | null): string {
  switch (s) {
    case "active": case "approved": return "Aprovada";
    case "pending": case "pending_review": return "KYC pendente";
    case "blocked": return "Bloqueada";
    case "rejected": return "KYC recusado";
    default: return "—";
  }
}
