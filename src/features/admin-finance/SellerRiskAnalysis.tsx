import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button, Card, CardHead, Field, IconChip, Input, Notice, StatusTag, type Tone } from "@/components/kit";
import { Rise } from "./finKit";
import { SellerSelect } from "./SellerSelect";
import { brDay, resolveRange } from "./FinancialMetricsPanel";

export interface Analysis {
  risk_level: "low" | "medium" | "high" | "critical";
  summary: string;
  risks: { title: string; detail: string; severity: "low" | "medium" | "high" }[];
  next_actions: { priority: number; action: string; reason: string }[];
}
/** A função de IA recusa períodos maiores que um ano. */
export const MAX_AI_DAYS = 366;

const LEVEL: Record<Analysis["risk_level"], { label: string; tone: Tone; meter: number }> = {
  low: { label: "Risco baixo", tone: "ok", meter: 1 },
  medium: { label: "Risco médio", tone: "warn", meter: 2 },
  high: { label: "Risco alto", tone: "bad", meter: 3 },
  critical: { label: "Risco crítico", tone: "bad", meter: 4 },
};
const SEVERITY: Record<string, { label: string; tone: "coral" | "amber" | "slate" }> = { high: { label: "alto", tone: "coral" }, medium: { label: "médio", tone: "amber" }, low: { label: "baixo", tone: "slate" } };

/** Valida seller e período antes de gastar uma chamada de IA. */
export function validateAnalysis(seller: string, from: string, to: string): { error: string | null; s: string; e: string } {
  if (!seller) return { error: "Escolha uma gateway para analisar.", s: "", e: "" };
  const r = resolveRange(from, to);
  // O limite da IA (1 ano) é menor que o das métricas; vale a mensagem dele mesmo quando o período passa dos dois.
  const days = (Date.parse(`${to}T00:00:00-03:00`) - Date.parse(`${from}T00:00:00-03:00`)) / 86_400_000 + 1;
  if (days > MAX_AI_DAYS) return { error: "A análise por IA aceita no máximo 1 ano de período.", s: "", e: "" };
  return r;
}

/** Quem pede a análise escolhe seller e período; o servidor soma os fatos e a IA aponta riscos e próximas ações. */
export function SellerRiskAnalysis({ profiles }: { profiles: Tables<"profiles">[] }) {
  const today = useMemo(() => brDay(new Date()), []);
  const [seller, setSeller] = useState("");
  const [from, setFrom] = useState(() => brDay(new Date(Date.now() - 90 * 86_400_000)));
  const [to, setTo] = useState(today);
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<{ analysis: Analysis; seller: string; from: string; to: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const check = validateAnalysis(seller, from, to);
  const nameOf = (id: string) => { const p = profiles.find((x) => x.user_id === id); return p?.full_name || p?.email || "a gateway"; };

  const run = async () => {
    setTouched(true);
    if (check.error) return;
    setLoading(true); setResult(null); setFailure(null);
    const { data, error } = await supabase.functions.invoke("analyze-seller-risk", { body: { sellerId: seller, from: check.s, to: check.e } });
    setLoading(false);
    if (error || !data?.success) {
      let msg = (data as { error?: string } | null)?.error;
      if (!msg && error && "context" in error) {
        try { msg = (await (error as { context: Response }).context.json())?.error; } catch { /* sem corpo */ }
      }
      setFailure(msg || "Não foi possível concluir a análise.");
      toast.error("A análise não foi concluída.");
      return;
    }
    setResult({ analysis: data.analysis as Analysis, seller, from, to });
  };

  const a = result?.analysis;
  const lvl = a ? LEVEL[a.risk_level] ?? LEVEL.medium : null;
  return (
    <>
      <Rise d={0}>
        <Card>
          <CardHead title="Análise de risco de uma gateway"
            description="O servidor resume vendas, reembolsos, chargebacks, disputas e ajustes do período e a IA aponta riscos e próximas ações. Só números somados vão para a IA, sem dados pessoais de compradores. Cada análise fica registrada na auditoria." />
          <form className="afn-pad afn-ai-form" noValidate onSubmit={(e) => { e.preventDefault(); void run(); }}>
            <Field label="Gateway">{(c) => <SellerSelect id={c.id} profiles={profiles} value={seller} onChange={setSeller} aria-label="Gateway" />}</Field>
            <Field label="De">{(c) => <Input {...c} type="date" max={to || today} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
            <Field label="Até">{(c) => <Input {...c} type="date" min={from} max={today} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
            <Button type="submit" variant="primary" icon={<Sparkles aria-hidden />} busy={loading}>{loading ? "Analisando…" : "Analisar com IA"}</Button>
          </form>
          <div className="afn-pad cn-stack" style={{ paddingTop: 0 }}>
            {touched && check.error && <p role="alert" className="cn-error">{check.error}</p>}
            {loading && <p role="status" className="cn-small afn-muted">Isso pode levar até meio minuto. Não feche esta tela.</p>}
            {failure && <Notice tone="bad" title="Não foi possível analisar.">{failure}</Notice>}
          </div>
        </Card>
      </Rise>

      {result && a && lvl && (
        <div className="cn-grid">
          <Rise d={1} className="cn-col-5">
            <section className="cn-feature afn-hero afn-ai-hero" aria-label={`Análise de ${nameOf(result.seller)}`}>
              <div className="afn-hero-top">
                <span className="cn-glasschip"><i />{result.from.split("-").reverse().join("/")} a {result.to.split("-").reverse().join("/")}</span>
                <h2 className="afn-hero-title">Análise de {nameOf(result.seller)}</h2>
              </div>
              <div className="afn-ai-level" data-level={lvl.meter}>
                <StatusTag tone={lvl.tone}>{lvl.label}</StatusTag>
                <span className="afn-ai-meter" aria-hidden>{[1, 2, 3, 4].map((n) => <i key={n} data-on={n <= lvl.meter || undefined} />)}</span>
              </div>
              <p className="afn-ai-summary">{a.summary}</p>
              <p className="afn-hero-foot">A IA pode errar. Confira os números no histórico e nas métricas da gateway antes de agir.</p>
            </section>
          </Rise>
          <Rise d={2} className="cn-col-7 afn-stack">
            {a.risks.length > 0 && (
              <Card aria-label="Riscos identificados">
                <CardHead title="Riscos identificados" />
                <ul className="cn-list afn-pad">
                  {a.risks.map((r, i) => (
                    <li key={`${r.title}-${i}`}>
                      <IconChip tone={(SEVERITY[r.severity] ?? SEVERITY.medium).tone}><Sparkles aria-hidden /></IconChip>
                      <div className="cn-list-text"><b>{r.title} <span className="afn-muted">({(SEVERITY[r.severity] ?? SEVERITY.medium).label})</span></b><small>{r.detail}</small></div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {a.next_actions.length > 0 && (
              <Card aria-label="Próximas ações">
                <CardHead title="Próximas ações, em ordem de prioridade" />
                <ol className="afn-rank">
                  {a.next_actions.map((n) => (
                    <li key={n.priority}>
                      <span className="afn-rank-n">{n.priority}</span>
                      <div className="afn-rank-t"><b>{n.action}</b><small className="cn-small afn-muted">{n.reason}</small></div>
                      <span />
                    </li>
                  ))}
                </ol>
              </Card>
            )}
          </Rise>
        </div>
      )}
    </>
  );
}
