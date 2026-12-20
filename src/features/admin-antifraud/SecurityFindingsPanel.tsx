import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bot, CheckCircle2, Database, HardDrive, Library, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { Button, Dialog, Field, IconChip, Input, StatusTag, Textarea, type ChipTone, type Tone } from "@/components/kit";
import { AdminChoice } from "@/components/admin/AdminChoice";
import { useConfirm } from "@/components/seller-ui/confirm";
import { useAuth } from "@/hooks/useAuth";
import { fmtDateTime } from "@/features/admin-finance/format";
import { functionErrorMessage } from "@/lib/functionError";
import { friendlyError } from "@/lib/friendlyError";
import { ListBody, PanelCard } from "./parts";

type Finding = Tables<"security_findings">;
type Recommendation = { priority: number; title: string; action: string; rationale: string };
type Source = "database" | "catalog" | "storage";

export const SOURCE_LABEL: Record<string, string> = { database: "Banco de dados", catalog: "Catálogo", storage: "Armazenamento" };
export const RISK_LABEL: Record<string, string> = { critical: "Risco crítico", high: "Risco alto", medium: "Risco médio", low: "Risco baixo" };
export const STATUS_LABEL: Record<string, string> = { pending: "Aguardando análise", analyzing: "Analisando…", analyzed: "Analisado", failed: "A análise falhou", resolved: "Resolvido" };
const RISK_TONE: Record<string, Tone> = { critical: "bad", high: "bad", medium: "warn", low: "ok" };
const SOURCE_CHIP: Record<string, { icon: JSX.Element; tone: ChipTone }> = {
  database: { icon: <Database />, tone: "blue" }, catalog: { icon: <Library />, tone: "sky" }, storage: { icon: <HardDrive />, tone: "amber" },
};
const LIMIT = 100;

export function recommendations(value: Json): Recommendation[] {
  if (!Array.isArray(value)) return [];
  return value.filter((i): i is Recommendation => !!i && typeof i === "object" && "title" in i && "action" in i);
}

export function SecurityFindingsPanel() {
  const qc = useQueryClient();
  const { ask, dialog: confirmDialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-security-findings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("security_findings").select("*").order("created_at", { ascending: false }).limit(LIMIT);
      if (error) throw error;
      return data ?? [];
    },
  });
  const items = q.data ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-security-findings"] });

  const analyze = async (id: string) => {
    setBusyId(id);
    try {
      const { data, error } = await supabase.functions.invoke("analyze-security-finding", { body: { findingId: id } });
      if (error || !data?.success) toast.error("A análise não foi concluída.", { description: await functionErrorMessage(error, data, "Tente de novo em instantes.") });
      else toast.success("Risco classificado e recomendações priorizadas.");
    } finally { setBusyId(null); await refresh(); }
  };

  const resolve = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("security_findings").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Achado marcado como resolvido."); void refresh(); },
    onError: (e) => toast.error("Não foi possível resolver o achado.", { description: friendlyError(e, "Tente de novo em instantes.") }),
  });
  const onResolve = async (f: Finding) => {
    if (await ask({ title: "Marcar como resolvido?", description: `"${f.title}" sai da lista de pendências. Confirme só se a correção já está no ar.`, confirmLabel: "Marcar como resolvido", tone: "default" })) resolve.mutate(f.id);
  };

  return (
    <PanelCard title="Achados de segurança"
      description="Falhas que você encontrou no banco, no catálogo ou no armazenamento. A análise por IA classifica o risco e sugere o que fazer primeiro; ela orienta, não decide."
      action={<>
        <Button size="sm" icon={<RefreshCw />} busy={q.isFetching && !q.isPending} onClick={() => void q.refetch()}>Atualizar</Button>
        <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setOpen(true)}>Registrar achado</Button>
      </>}>
      <ListBody error={q.isError ? q.error : null} errorTitle="Não foi possível carregar os achados." onRetry={() => void q.refetch()} retrying={q.isFetching}
        loading={q.isPending} empty={items.length === 0}
        emptyTitle="Nenhum achado registrado" emptyText="Quando você encontrar uma falha, registre aqui para a IA classificar e priorizar.">
        {items.length >= LIMIT && <p className="afr-platform">Mostrando os {LIMIT} achados mais recentes.</p>}
        <ol className="afr-findings">
          {items.map((f) => <FindingCard key={f.id} f={f} busy={busyId === f.id} onAnalyze={() => void analyze(f.id)} onResolve={() => void onResolve(f)} resolving={resolve.isPending && resolve.variables === f.id} />)}
        </ol>
      </ListBody>
      <NewFindingDialog open={open} onClose={() => setOpen(false)} onCreated={(id) => { void refresh(); void analyze(id); }} />
      {confirmDialog}
    </PanelCard>
  );
}

