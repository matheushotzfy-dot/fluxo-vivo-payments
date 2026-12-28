/**
 * Empresa da conta (CoinPag Sub): dados do cadastro, sócios, documentos KYB e o papel de quem está logado.
 * Servidor: `get_my_sub_company` (deploy/banco/sub-2026-12-28-01-empresa-kyb.sql). No vitrine não lê nada (null).
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { KYB_SEGMENTS, KYB_TICKETS, KYB_VOLUMES } from "@/features/auth/kybModel";
import { SUB_REAL, subRpc } from "./subRpc";

export type SubCompanyStatus = "em_analise" | "pendencia" | "ativa" | "bloqueada" | "encerrada";
export type SubRole = "admin" | "financeiro" | "operador" | "dev" | "leitura";
export type KybDocType = "contrato_social" | "cartao_cnpj" | "comprovante_endereco" | "politica_pld" | "politica_kyc" | "procuracao" | "socio_documento" | "socio_selfie";

export interface SubCompany {
  company: {
    id: string; account_number: string; legal_name: string; trade_name: string | null; website: string | null;
    segment: string | null; monthly_volume_band: string | null; ticket_band: string | null; cnpj_masked: string | null;
    rep_name: string | null; rep_cpf_masked: string | null; rep_role: string | null;
    address: { cep: string | null; street: string | null; number: string | null; complement: string | null; district: string | null; city: string | null; state: string | null };
    status: SubCompanyStatus; status_reason: string | null; account_mode: "consolidada" | "individual";
    approval_one_cents: number | null; approval_two_cents: number | null; created_at: string;
  };
  partners: Array<{ id: string; name: string; cpf_masked: string; share_pct: number; is_representative: boolean }>;
  documents: Array<{ id: string; doc_type: KybDocType; partner_id: string | null; file_name: string | null; size_bytes: number | null; status: "enviado" | "aprovado" | "recusado"; review_reason: string | null; storage_path: string; created_at: string }>;
  me: { member_id: string; role: SubRole; is_owner: boolean; approval_limit_cents: number | null; permissions: string[] };
}

export const subCompanyKey = (uid: string | undefined) => ["sub-company", uid ?? "anon"] as const;

export function useSubCompany() {
  const { user } = useAuth();
  return useQuery({
    queryKey: subCompanyKey(user?.id),
    enabled: SUB_REAL && !!user?.id,
    staleTime: 60_000,
    queryFn: () => subRpc<SubCompany | null>("get_my_sub_company"),
  });
}

export function useRefreshSubCompany() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return () => qc.invalidateQueries({ queryKey: subCompanyKey(user?.id) });
}

export const can = (c: SubCompany | null | undefined, perm: string) => !!c?.me.permissions.includes(perm);
export const kybEditable = (c: SubCompany | null | undefined) => c?.company.status === "em_analise" || c?.company.status === "pendencia";

export const COMPANY_STATUS: Record<SubCompanyStatus, { label: string; tone: "ok" | "warn" | "bad" | "run" | "neutral" }> = {
  em_analise: { label: "Em análise", tone: "run" },
  pendencia: { label: "Com pendência", tone: "warn" },
  ativa: { label: "Ativa", tone: "ok" },
  bloqueada: { label: "Bloqueada", tone: "bad" },
  encerrada: { label: "Encerrada", tone: "neutral" },
};

const labelOf = (list: ReadonlyArray<{ value: string; label: string }>, v: string | null) => (v ? list.find((o) => o.value === v)?.label ?? v : null);
export const segmentLabel = (v: string | null) => labelOf(KYB_SEGMENTS, v);
export const volumeLabel = (v: string | null) => labelOf(KYB_VOLUMES, v);
export const ticketLabel = (v: string | null) => labelOf(KYB_TICKETS, v);

export function addressLine(a: SubCompany["company"]["address"]): string | null {
  if (!a.street) return null;
  const first = [a.street, a.number].filter(Boolean).join(", ") + (a.complement ? `, ${a.complement}` : "");
  const cep = a.cep ? `CEP ${a.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : "";
  return [first, a.district, [a.city, a.state].filter(Boolean).join("/"), cep].filter(Boolean).join(", ");
}

/* ───────────── documentos KYB (bucket privado kyc-documents, pasta kyb/<empresa>/) ───────────── */

