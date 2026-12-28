// Validação, no servidor, dos dados extras do cadastro da empresa (KYB) da CoinPag Sub.
// Formato = `kybPendingData` de src/features/auth/kybModel.ts. Sem Deno aqui: o vitest importa este arquivo.
// O banco confere de novo (CHECKs e app_private.sub_bootstrap_signup); aqui a regra é recusar o cadastro inteiro
// quando algo veio fora do formato, para a pessoa não achar que mandou um dado que se perdeu.
import { validCpf } from "./documents.ts";

export interface SubKyb {
  trade_name: string | null;
  website: string | null;
  segment: string;
  monthly_volume_band: string;
  ticket_band: string;
  representative: { cpf: string; role: string };
  partners: Array<{ name: string; cpf: string; share_pct: number }>;
  address: { cep: string; street: string; number: string; complement: string | null; district: string; city: string; state: string };
}

const SEGMENTS = ["gateway", "intermediador", "marketplace", "ecommerce", "outro"];
const VOLUMES = ["ate_500k", "500k_2m", "2m_10m", "10m_50m", "acima_50m"];
const TICKETS = ["ate_50", "50_200", "200_1000", "acima_1000"];
const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

const clean = (v: unknown): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
const digits = (v: unknown): string => typeof v === "string" ? v.replace(/\D/g, "") : "";
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const sized = (v: string, min: number, max: number) => v.length >= min && v.length <= max;

/** Devolve o KYB limpo ou `null` quando algo não confere (o chamador responde 400). */
export function parseSubKyb(raw: unknown): SubKyb | null {
  if (!isObj(raw)) return null;
  const trade = clean(raw.trade_name);
  const site = clean(raw.website);
  if (trade && !sized(trade, 1, 120)) return null;
  if (site && (!/^https:\/\/[^\s/$.?#][^\s]*$/i.test(site) || site.length > 254)) return null;
  const segment = clean(raw.segment), volume = clean(raw.monthly_volume_band), ticket = clean(raw.ticket_band);
  if (!SEGMENTS.includes(segment) || !VOLUMES.includes(volume) || !TICKETS.includes(ticket)) return null;

  if (!isObj(raw.representative)) return null;
  const repCpf = digits(raw.representative.cpf), repRole = clean(raw.representative.role);
  if (!validCpf(repCpf) || !sized(repRole, 2, 60)) return null;

  if (!Array.isArray(raw.partners) || raw.partners.length < 1 || raw.partners.length > 10) return null;
  const partners: SubKyb["partners"] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const p of raw.partners) {
    if (!isObj(p)) return null;
    const name = clean(p.name), cpf = digits(p.cpf);
    const share = typeof p.share_pct === "number" ? p.share_pct : NaN;
    if (!sized(name, 4, 120) || !name.includes(" ") || !validCpf(cpf) || seen.has(cpf)) return null;
    if (!Number.isFinite(share) || share <= 0 || share > 100 || Math.round(share * 100) !== share * 100) return null;
    seen.add(cpf);
    total += share;
    partners.push({ name, cpf, share_pct: share });
  }
  if (total > 100.0001) return null;

  if (!isObj(raw.address)) return null;
  const a = raw.address;
  const address = {
    cep: digits(a.cep), street: clean(a.street), number: clean(a.number), complement: clean(a.complement) || null,
    district: clean(a.district), city: clean(a.city), state: clean(a.state).toUpperCase(),
  };
  if (address.cep.length !== 8 || !sized(address.street, 2, 120) || !sized(address.number, 1, 10)
    || (address.complement && address.complement.length > 60) || !sized(address.district, 2, 80)
    || !sized(address.city, 2, 80) || !UFS.includes(address.state)) return null;

  return {
    trade_name: trade || null, website: site || null, segment, monthly_volume_band: volume, ticket_band: ticket,
    representative: { cpf: repCpf, role: repRole }, partners, address,
  };
}
