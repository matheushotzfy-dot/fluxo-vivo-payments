/**
 * Subcontas no site real (`deploy/banco/sub-2026-12-28-02-subcontas.sql`): lista paginada no servidor
 * (`sub_list_subaccounts`), detalhe (`sub_get_subaccount`), criar, bloquear, desbloquear e limites.
 * Converte o formato do banco (centavos) para o formato das telas (`Subconta`, em reais).
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { KycState, Subconta, SubcontaLimits, SubcontaStatus } from "@/features/sub/ops/opsTypes";
import type { SubcontaDraft } from "@/features/sub/ops/subcontaModel";
import { SUB_REAL, brlToCents, centsToBrl, subRpc } from "./subRpc";

interface ServerLimits { per_tx_cents: number | null; daily_cents: number | null; nightly_cents: number | null }
export interface ServerSubaccount {
  id: string; public_id: string; environment: string; external_id: string | null; person_type: "pf" | "pj"; name: string;
  responsible_name: string | null; doc_masked: string; email: string; phone: string | null; pix_key_type: string | null; pix_key_masked: string | null;
  status: SubcontaStatus; kyc_status: KycState; kyc_pending: string[];
  block: { scope: "envios" | "tudo"; origin: "cliente" | "coinpag"; reason: string | null; at: string } | null;
  limits: ServerLimits; split_rule_id: string | null; created_at: string;
  balance_cents: number; to_settle_cents: number; blocked_cents: number; volume30_cents: number; count30: number; med_open: number;
  moves?: Array<{ id: string; at: string; amount_cents: number; kind: string; bucket: string; description: string | null }>;
  history?: Array<{ at: string; label: string; tone: "ok" | "warn" | "bad" | "run" | "neutral" }>;
  company_limits?: ServerLimits;
}
export interface SubcontasSummary { total: number; ativa: number; analise: number; bloqueada: number; encerrada: number; kycPending: number; docWait: number; balance: number; volume: number; count30: number }

/** Limite nulo = ainda não definido: vira "sem teto" (Infinity) para as regras da tela. */
const lim = (c: number | null | undefined) => (c == null ? Number.POSITIVE_INFINITY : centsToBrl(c));
export const toLimits = (l: ServerLimits | undefined | null): SubcontaLimits => ({ perTx: lim(l?.per_tx_cents), daily: lim(l?.daily_cents), nightly: lim(l?.nightly_cents) });

const KIND_LABEL: Record<string, string> = {
  pix_recebido: "Pix recebido", pix_enviado: "Pix enviado", devolucao_enviada: "Devolução enviada", devolucao_recebida: "Devolução recebida",
  tarifa: "Tarifa", tarifa_estorno: "Estorno de tarifa", split_credito: "Split recebido", split_debito: "Split enviado",
  transferencia_interna: "Transferência entre subcontas", bloqueio_med: "Bloqueio MED", desbloqueio_med: "Desbloqueio MED", devolucao_med: "Devolução MED",
  reserva_retida: "Reserva retida", reserva_liberada: "Reserva liberada", liquidacao: "Liberação", envio_reservado: "Envio reservado", envio_estornado: "Envio estornado", ajuste: "Ajuste",
};
export const ledgerKindLabel = (k: string) => KIND_LABEL[k] ?? k;