/** O cartão CNPJ continua no envio de documentos do responsável (exigido por `mark_kyc_submitted`); o tipo existe no banco. */
export const KYB_DOC_ROWS: Array<{ type: KybDocType; label: string; note: string; perPartner?: boolean }> = [
  { type: "contrato_social", label: "Contrato social", note: "Ou estatuto, na última alteração consolidada." },
  { type: "comprovante_endereco", label: "Comprovante de endereço da empresa", note: "Emitido nos últimos 90 dias." },
  { type: "politica_pld", label: "Política de PLD/FT", note: "Prevenção à lavagem de dinheiro e ao financiamento do terrorismo." },
  { type: "politica_kyc", label: "Política de KYC dos sellers", note: "Como a gateway identifica e acompanha os próprios clientes." },
  { type: "socio_documento", label: "Documento com foto", note: "RG ou CNH, frente e verso no mesmo arquivo ou em PDF.", perPartner: true },
];

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export const KYB_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
export const KYB_MAX_BYTES = 10 * 1024 * 1024;

export function kybFileProblem(file: File): string | null {
  if (!EXT[file.type]) return "Formato não aceito. Envie PDF, JPG, PNG ou WebP.";
  if (file.size > KYB_MAX_BYTES) return "O arquivo passa de 10 MB.";
  if (file.size < 1) return "O arquivo está vazio.";
  return null;
}

export function kybObjectPath(companyId: string, type: KybDocType, mime: string, token?: string): string {
  const t = (token ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}${Math.random()}`)).replace(/[^a-z0-9]/gi, "").slice(0, 16);
  return `kyb/${companyId}/${type}_${t}.${EXT[mime] ?? "pdf"}`;
}

/** Sobe o arquivo e registra no banco (que confere dono, tipo e que o arquivo existe). */
export async function uploadKybDocument(companyId: string, type: KybDocType, file: File, partnerId: string | null): Promise<void> {
  const problem = kybFileProblem(file);
  if (problem) throw new Error(problem);
  const path = kybObjectPath(companyId, type, file.type);
  const up = await supabase.storage.from("kyc-documents").upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) {
    const raw = up.error.message ?? "";
    if (/row-level security|policy|unauthorized|403/i.test(raw)) throw new Error("Os documentos não podem ser enviados agora (a análise terminou ou seu papel não permite).");
    throw new Error("Não foi possível enviar o arquivo. Confira a conexão e tente de novo.");
  }
  await subRpc("sub_register_kyb_document", { _doc_type: type, _storage_path: path, _partner: partnerId, _file_name: file.name.slice(0, 200) });
}

export async function openKybDocument(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from("kyc-documents").createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

/* ───────────── convite para a equipe ───────────── */

const acceptedFor = new Set<string>();
/**
 * Quem já tinha conta e foi convidado para a equipe de uma empresa entra nela ao abrir o painel
 * (`sub_accept_my_invites`: só com o e-mail confirmado e convite pendente para ele). Conta nova entra sozinha, pelo
 * gatilho do banco, quando confirma o e-mail. Roda uma vez por conta e por carga da página.
 */
export function useSubAcceptInvites() {
  const { user } = useAuth();
  const qc = useQueryClient();
  useEffect(() => {
    const uid = user?.id;
    if (!SUB_REAL || !uid || acceptedFor.has(uid)) return;
    acceptedFor.add(uid);
    void subRpc<string | null>("sub_accept_my_invites").then((company) => {
      if (company) { void qc.invalidateQueries({ queryKey: ["sub"] }); void qc.invalidateQueries({ queryKey: ["sub-company"] }); }
    }, () => { /* sem convite ou servidor fora: nada muda na tela */ });
  }, [user?.id, qc]);
}
