/**
 * Leitura e escrita do painel da operação nas tabelas da Sub (`deploy/banco/sub-2026-12-28-09-admin-operacao.sql`).
 * Leitura: `sub_admin_*_page` e `sub_admin_company_detail` (só administrador). Escrita: `sub_admin_decide_company`,
 * `sub_admin_set_company_rules`, `sub_admin_review_subaccount`, `sub_admin_block_subaccount` e
 * `sub_admin_hold_settlement` — todas pedem motivo e a senha confirmada há pouco (o servidor confere) e gravam na
 * auditoria da empresa. Valores vêm em centavos; aqui viram reais.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { OpTone } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const cents = (v: unknown): number => Math.round(num(v)) / 100;
const centsOrNull = (v: unknown): number | null => { const n = numOrNull(v); return n === null ? null : Math.round(n) / 100; };
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

export interface Page<T, S> { items: T[]; total: number; summary: S }

/* ── empresas (KYB) ────────────────────────────────────────────────── */

export type CompanyStatus = "em_analise" | "pendencia" | "ativa" | "bloqueada" | "encerrada";
export const COMPANY_STATUS: Record<CompanyStatus, { label: string; tone: OpTone }> = {
  em_analise: { label: "Em análise", tone: "warn" }, pendencia: { label: "Com pendência", tone: "run" }, ativa: { label: "Ativa", tone: "ok" },
  bloqueada: { label: "Bloqueada", tone: "bad" }, encerrada: { label: "Encerrada", tone: "neutral" },
};
export const companyStatus = (s: string | null | undefined) => COMPANY_STATUS[(s ?? "em_analise") as CompanyStatus] ?? { label: s ?? "—", tone: "neutral" as OpTone };

export interface CompanyRules {
  perTx: number | null; daily: number | null; nightly: number | null; nightOwn: number | null;
  settlementDays: number; reservePct: number; reserveDays: number;
}
export interface Company {
  id: string; account: string | null; legalName: string; tradeName: string | null; cnpj: string | null; segment: string | null; volumeBand: string | null;
  repName: string | null; repCpf: string | null; city: string | null; state: string | null;
  status: CompanyStatus; statusReason: string | null; statusAt: string | null; createdAt: string;
  ownerId: string | null; ownerName: string | null; ownerEmail: string | null;
  rules: CompanyRules; docs: { total: number; sent: number; approved: number; refused: number }; partners: number;
}
export interface CompanyDetail extends Company {
  partnersList: Array<{ name: string; cpf: string | null; share: number | null; representative: boolean }>;
  documents: Array<{ id: string; type: string; fileName: string | null; path: string; size: number | null; status: string; reason: string | null; at: string; partner: string | null }>;
  balances: Record<"disponivel" | "a_liberar" | "reserva" | "bloqueado_med" | "bloqueado_judicial" | "reservado_envio", number>;
  subaccounts: { total: number; ativa: number; analise: number; bloqueada: number };
  medOpen: number; received30: { amount: number; count: number };
  audit: Array<{ at: string; action: string; by: string | null; reason: string | null }>;
}
export interface CompanySummary { em_analise: number; pendencia: number; ativa: number; bloqueada: number; encerrada: number; oldestWaitingAt: string | null }