export function toSubconta(s: ServerSubaccount, company?: SubcontaLimits): Subconta {
  const own = toLimits(s.limits);
  const c = company ?? toLimits(s.company_limits);
  return {
    id: s.id, name: s.name, kind: s.person_type, doc: s.doc_masked, externalId: s.external_id ?? s.public_id, email: s.email,
    status: s.status, kyc: s.kyc_status, kycPending: s.kyc_pending ?? [],
    block: s.block ? { scope: s.block.scope, reason: s.block.reason ?? "", by: s.block.origin === "coinpag" ? "coinpag" : "voce", at: s.block.at } : undefined,
    balance: centsToBrl(s.balance_cents), toSettle: centsToBrl(s.to_settle_cents), blocked: centsToBrl(s.blocked_cents),
    volume30d: centsToBrl(s.volume30_cents), count30d: Number(s.count30 ?? 0), createdAt: s.created_at, pixKey: s.pix_key_masked ?? "Não cadastrada",
    // Sem limite próprio, vale o da empresa.
    limits: { perTx: Number.isFinite(own.perTx) ? own.perTx : c.perTx, daily: Number.isFinite(own.daily) ? own.daily : c.daily, nightly: Number.isFinite(own.nightly) ? own.nightly : c.nightly },
    splitRule: s.split_rule_id, medOpen: Number(s.med_open ?? 0),
    moves: (s.moves ?? []).filter((m) => m.bucket === "disponivel").map((m) => ({ id: m.id, at: m.at, dir: m.amount_cents >= 0 ? "in" : "out", desc: m.description || ledgerKindLabel(m.kind), amount: centsToBrl(m.amount_cents), status: "ok" })),
    history: s.history ?? [],
    ref: s.public_id,
  };
}

export const subcontasKey = ["sub", "subaccounts"] as const;

export function useSubcontasPage(args: { status: string; q: string; page: number; pageSize: number }) {
  return useQuery({
    queryKey: [...subcontasKey, "page", args],
    enabled: SUB_REAL,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const r = await subRpc<{ items: ServerSubaccount[]; total: number; summary: Record<string, number>; company_limits: ServerLimits }>("sub_list_subaccounts", {
        _status: args.status === "todas" ? null : args.status, _search: args.q.trim() || null, _page: args.page, _page_size: args.pageSize, _env: "producao",
      });
      const company = toLimits(r.company_limits);
      const s = r.summary ?? {};
      const summary: SubcontasSummary = {
        total: s.total ?? 0, ativa: s.ativa ?? 0, analise: s.analise ?? 0, bloqueada: s.bloqueada ?? 0, encerrada: s.encerrada ?? 0,
        kycPending: s.kyc_pending ?? 0, docWait: s.doc_wait ?? 0, balance: centsToBrl(s.balance_cents), volume: centsToBrl(s.volume30_cents), count30: s.count30 ?? 0,
      };
      return { rows: r.items.map((i) => toSubconta(i, company)), total: r.total, summary, company };
    },
  });
}

export function useSubcontaDetail(id: string | null) {
  return useQuery({
    queryKey: [...subcontasKey, "detail", id],
    enabled: SUB_REAL && !!id,
    queryFn: async () => toSubconta(await subRpc<ServerSubaccount>("sub_get_subaccount", { _id: id })),
  });
}

export function useInvalidateSubcontas() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: subcontasKey });
}

export async function createSubconta(d: SubcontaDraft): Promise<Subconta> {
  const digits = (v: string) => v.replace(/\D/g, "");
  const r = await subRpc<ServerSubaccount>("sub_create_subaccount", {
    _data: {
      environment: "producao", doc: digits(d.doc), name: d.name.trim(), responsible: d.responsible.trim() || null, email: d.email.trim().toLowerCase(),
      phone: digits(d.phone) || null, external_id: d.externalId.trim() || null, pix_type: d.pixKey.trim() ? d.pixType : null, pix_key: d.pixKey.trim() || null,
      per_tx_cents: d.perTx != null ? brlToCents(d.perTx) : null, daily_cents: d.daily != null ? brlToCents(d.daily) : null, nightly_cents: d.nightly != null ? brlToCents(d.nightly) : null,
    },
  });
  return toSubconta(r);
}

export const blockSubconta = (id: string, scope: "envios" | "tudo", reason: string) => subRpc<ServerSubaccount>("sub_block_subaccount", { _id: id, _scope: scope, _reason: reason });
export const unblockSubconta = (id: string, reason: string) => subRpc<ServerSubaccount>("sub_unblock_subaccount", { _id: id, _reason: reason });
