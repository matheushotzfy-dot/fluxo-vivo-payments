import { useState, type ReactNode } from "react";
import { CheckCircle2, Copy, History, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHead, Checkbox, CnRoot, ErrorState, Field, IconButton, Notice, Skeleton, StatusTag, Textarea, type Tone } from "@/components/kit";
import { KycDocViewer } from "./KycDocViewer";
import {
  ACCOUNT_STATUS_LABEL, KYC_DOC_LABEL, MAX_REASON, REJECT_PRESETS, SUBMISSION_STATUS_LABEL,
  formatDocNumber, formatPhone, missingTypes, reasonProblem, waitingLabel,
} from "./kycReviewModel";
import { useKycReview } from "./useKycReview";
import "./kyc.css";

export type Decision = "approve" | "reject";

/** O que conferir, na ordem em que quem analisa costuma olhar. */
const CHECKLIST = [
  "Nome e número na foto batem com o cadastro.",
  "Frente e verso são do mesmo documento e estão legíveis, sem cortes nem reflexo.",
  "Na selfie aparecem o rosto e o documento, e o rosto é o da foto do documento.",
  "Documento dentro da validade.",
];

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

const statusTone = (s: string): Tone => (s === "approved" ? "ok" : s === "rejected" || s === "blocked" ? "bad" : s === "pending_review" ? "warn" : "neutral");
const submissionTone = (s: string): Tone => (s === "approved" ? "ok" : s === "rejected" ? "bad" : s === "pending" ? "warn" : "neutral");

/**
 * Ficha de análise da verificação: o cadastro ao lado dos documentos, o que conferir, o histórico de envios e a
 * decisão. Quem decide (admin ou equipe) chega por `onDecide`, que devolve a mensagem de erro ou `null` quando deu
 * certo. Em largura de popup grande, cadastro e documentos ficam lado a lado; estreito, um embaixo do outro.
 */