export function parseCompany(o: Obj): Company {
  const r = isObj(o.rules) ? o.rules : {};
  const d = isObj(o.docs) ? o.docs : {};
  return {
    id: String(o.id ?? ""), account: str(o.account_number), legalName: str(o.legal_name) ?? "Empresa sem nome", tradeName: str(o.trade_name),
    cnpj: str(o.cnpj_masked), segment: str(o.segment), volumeBand: str(o.monthly_volume_band), repName: str(o.rep_name), repCpf: str(o.rep_cpf_masked),
    city: str(o.city), state: str(o.state), status: (str(o.status) ?? "em_analise") as CompanyStatus, statusReason: str(o.status_reason),
    statusAt: str(o.status_changed_at), createdAt: str(o.created_at) ?? "", ownerId: str(o.owner_user_id), ownerName: str(o.owner_name), ownerEmail: str(o.owner_email),
    rules: {
      perTx: centsOrNull(r.limit_per_tx_cents), daily: centsOrNull(r.limit_daily_cents), nightly: centsOrNull(r.limit_nightly_cents), nightOwn: centsOrNull(r.night_limit_cents),
      settlementDays: num(r.settlement_days), reservePct: num(r.reserve_pct), reserveDays: num(r.reserve_days),
    },
    docs: { total: num(d.total), sent: num(d.enviado), approved: num(d.aprovado), refused: num(d.recusado) }, partners: num(o.partners),
  };
}
export function parseCompaniesPage(raw: unknown): Page<Company, CompanySummary> {
  const o = isObj(raw) ? raw : {};
  const s = isObj(o.summary) ? o.summary : {};
  return {
    items: arr(o.items).map(parseCompany), total: num(o.total),
    summary: { em_analise: num(s.em_analise), pendencia: num(s.pendencia), ativa: num(s.ativa), bloqueada: num(s.bloqueada), encerrada: num(s.encerrada), oldestWaitingAt: str(s.oldest_waiting_at) },
  };
}
export function parseCompanyDetail(raw: unknown): CompanyDetail | null {
  if (!isObj(raw)) return null;
  const b = isObj(raw.balances) ? raw.balances : {};
  const sa = isObj(raw.subaccounts) ? raw.subaccounts : {};
  const rc = isObj(raw.received30) ? raw.received30 : {};
  return {
    ...parseCompany(raw),
    partnersList: arr(raw.partners_list).map((p) => ({ name: str(p.name) ?? "Sócio", cpf: str(p.cpf_masked), share: numOrNull(p.share_pct), representative: p.representative === true })),
    documents: arr(raw.documents).map((x) => ({ id: String(x.id ?? ""), type: str(x.doc_type) ?? "", fileName: str(x.file_name), path: str(x.path) ?? "", size: numOrNull(x.size), status: str(x.status) ?? "enviado", reason: str(x.review_reason), at: str(x.created_at) ?? "", partner: str(x.partner) })),
    balances: {
      disponivel: cents(b.disponivel), a_liberar: cents(b.a_liberar), reserva: cents(b.reserva), bloqueado_med: cents(b.bloqueado_med),
      bloqueado_judicial: cents(b.bloqueado_judicial), reservado_envio: cents(b.reservado_envio),
    },
    subaccounts: { total: num(sa.total), ativa: num(sa.ativa), analise: num(sa.analise), bloqueada: num(sa.bloqueada) },
    medOpen: num(raw.med_open), received30: { amount: cents(rc.cents), count: num(rc.count) },
    audit: arr(raw.audit).map((a) => ({ at: str(a.at) ?? "", action: str(a.action) ?? "", by: str(a.by), reason: isObj(a.details) ? str(a.details.motivo) : null })),
  };
}

export const KYB_DOC_LABEL: Record<string, string> = {
  contrato_social: "Contrato social", cartao_cnpj: "Cartão CNPJ", comprovante_endereco: "Comprovante de endereço", politica_pld: "Política de PLD/FT",
  politica_kyc: "Política de KYC", procuracao: "Procuração", socio_documento: "Documento do sócio", socio_selfie: "Selfie do sócio",
};
export const KYB_DOC_STATUS: Record<string, { label: string; tone: OpTone }> = {
  enviado: { label: "Enviado", tone: "run" }, aprovado: { label: "Aprovado", tone: "ok" }, recusado: { label: "Recusado", tone: "bad" }, substituido: { label: "Substituído", tone: "neutral" },
};

/* ── subcontas ─────────────────────────────────────────────────────── */

