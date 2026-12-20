import { CnRoot, ErrorState, SkeletonRows, StatusTag } from "@/components/kit";
import { KycDocViewer } from "./KycDocViewer";
import { SUBMISSION_STATUS_LABEL, missingTypes } from "./kycReviewModel";
import { useKycReview } from "./useKycReview";
import "./kyc.css";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

/**
 * Documentos atuais da verificação na ficha do seller (Sellers → Info & KYC). Só monta quando a aba abre, porque
 * abrir os documentos fica registrado na auditoria. A decisão completa (com o histórico) fica na aba Verificações.
 */
export function SellerKycDocs({ sellerId }: { sellerId: string }) {
  const q = useKycReview(sellerId);

  if (q.isPending) return <CnRoot area="admin" className="kv-sellerdocs"><p className="cn-sr">Carregando os documentos…</p><SkeletonRows rows={2} /></CnRoot>;
  if (q.isError || !q.data) {
    return <CnRoot area="admin" className="kv-sellerdocs"><ErrorState title="Não foi possível carregar os documentos." onRetry={() => void q.refetch()} retrying={q.isFetching} /></CnRoot>;
  }

  const r = q.data;
  const latest = r.submissions[0] ?? null;
  const missing = missingTypes(r);
  const tone = latest ? (latest.status === "approved" ? "ok" : latest.status === "rejected" ? "bad" : latest.status === "pending" ? "warn" : "neutral") : "neutral";

  return (
    <CnRoot area="admin" className="kv-sellerdocs" aria-label="Documentos da verificação">
      <p className="kv-sellerdocs-line">
        {latest ? <>Último envio em <b>{when(latest.submittedAt)}</b></> : "Nenhum envio para análise ainda"}
        {latest && <StatusTag tone={tone} size="sm">{SUBMISSION_STATUS_LABEL[latest.status] ?? latest.status}</StatusTag>}
      </p>
      {r.documents.length === 0 ? (
        <p className="kv-faint">Nenhum documento enviado.</p>
      ) : (
        <>
          <KycDocViewer documents={r.documents} required={r.required} urls={r.urls} layout="grid" />
          {missing.length > 0 && <p className="kv-warnline">Ainda falta {missing.length === 1 ? "1 documento" : `${missing.length} documentos`} para o seller conseguir enviar para análise.</p>}
        </>
      )}
    </CnRoot>
  );
}