function FindingCard({ f, busy, resolving, onAnalyze, onResolve }: { f: Finding; busy: boolean; resolving: boolean; onAnalyze: () => void; onResolve: () => void }) {
  const recs = recommendations(f.ai_recommendations);
  const analyzing = busy || f.status === "analyzing";
  const done = f.status === "resolved";
  const chip = SOURCE_CHIP[f.source] ?? SOURCE_CHIP.database;
  return (
    <li className="afr-finding" data-done={done || undefined}>
      <IconChip tone={done ? "slate" : chip.tone}>{chip.icon}</IconChip>
      <div className="afr-finding-main">
        <div className="afr-finding-top">
          <div className="min-w-0">
            <div className="afr-tags">
              <StatusTag plain>{SOURCE_LABEL[f.source] ?? "Outro"}</StatusTag>
              {f.risk_level && <StatusTag tone={RISK_TONE[f.risk_level] ?? "neutral"}>{RISK_LABEL[f.risk_level]}</StatusTag>}
              <span className="afr-when">{STATUS_LABEL[f.status] ?? f.status}, {fmtDateTime(f.created_at)}</span>
            </div>
            <h3 className="cn-h3 afr-finding-title">{f.title}</h3>
            <p className="afr-finding-desc">{f.description}</p>
          </div>
          {!done && (
            <div className="afr-finding-act">
              <Button size="sm" variant="soft" icon={<Bot />} busy={analyzing} onClick={onAnalyze}>{analyzing ? "Analisando…" : f.status === "failed" ? "Analisar de novo" : f.ai_summary ? "Reanalisar" : "Analisar com IA"}</Button>
              <Button size="sm" variant="ghost" icon={<CheckCircle2 />} busy={resolving} onClick={onResolve}>Resolver</Button>
            </div>
          )}
        </div>
        {f.error_message && <p role="alert" className="cn-error"><AlertTriangle aria-hidden />{f.error_message}</p>}
        {f.ai_summary && (
          <div className="afr-ai">
            <p className="afr-ai-title"><Bot aria-hidden /> O que a IA concluiu</p>
            <p>{f.ai_summary}</p>
          </div>
        )}
        {recs.length > 0 && (
          <ol className="afr-recs">
            {recs.map((r, i) => (
              <li key={`${f.id}-${i}`}>
                <span className="afr-recs-n" aria-hidden>{r.priority ?? i + 1}</span>
                <div className="min-w-0">
                  <p className="afr-recs-title">{r.title}</p>
                  <p>{r.action}</p>
                  {r.rationale && <p className="afr-recs-why">{r.rationale}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </li>
  );
}

const SOURCES: { value: Source; label: string }[] = [
  { value: "database", label: "Banco de dados" }, { value: "catalog", label: "Catálogo" }, { value: "storage", label: "Armazenamento" },
];

function NewFindingDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { user } = useAuth();
  const [source, setSource] = useState<Source>("database");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [evidence, setEvidence] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) { setSource("database"); setTitle(""); setDescription(""); setEvidence(""); setTouched(false); setServerError(null); } }, [open]);

  const titleError = title.trim().length < 3 ? "Dê um título com pelo menos 3 caracteres." : null;
  const descError = description.trim().length < 10 ? "Descreva o problema com pelo menos 10 caracteres." : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setServerError(null);
    if (titleError || descError) return;
    if (!user) { setServerError("Sua sessão expirou. Entre de novo."); return; }
    setSaving(true);
    const evidenceJson: Json = evidence.trim() ? { notes: evidence.trim().slice(0, 5000) } : {};
    const { data, error } = await supabase.from("security_findings").insert({ created_by: user.id, source, title: title.trim(), description: description.trim(), evidence: evidenceJson }).select("id").single();
    setSaving(false);
    if (error || !data) { setServerError(friendlyError(error, "Não foi possível registrar o achado.")); return; }
    toast.success("Achado registrado. Analisando…");
    onClose();
    onCreated(data.id);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }} busy={saving} size="lg"
      title="Registrar achado de segurança" description="Ao salvar, a IA classifica o risco e sugere os primeiros passos."
      onSubmit={submit} error={serverError}
      footer={<>
        <Button variant="ghost" disabled={saving} onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="primary" busy={saving}>Registrar e analisar</Button>
      </>}>
      <AdminChoice<Source> label="Onde está o problema" columns={3} value={source} onChange={setSource} options={SOURCES.map((o) => ({ ...o, icon: SOURCE_CHIP[o.value].icon }))} />
      <Field label="Título" error={touched ? titleError : null}>
        {(c) => <Input {...c} maxLength={160} value={title} placeholder="Ex.: leitura pública excessiva no catálogo" onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <Field label="O que acontece" hint="Comportamento, impacto e caminho afetado." error={touched ? descError : null}>
        {(c) => <Textarea {...c} rows={4} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />}
      </Field>
      <Field label="Evidências" optional hint="Política, tabela, bucket, consulta ou passos para reproduzir. Não cole senhas nem chaves.">
        {(c) => <Textarea {...c} rows={3} maxLength={5000} value={evidence} onChange={(e) => setEvidence(e.target.value)} />}
      </Field>
    </Dialog>
  );
}