export interface AdminSubaccount {
  id: string; ref: string | null; name: string; kind: "pf" | "pj"; doc: string | null; email: string | null; status: "analise" | "ativa" | "bloqueada" | "encerrada";
  kyc: "pendente" | "basico" | "aprovado" | "recusado"; kycPending: string[]; blockScope: string | null; blockOrigin: string | null; blockReason: string | null;
  balance: number; toSettle: number; blocked: number; volume30: number; count30: number; medOpen: number; createdAt: string;
  company: { id: string; name: string; ownerId: string | null };
}
export interface SubaccountSummary { total: number; ativa: number; analise: number; bloqueada: number; encerrada: number }
const company = (v: unknown) => { const c = isObj(v) ? v : {}; return { id: String(c.id ?? ""), name: str(c.name) ?? "Gateway", ownerId: str(c.owner_user_id) }; };
export function parseSubaccountsPage(raw: unknown): Page<AdminSubaccount, SubaccountSummary> {
  const o = isObj(raw) ? raw : {};
  const s = isObj(o.summary) ? o.summary : {};
  return {
    items: arr(o.items).map((x) => {
      const blk = isObj(x.block) ? x.block : null;
      return {
        id: String(x.id ?? ""), ref: str(x.public_id), name: str(x.name) ?? "Subconta", kind: x.person_type === "pj" ? "pj" : "pf", doc: str(x.doc_masked), email: str(x.email),
        status: (str(x.status) ?? "analise") as AdminSubaccount["status"], kyc: (str(x.kyc_status) ?? "pendente") as AdminSubaccount["kyc"],
        kycPending: Array.isArray(x.kyc_pending) ? x.kyc_pending.map(String) : [], blockScope: blk ? str(blk.scope) : null,
        blockOrigin: str(x.block_origin) ?? (blk ? str(blk.origin) : null), blockReason: str(x.block_reason),
        balance: cents(x.balance_cents), toSettle: cents(x.to_settle_cents), blocked: cents(x.blocked_cents), volume30: cents(x.volume30_cents), count30: num(x.count30),
        medOpen: num(x.med_open), createdAt: str(x.created_at) ?? "", company: company(x.company),
      };
    }),
    total: num(o.total),
    summary: { total: num(s.total), ativa: num(s.ativa), analise: num(s.analise), bloqueada: num(s.bloqueada), encerrada: num(s.encerrada) },
  };
}

/* ── MED da Sub ────────────────────────────────────────────────────── */

export interface AdminMed {
  id: string; ref: string | null; e2e: string | null; company: { id: string; name: string; ownerId: string | null }; subconta: { id: string; name: string } | null;
  payer: string | null; amount: number; blocked: number; refunded: number; reason: string | null; status: "aberta" | "defesa" | "aceita" | "rejeitada" | "cancelada";
  openedAt: string; subDeadline: string | null; partnerDeadline: string | null; hasDefense: boolean;
}
export interface MedSummary { abertas: number; defesa: number; vencendo24h: number; bloqueado: number; decididas30d: number }
export function parseMedPage(raw: unknown): Page<AdminMed, MedSummary> {
  const o = isObj(raw) ? raw : {};
  const s = isObj(o.summary) ? o.summary : {};
  return {
    items: arr(o.items).map((x) => {
      const sc = isObj(x.subconta) ? x.subconta : null;
      return {
        id: String(x.id ?? ""), ref: str(x.public_id), e2e: str(x.e2e), company: company(x.company), subconta: sc ? { id: str(sc.id) ?? "", name: str(sc.name) ?? "" } : null,
        payer: str(x.payer), amount: cents(x.amount_cents), blocked: cents(x.blocked_cents), refunded: cents(x.refunded_cents), reason: str(x.reason),
        status: (str(x.status) ?? "aberta") as AdminMed["status"], openedAt: str(x.opened_at) ?? "", subDeadline: str(x.sub_deadline), partnerDeadline: str(x.partner_deadline),
        hasDefense: isObj(x.defense),
      };
    }),
    total: num(o.total),
    summary: { abertas: num(s.abertas), defesa: num(s.defesa), vencendo24h: num(s.vencendo24h), bloqueado: cents(s.bloqueado_cents), decididas30d: num(s.decididas30d) },
  };
}
export const MED_STATUS: Record<AdminMed["status"], { label: string; tone: OpTone }> = {
  aberta: { label: "Aberta", tone: "bad" }, defesa: { label: "Defesa enviada", tone: "run" }, aceita: { label: "Devolvida", tone: "neutral" },
  rejeitada: { label: "Ganha", tone: "ok" }, cancelada: { label: "Cancelada", tone: "neutral" },
};

/* ── agenda de liquidação ──────────────────────────────────────────── */

