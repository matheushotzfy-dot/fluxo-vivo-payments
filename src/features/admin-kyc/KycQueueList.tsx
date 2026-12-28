import { Avatar, Button, Cell, DataTable, StatusTag, type Column, type Tone } from "@/components/kit";
import type { ErrorStateProps, EmptyStateProps } from "@/components/kit";
import { ACCOUNT_STATUS_LABEL, waitingLabel, type QueueItem } from "@/features/kyc/kycReviewModel";

const toneOf = (status: string): Tone =>
  status === "approved" ? "ok" : status === "rejected" || status === "blocked" ? "bad" : status === "pending_review" ? "warn" : "neutral";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const LATE_MS = 48 * 36e5;

function when(r: QueueItem): { main: string; sub: string; late?: boolean } {
  if (r.status === "pending_review") {
    const at = r.submittedAt ?? r.createdAt;
    return { main: `Enviado ${waitingLabel(at)}`, sub: day(r.submittedAt), late: !!at && Date.now() - new Date(at).getTime() > LATE_MS };
  }
  if (r.status === "pending") return { main: "Ainda não enviou", sub: `Conta de ${day(r.createdAt)}` };
  if (r.status === "rejected") return { main: "Esperando novo envio", sub: r.submittedAt ? `Último envio em ${day(r.submittedAt)}` : "Sem envio registrado" };
  return { main: ACCOUNT_STATUS_LABEL[r.status] ?? r.status, sub: r.submittedAt ? `Enviado em ${day(r.submittedAt)}` : "" };
}

/** Fila de verificação: tabela do kit que vira ficha no celular. A linha inteira abre a análise. */
export function KycQueueList({ rows, onOpen, loading, error, empty }: {
  rows: QueueItem[];
  onOpen: (r: QueueItem) => void;
  loading?: boolean;
  error?: ErrorStateProps | null;
  empty: EmptyStateProps;
}) {
  const columns: Column<QueueItem>[] = [
    {
      key: "seller", header: "Gateway", primary: true,
      cell: (r) => <Cell lead={<Avatar shape="soft" name={r.name} />} main={<span className="kq-name" title={r.name}>{r.name}</span>} sub={<span className="kq-mail" title={r.email ?? undefined}>{r.email ?? "Sem e-mail"}</span>} />,
    },
    {
      key: "doc", header: "Documento",
      cell: (r) => {
        const incomplete = r.uploaded < r.required;
        return (
          <span className="kq-doc">
            <span className="kq-doc-n">{r.documentType === "cnpj" ? "CNPJ" : "CPF"} {r.documentMasked ?? "não informado"}</span>
            <span className="kq-files" data-short={incomplete || undefined}>
              <span className="kq-dots" aria-hidden>{Array.from({ length: Math.max(r.required, 1) }, (_, i) => <i key={i} data-on={i < r.uploaded || undefined} />)}</span>
              <span>{r.uploaded} de {r.required} arquivos</span>
            </span>
          </span>
        );
      },
    },
    {
      key: "when", header: "Quando", hideOnMobile: true,
      cell: (r) => { const w = when(r); return <Cell main={<span className="kq-when" data-late={w.late || undefined}>{w.main}</span>} sub={w.sub || undefined} />; },
    },
    {
      key: "status", header: "Situação", mobileEnd: true,
      cell: (r) => (
        <span className="kq-status">
          <StatusTag tone={toneOf(r.status)} size="sm" live={r.status === "pending_review"}>{ACCOUNT_STATUS_LABEL[r.status] ?? r.status}</StatusTag>
          {r.attempts > 1 && <small>{r.attempts}ª tentativa</small>}
        </span>
      ),
    },
    {
      key: "open", header: <span className="cn-sr">Abrir</span>, label: "Abrir", align: "end", actions: true, width: "120px",
      cell: (r) => (
        <Button size="sm" variant={r.status === "pending_review" ? "soft" : "ghost"} onClick={() => onOpen(r)} aria-label={`${r.status === "pending_review" ? "Analisar" : "Abrir"} ${r.name}`}>
          {r.status === "pending_review" ? "Analisar" : "Abrir"}
        </Button>
      ),
    },
  ];
  return <DataTable caption="Contas na fila" columns={columns} rows={rows} rowKey={(r) => r.userId} onRowClick={onOpen} loading={loading} skeletonRows={6} error={error} empty={empty} />;
}