export function KycReviewPanel({ sellerId, onDecide, decideLabel, approveSlot, stickyDecision = false }: {
  sellerId: string;
  onDecide: (kind: Decision, reason: string) => Promise<string | null>;
  /** Texto curto ao lado dos botões (ex.: "A aprovação pode pedir sua senha"). */
  decideLabel?: ReactNode;
  /** Escolha extra antes de aprovar (ex.: gerente da carteira, no admin). */
  approveSlot?: ReactNode;
  /** Dentro de um popup que rola: a decisão fica presa embaixo enquanto se rola a ficha. */
  stickyDecision?: boolean;
}) {
  const q = useKycReview(sellerId);
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<boolean[]>(() => CHECKLIST.map(() => false));

  if (q.isPending) {
    return (
      <CnRoot area="admin" className="kv-review" aria-busy>
        <p className="cn-sr">Abrindo a verificação…</p>
        <div className="kv-grid">
          <div className="kv-col"><Skeleton height={300} /><Skeleton height={170} /></div>
          <div className="kv-col"><Skeleton height={480} /></div>
        </div>
      </CnRoot>
    );
  }
  if (q.isError || !q.data) {
    return <CnRoot area="admin" className="kv-review"><ErrorState title="Não foi possível abrir esta verificação." onRetry={() => void q.refetch()} retrying={q.isFetching} /></CnRoot>;
  }

  const r = q.data;
  const s = r.seller;
  const missing = missingTypes(r);
  const decidable = s.status === "pending_review";
  const latest = r.submissions[0] ?? null;
  const attempts = r.submissions.filter((x) => x.status !== "superseded").length;
  const problem = mode === "reject" ? reasonProblem(reason) : null;
  const sent = r.documents.filter((d) => r.required.includes(d.type)).length;
  const done = checked.filter(Boolean).length;

  const run = async (kind: Decision) => {
    if (busy) return;
    if (kind === "reject" && reasonProblem(reason)) { setError(reasonProblem(reason)); return; }
    setBusy(kind); setError(null);
    try {
      const err = await onDecide(kind, reason.trim());
      if (err) { setError(err); return; }
      setMode("idle"); setReason("");
    } finally {
      setBusy(null);
    }
  };

  const copy = (v: string | null) => {
    if (!v) return;
    void navigator.clipboard?.writeText(v).then(() => toast.success("Copiado"), () => toast.error("Não foi possível copiar"));
  };

  const address = [
    [s.address.street, s.address.number].filter(Boolean).join(", "),
    s.address.complement, s.address.neighborhood,
    [s.address.city, s.address.state].filter(Boolean).join("/"), s.address.zip,
  ].filter(Boolean).join(", ");

  return (
    <CnRoot area="admin" className="kv-review" data-sticky={stickyDecision || undefined}>
      <div className="kv-summary">
        <StatusTag tone={statusTone(s.status)} live={s.status === "pending_review"}>{ACCOUNT_STATUS_LABEL[s.status] ?? s.status}</StatusTag>
        {latest?.status === "pending" && <span>Enviado {waitingLabel(latest.submittedAt)} ({when(latest.submittedAt)})</span>}
        {attempts > 1 && <span className="kv-attempt">{attempts}ª tentativa</span>}
      </div>

      <div className="kv-grid">
        <div className="kv-col kv-col--data">
          <Card pad className="kv-card">
            <CardHead title="Cadastro para comparar" description="O que a gateway declarou. Confira contra a foto do documento ao lado." />
            <dl className="kv-facts">
              <Fact label="Nome completo" value={s.fullName} onCopy={() => copy(s.fullName)} strong />
              <Fact label={s.documentType === "cnpj" ? "CNPJ" : "CPF"} value={formatDocNumber(s.documentType, s.documentNumber)} mono onCopy={() => copy(s.documentNumber)} strong />
              {s.documentType === "cnpj" && <Fact label="Razão social" value={s.companyName} />}
              <Fact label="E-mail" value={s.email} onCopy={() => copy(s.email)} />
              <Fact label="Telefone" value={formatPhone(s.phone)} />
              <Fact label="Endereço" value={address || null} wide />
              <Fact label="Conta criada" value={when(s.createdAt)} />
              <Fact label="Último acesso" value={when(s.lastLoginAt)} />
            </dl>
          </Card>

          <Card pad className="kv-card">
            <CardHead title="O que conferir" description="Só para guiar quem analisa: não fica salvo." action={<span className="kv-check-count" data-done={done === CHECKLIST.length || undefined}>{done} de {CHECKLIST.length}</span>} />
            <ul className="kv-checklist">
              {CHECKLIST.map((c, i) => (
                <li key={c} data-on={checked[i] || undefined}>
                  <Checkbox label={c} checked={checked[i]} onCheckedChange={(v) => setChecked((p) => p.map((x, k) => (k === i ? v === true : x)))} />
                </li>
              ))}
            </ul>
          </Card>

          {r.submissions.length > 0 && (
            <Card pad className="kv-card">
              <CardHead title="Envios" description={r.submissions.length === 1 ? "O envio desta conta." : `Os ${r.submissions.length} envios mais recentes, do mais novo ao mais antigo.`} />
              <ol className="kv-history" aria-label="Histórico de envios">
                {r.submissions.map((k) => (
                  <li key={k.id} data-tone={submissionTone(k.status)}>
                    <span className="kv-history-dot" aria-hidden><History /></span>
                    <div className="kv-history-body">
                      <p className="kv-history-head"><b>{when(k.submittedAt)}</b><StatusTag tone={submissionTone(k.status)} size="sm">{SUBMISSION_STATUS_LABEL[k.status] ?? k.status}</StatusTag></p>
                      {k.reviewedAt && <p className="kv-history-sub">{k.status === "approved" ? "Aprovado" : "Reprovado"} em {when(k.reviewedAt)}{k.reviewer ? ` por ${k.reviewer}` : ""}.</p>}
                      {k.reason && <p className="kv-history-reason">Motivo: {k.reason}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          {s.status === "rejected" && s.rejectionReason && r.submissions.every((k) => !k.reason) && (
            <Notice tone="bad" title="Última reprovação">{s.rejectionReason}</Notice>
          )}
        </div>

        <div className="kv-col kv-col--docs">
          <Card pad className="kv-card kv-docs">
            <CardHead title="Documentos" action={<StatusTag tone={missing.length ? "bad" : "ok"} size="sm">{sent} de {r.required.length}</StatusTag>} />
            {missing.length > 0 && <Notice tone="bad">Falta: {missing.map((t) => KYC_DOC_LABEL[t].toLowerCase()).join(", ")}.</Notice>}
            <KycDocViewer documents={r.documents} required={r.required} urls={r.urls} layout="stage" />
          </Card>
        </div>
      </div>

      <section aria-labelledby={`kv-decide-${sellerId}`} className="kv-decide" data-mode={mode}>
        <h3 id={`kv-decide-${sellerId}`} className="cn-sr">Decisão</h3>
        {!decidable ? (
          <p className="kv-decide-note">
            {s.status === "pending" ? "A gateway ainda não enviou os documentos para análise. A decisão fica liberada quando ele enviar."
              : s.status === "approved" ? "Conta já aprovada."
                : s.status === "rejected" ? "Reprovada. Espera a gateway trocar os documentos e enviar de novo."
                  : "Conta bloqueada. A verificação não está em análise."}
          </p>
        ) : mode === "reject" ? (
          <div className="kv-reject">
            <p className="kv-decide-note">A gateway lê exatamente este texto. Diga o que está errado e o que enviar.</p>
            <div className="kv-presets" role="group" aria-label="Motivos prontos">
              {REJECT_PRESETS.map((p) => (
                <button key={p} type="button" className="cn-chip" aria-pressed={reason === p} title={p} onClick={() => { setReason(p); setError(null); }}>
                  {p.split(".")[0]}
                </button>
              ))}
            </div>
            <Field label="Motivo da reprovação" hint={`${reason.trim().length} de ${MAX_REASON} caracteres`}>
              {(c) => (
                <Textarea {...c} value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }} maxLength={MAX_REASON} rows={3}
                  placeholder="Escreva o motivo ou escolha um acima" aria-invalid={!!(error && problem) || undefined} autoFocus />
              )}
            </Field>
            <div className="kv-decide-row">
              <span className="kv-decide-lead" />
              <Button variant="ghost" onClick={() => { setMode("idle"); setError(null); }} disabled={!!busy}>Voltar</Button>
              <Button variant="danger" icon={<XCircle />} busy={busy === "reject"} onClick={() => void run("reject")} disabled={!!busy || !r.canReject}>Reprovar e avisar a gateway</Button>
            </div>
          </div>
        ) : (
          <div className="kv-decide-row">
            <p className="kv-decide-lead">
              {missing.length > 0 ? "Aprovar fica liberado com todos os documentos."
                : !r.canApprove || !r.canReject ? `Sua conta não tem permissão para ${!r.canApprove && !r.canReject ? "decidir" : !r.canApprove ? "aprovar" : "reprovar"}.`
                  : decideLabel ?? (done === CHECKLIST.length ? "Tudo conferido." : `${done} de ${CHECKLIST.length} itens conferidos.`)}
            </p>
            {approveSlot}
            <Button variant="danger-quiet" icon={<XCircle />} onClick={() => { setMode("reject"); setError(null); }} disabled={!!busy || !r.canReject}>Reprovar</Button>
            <Button variant="primary" icon={<CheckCircle2 />} busy={busy === "approve"} onClick={() => void run("approve")} disabled={!!busy || !r.canApprove || missing.length > 0}>Aprovar verificação</Button>
          </div>
        )}
        {error && <p role="alert" className="kv-error">{error}</p>}
      </section>
    </CnRoot>
  );
}

function Fact({ label, value, mono, wide, strong, onCopy }: { label: string; value: string | null; mono?: boolean; wide?: boolean; strong?: boolean; onCopy?: () => void }) {
  return (
    <div className="kv-fact" data-wide={wide || undefined} data-strong={strong || undefined}>
      <dt>{label}</dt>
      <dd>
        <span className={mono ? "kv-mono" : undefined} data-empty={!value || undefined}>{value || "Não informado"}</span>
        {onCopy && value && <IconButton label={`Copiar ${label}`} size="sm" variant="ghost" className="kv-copy" onClick={onCopy}><Copy aria-hidden /></IconButton>}
      </dd>
    </div>
  );
}