export interface AdminSettlement {
  id: string; company: { id: string; name: string; ownerId: string | null }; subconta: { id: string; name: string } | null;
  bucket: "a_liberar" | "reserva"; reason: string; amount: number; releaseAt: string | null; status: "prevista" | "liberada" | "retida" | "usada_med" | "cancelada";
  holdReason: string | null; releasedAt: string | null; e2e: string | null;
}
export interface SettlementSummary { prevista: number; previstaCount: number; retida: number; retidaCount: number; liberada30d: number; proximaAt: string | null }
export type Balances = CompanyDetail["balances"];
export function parseSettlementsPage(raw: unknown): Page<AdminSettlement, SettlementSummary> & { balances: Balances } {
  const o = isObj(raw) ? raw : {};
  const s = isObj(o.summary) ? o.summary : {};
  const b = isObj(o.balances) ? o.balances : {};
  return {
    items: arr(o.items).map((x) => {
      const sc = isObj(x.subconta) ? x.subconta : null;
      return {
        id: String(x.id ?? ""), company: company(x.company), subconta: sc ? { id: str(sc.id) ?? "", name: str(sc.name) ?? "" } : null,
        bucket: x.bucket === "reserva" ? "reserva" : "a_liberar", reason: str(x.reason) ?? "prazo_cliente", amount: cents(x.amount_cents), releaseAt: str(x.release_at),
        status: (str(x.status) ?? "prevista") as AdminSettlement["status"], holdReason: str(x.hold_reason), releasedAt: str(x.released_at), e2e: str(x.e2e),
      };
    }),
    total: num(o.total),
    summary: { prevista: cents(s.prevista_cents), previstaCount: num(s.prevista), retida: cents(s.retida_cents), retidaCount: num(s.retida), liberada30d: cents(s.liberada30d_cents), proximaAt: str(s.proxima_at) },
    balances: {
      disponivel: cents(b.disponivel), a_liberar: cents(b.a_liberar), reserva: cents(b.reserva), bloqueado_med: cents(b.bloqueado_med),
      bloqueado_judicial: cents(b.bloqueado_judicial), reservado_envio: cents(b.reservado_envio),
    },
  };
}
export const SETTLEMENT_STATUS: Record<AdminSettlement["status"], { label: string; tone: OpTone }> = {
  prevista: { label: "Prevista", tone: "warn" }, liberada: { label: "Liberada", tone: "ok" }, retida: { label: "Retida pela CoinPag", tone: "bad" },
  usada_med: { label: "Usada no MED", tone: "neutral" }, cancelada: { label: "Cancelada", tone: "neutral" },
};

/* ── envios Pix e lotes ────────────────────────────────────────────── */

