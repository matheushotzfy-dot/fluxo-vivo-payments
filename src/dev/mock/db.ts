/**
 * Banco em memória do modo vitrine. Cada tabela nasce de uma fixture escrita à mão (fixtures/) ou,
 * na falta dela, das linhas geradas a partir dos tipos (generated/tables.json).
 * As escritas valem só enquanto a página está aberta.
 */
import generatedTables from "./generated/tables.json";
import { isStaff, me, persona, resolveTokens, warn, world } from "./core";
import { handTables } from "./fixtures";

export type Row = Record<string, any>;
const generated = generatedTables as unknown as Record<string, Row[]>;
const cache = new Map<string, Row[]>();

/** Colunas da tabela com um valor "vazio" de cada tipo: completa as fixtures escritas à mão. */
function blankRow(table: string): Row {
  const sample = generated[table]?.[0];
  const out: Row = {};
  if (!sample) return out;
  const all = generated[table];
  for (const key of Object.keys(sample)) {
    const filled = all.find((r) => r[key] !== null && r[key] !== undefined)?.[key];
    out[key] = typeof filled === "number" ? 0 : typeof filled === "boolean" ? false : null;
  }
  return out;
}

export function table(name: string): Row[] {
  let rows = cache.get(name);
  if (rows) return rows;
  const hand = handTables[name];
  if (hand) {
    const blank = blankRow(name);
    rows = hand().map((r) => ({ ...blank, ...r }));
  } else if (generated[name]) {
    rows = resolveTokens(generated[name]);
  } else {
    warn(`tabela sem fixture: ${name}`);
    rows = [];
  }
  cache.set(name, rows);
  return rows;
}

export const knownTable = (name: string) => !!handTables[name] || !!generated[name];

/* ───────── quem enxerga o quê (imitação simples das políticas do banco) ───────── */
const OPEN = new Set([
  "products_public", "product_pixels_public", "award_tiers", "revenue_races", "revenue_race_prizes", "platform_settings", "modules", "lessons",
  "lesson_attachments", "lesson_comments", "quizzes", "order_bumps", "subscription_plans", "revenue_goals", "retention_settings",
]);
const OWNER_COLUMNS = ["user_id", "seller_user_id", "owner_user_id", "affiliate_user_id", "co_producer_user_id", "manager_user_id", "seller_id"];

export function visible(name: string, rows: Row[]): Row[] {
  if (isStaff() || OPEN.has(name)) return rows;
  const who = me();
  if (!who) return [];
  if (!rows.length) return rows;
  if (name === "courses") {
    const access = new Set(table("user_access").filter((a) => a.user_id === who.id && a.status === "active").map((a) => a.course_id));
    return rows.filter((r) => r.user_id === who.id || (access.has(r.id) && r.is_published));
  }
  if (name === "user_access" || name === "certificates") {
    const own = new Set(table("courses").filter((c) => c.user_id === who.id).map((c) => c.id));
    return rows.filter((r) => r.user_id === who.id || own.has(r.course_id));
  }
  if (name === "co_productions") return rows.filter((r) => r.owner_user_id === who.id || r.co_producer_user_id === who.id || r.co_producer_email === who.email);
  const cols = OWNER_COLUMNS.filter((c) => c in rows[0]);
  if (!cols.length) return rows;
  return rows.filter((r) => cols.some((c) => r[c] === who.id));
}

/** Para as fixtures: linhas do seller de vitrine em tabelas geradas mudam de dono conforme a persona "seller-novo" (que não tem nada). */
export const personaIsEmpty = () => persona() === "seller-novo";
export { world };