export interface AdminTransfer {
  id: string; ref: string | null; company: { id: string; name: string; ownerId: string | null }; subconta: { id: string; name: string } | null;
  amount: number; fee: number; keyType: string | null; key: string | null; recipient: string | null; status: string; failure: string | null; e2e: string | null;
  origin: string | null; batch: string | null; approvals: { required: number; done: number }; createdAt: string; completedAt: string | null;
}
export interface TransferSummary { aprovacao: number; andamento: number; concluidosHoje: number; concluidosHojeValor: number; falhasHoje: number }
export interface AdminBatch { id: string; ref: string | null; company: string; fileName: string | null; items: number; valid: number; invalid: number; total: number; status: string; createdAt: string }
export function parseTransfersPage(raw: unknown): Page<AdminTransfer, TransferSummary> & { batches: AdminBatch[] } {
  const o = isObj(raw) ? raw : {};
  const s = isObj(o.summary) ? o.summary : {};
  return {
    items: arr(o.items).map((x) => {
      const sc = isObj(x.subconta) ? x.subconta : null;
      return {
        id: String(x.id ?? ""), ref: str(x.public_id), company: company(x.company), subconta: sc ? { id: str(sc.id) ?? "", name: str(sc.name) ?? "" } : null,
        amount: cents(x.amount_cents), fee: cents(x.fee_cents), keyType: str(x.dest_key_type), key: str(x.dest_key_masked), recipient: str(x.recipient_name), status: str(x.status) ?? "pronto",
        failure: str(x.failure_reason), e2e: str(x.e2e), origin: str(x.origin), batch: str(x.batch),
        approvals: { required: num(x.required_approvals), done: num(x.approvals_count) }, createdAt: str(x.created_at) ?? "", completedAt: str(x.completed_at),
      };
    }),
    total: num(o.total),
    summary: { aprovacao: num(s.aprovacao), andamento: num(s.andamento), concluidosHoje: num(s.concluidos_hoje), concluidosHojeValor: cents(s.concluidos_hoje_cents), falhasHoje: num(s.falhas_hoje) },
    batches: arr(o.batches).map((b) => ({
      id: String(b.id ?? ""), ref: str(b.public_id), company: str(b.company) ?? "Gateway", fileName: str(b.file_name), items: num(b.total_items), valid: num(b.valid_count),
      invalid: num(b.invalid_count), total: cents(b.total_cents), status: str(b.status) ?? "validado", createdAt: str(b.created_at) ?? "",
    })),
  };
}
export const TRANSFER_STATUS: Record<string, { label: string; tone: OpTone }> = {
  aguardando_aprovacao: { label: "Em aprovação", tone: "warn" }, pronto: { label: "Na fila", tone: "run" }, enviando: { label: "Enviando", tone: "run" },
  em_processamento: { label: "Processando", tone: "run" }, concluido: { label: "Concluído", tone: "ok" }, falhou: { label: "Falhou", tone: "bad" },
  cancelado: { label: "Cancelado", tone: "neutral" }, recusado: { label: "Recusado", tone: "bad" }, expirado: { label: "Expirado", tone: "neutral" },
};
export const BATCH_STATUS: Record<string, { label: string; tone: OpTone }> = {
  validado: { label: "Conferido", tone: "neutral" }, aguardando_aprovacao: { label: "Em aprovação", tone: "warn" }, processando: { label: "Enviando", tone: "run" },
  concluido: { label: "Concluído", tone: "ok" }, concluido_falhas: { label: "Concluído com falhas", tone: "warn" }, cancelado: { label: "Cancelado", tone: "neutral" },
  recusado: { label: "Recusado", tone: "bad" }, expirado: { label: "Expirado", tone: "neutral" },
};

/* ── consultas ─────────────────────────────────────────────────────── */

async function rpc(name: string, args: Obj): Promise<unknown> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data;
}
export const SUB_ADMIN_KEY = ["sub-admin"] as const;

export function useSubAdminQuery<T>(name: string, args: Obj, parse: (raw: unknown) => T, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...SUB_ADMIN_KEY, name, user?.id, args], enabled: enabled && Boolean(user), staleTime: 20_000, retry: 1,
    queryFn: async () => parse(await rpc(name, args)),
  });
}

/** Ações da equipe da Sub. Quem chama já pediu motivo e senha (`useSensitiveConfirm`); aqui só vai ao servidor e recarrega. */
export function useSubAdminActions() {
  const qc = useQueryClient();
  const done = async () => { await qc.invalidateQueries({ queryKey: SUB_ADMIN_KEY }); await qc.invalidateQueries({ queryKey: ["admin-gateway-ficha"] }); };
  return {
    decideCompany: async (company: string, decision: "aprovar" | "pendencia" | "reprovar" | "bloquear" | "desbloquear", reason: string) => {
      await rpc("sub_admin_decide_company", { _company: company, _decision: decision, _reason: reason }); await done();
    },
    setRules: async (company: string, rules: Obj, reason: string) => { await rpc("sub_admin_set_company_rules", { _company: company, _rules: rules, _reason: reason }); await done(); },
    reviewSubaccount: async (id: string, kyc: string, pending: string[], activate: boolean, reason: string) => {
      await rpc("sub_admin_review_subaccount", { _id: id, _kyc_status: kyc, _pending: pending, _activate: activate, _reason: reason }); await done();
    },
    blockSubaccount: async (id: string, block: boolean, scope: "envios" | "tudo" | null, reason: string) => {
      await rpc("sub_admin_block_subaccount", { _id: id, _block: block, _scope: scope, _reason: reason }); await done();
    },
    holdSettlement: async (id: string, hold: boolean, reason: string) => { await rpc("sub_admin_hold_settlement", { _id: id, _hold: hold, _reason: reason }); await done(); },
  };
}

/** Reais → centavos para as regras (null tira o limite). */
export const toCents = (v: number | null) => (v === null ? null : Math.round(v * 100));

/* ── conciliação com a instituição parceira (`sub_admin_reconciliations`, banco 2) ── */

export type ReconStatus = "ok" | "divergente" | "com_pendencias" | "sem_parceira" | "erro";
export interface ReconDay {
  id: string; day: string; status: ReconStatus; partnerTotal: number | null; partnerAvailable: number | null; partnerBlocked: number | null;
  clients: number; subFees: number; unidentified: number; transfersInFlight: number; refundsInFlight: number; expected: number; diff: number | null;
  ledgerMismatches: number; pendingEvents: number; note: string | null; checks: number; checkedAt: string;
}
export interface ReconData {
  days: ReconDay[];
  account: null | { status: string; pixKey: string | null; webhookAt: string | null; webhookError: string | null; tokenOkAt: string | null; lastError: string | null };
  now: { clients: number; subFees: number; unidentified: number; transfersInFlight: number; transfersInFlightCount: number; refundsInFlight: number; partnerFeesKnown: number; pendingEvents: number; ledgerMismatches: number; buckets: Record<string, number> };
}
export function parseRecon(raw: unknown): ReconData {
  const o = isObj(raw) ? raw : {};
  const a = isObj(o.conta) ? o.conta : null;
  const n = isObj(o.agora) ? o.agora : {};
  const pc = isObj(n.por_caixinha) ? n.por_caixinha : {};
  return {
    days: arr(o.dias).map((d) => ({
      id: String(d.id ?? d.day ?? ""), day: str(d.day) ?? "", status: (str(d.status) ?? "sem_parceira") as ReconStatus,
      partnerTotal: centsOrNull(d.efi_total_cents), partnerAvailable: centsOrNull(d.efi_available_cents), partnerBlocked: centsOrNull(d.efi_blocked_cents),
      clients: cents(d.clients_cents), subFees: cents(d.sub_fees_cents), unidentified: cents(d.unidentified_cents), transfersInFlight: cents(d.transfers_in_flight_cents),
      refundsInFlight: cents(d.refunds_in_flight_cents), expected: cents(d.expected_cents), diff: centsOrNull(d.diff_cents), ledgerMismatches: num(d.ledger_mismatches),
      pendingEvents: num(d.pending_events), note: str(d.note), checks: num(d.checks), checkedAt: str(d.checked_at) ?? "",
    })),
    account: a ? { status: str(a.status) ?? "ativa", pixKey: str(a.pix_key_masked), webhookAt: str(a.webhook_registered_at), webhookError: str(a.webhook_last_error), tokenOkAt: str(a.last_token_ok_at), lastError: str(a.last_error) } : null,
    now: {
      clients: cents(n.clientes), subFees: cents(n.tarifas_sub), unidentified: cents(n.sem_dono), transfersInFlight: cents(n.envios_em_andamento), transfersInFlightCount: num(n.envios_em_andamento_qtd),
      refundsInFlight: cents(n.devolucoes_em_andamento), partnerFeesKnown: cents(n.tarifas_parceira_conhecidas), pendingEvents: num(n.avisos_pendentes), ledgerMismatches: num(n.razao_divergente),
      buckets: Object.fromEntries(Object.entries(pc).map(([k, v]) => [k, cents(v)])),
    },
  };
}
export const RECON_STATUS: Record<ReconStatus, { label: string; tone: OpTone }> = {
  ok: { label: "Bateu", tone: "ok" }, com_pendencias: { label: "Com pendências", tone: "warn" }, divergente: { label: "Divergente", tone: "bad" },
  sem_parceira: { label: "Sem a parceira", tone: "neutral" }, erro: { label: "Erro na leitura", tone: "bad" },
};

/* ── logs de API (`sub_admin_api_logs_page`) ── */

export interface ApiLog {
  id: string; at: string; env: string; requestId: string; method: string; route: string; path: string | null; status: number; latency: number | null; ip: string | null;
  error: string | null; idempotency: string | null; credential: { name: string | null; prefix: string | null }; company: { id: string; name: string; ownerId: string | null };
}
export interface ApiLogsPage {
  items: ApiLog[]; total: number; counts: { all: number; ok: number; c4: number; c5: number };
  summary: { last24h: number; p95: number | null; errors24h: number; c5_24h: number; companies24h: number; ipBlocked24h: number };
}
export function parseApiLogs(raw: unknown): ApiLogsPage {
  const o = isObj(raw) ? raw : {};
  const c = isObj(o.counts) ? o.counts : {};
  const s = isObj(o.summary) ? o.summary : {};
  return {
    items: arr(o.items).map((x) => {
      const cr = isObj(x.credential) ? x.credential : {};
      return {
        id: String(x.id ?? ""), at: str(x.at) ?? "", env: str(x.environment) ?? "producao", requestId: str(x.request_id) ?? "", method: str(x.method) ?? "", route: str(x.route) ?? "",
        path: str(x.path), status: num(x.status), latency: numOrNull(x.latency_ms), ip: str(x.ip), error: str(x.error_code), idempotency: str(x.idempotency_key),
        credential: { name: str(cr.name), prefix: str(cr.prefix) }, company: company(x.company),
      };
    }),
    total: num(o.total), counts: { all: num(c.all), ok: num(c.ok), c4: num(c.c4), c5: num(c.c5) },
    summary: { last24h: num(s.last24h), p95: numOrNull(s.p95_ms), errors24h: num(s.errors24h), c5_24h: num(s.c5_24h), companies24h: num(s.companies24h), ipBlocked24h: num(s.ip_blocked24h) },
  };
}

/* ── cobranças Pix (`sub_admin_pix_page`) ── */

export interface AdminCharge {
  id: string; ref: string; txid: string | null; e2e: string | null; externalId: string | null; origin: string | null; amount: number; paid: number; refunded: number; fee: number;
  status: string; payer: string | null; payerDoc: string | null; payerBank: string | null; createdAt: string; paidAt: string | null; expiresAt: string | null; split: boolean;
  company: { id: string; name: string; ownerId: string | null }; subconta: { id: string; name: string } | null;
}
export interface ChargeSummary {
  total: number; pagas: number; pagasValor: number; tarifas: number; abertas: number; devolvidas: number; devolvido: number; semPagamento: number; gateways: number; semDono: number; semDonoValor: number;
}
export function parsePixPage(raw: unknown): Page<AdminCharge, ChargeSummary> {
  const o = isObj(raw) ? raw : {};
  const s = isObj(o.summary) ? o.summary : {};
  return {
    items: arr(o.items).map((x) => {
      const sc = isObj(x.subconta) ? x.subconta : null;
      return {
        id: String(x.id ?? ""), ref: str(x.public_id) ?? "", txid: str(x.txid), e2e: str(x.e2e), externalId: str(x.external_id), origin: str(x.origin),
        amount: cents(x.amount_cents), paid: cents(x.paid_cents), refunded: cents(x.refunded_cents), fee: cents(x.fee_cents), status: str(x.status) ?? "ativa",
        payer: str(x.payer_name), payerDoc: str(x.payer_doc_masked), payerBank: str(x.payer_bank), createdAt: str(x.created_at) ?? "", paidAt: str(x.paid_at), expiresAt: str(x.expires_at),
        split: x.split === true, company: company(x.company), subconta: sc ? { id: str(sc.id) ?? "", name: str(sc.name) ?? "" } : null,
      };
    }),
    total: num(o.total),
    summary: {
      total: num(s.total), pagas: num(s.pagas), pagasValor: cents(s.pagas_cents), tarifas: cents(s.tarifas_cents), abertas: num(s.abertas), devolvidas: num(s.devolvidas),
      devolvido: cents(s.devolvido_cents), semPagamento: num(s.sem_pagamento), gateways: num(s.gateways), semDono: num(s.sem_dono), semDonoValor: cents(s.sem_dono_cents),
    },
  };
}
export const CHARGE_STATUS: Record<string, { label: string; tone: OpTone }> = {
  criando: { label: "Gerando", tone: "run" }, ativa: { label: "Aguardando pagamento", tone: "warn" }, paga: { label: "Paga", tone: "ok" },
  devolvida_parcial: { label: "Devolvida em parte", tone: "warn" }, devolvida: { label: "Devolvida", tone: "neutral" }, expirada: { label: "Expirou", tone: "neutral" },
  cancelada: { label: "Cancelada", tone: "neutral" }, falhou: { label: "Falhou", tone: "bad" },
};
