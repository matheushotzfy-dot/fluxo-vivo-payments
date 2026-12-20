import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, EmptyState, ErrorState, Field, Input, Section, SkeletonRows, Switch } from "@/components/kit";
import { AdminChoice } from "@/components/admin/AdminChoice";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { logAdminAction } from "@/lib/auditLog";
import { friendlyError } from "@/lib/friendlyError";
import { draftDirty, draftFromRule, fmtWindow, hasThreshold, parseRules, ruleSentence, ruleTitle, validateDraft, type RuleAction, type RuleDraft, type RuleValue, type VelocityRule } from "./antifraudModel";

export function VelocityPanel() {
  const q = useQuery({
    queryKey: ["admin-velocity-rules"],
    queryFn: async () => {
      const { data, error } = await supabase.from("velocity_rules").select("*").order("created_at", { ascending: true });
      if (error) throw error;
      return parseRules(data);
    },
  });
  const rules = q.data ?? [];

  return (
    <Section title="Regras de velocidade" className="afr-velo"
      description="Pegam ataques que se repetem em pouco tempo: testar cartões em sequência, disparar compras do mesmo IP ou do mesmo e-mail. A contagem olha só compras reais, nunca as de teste. Qualquer mudança aqui pede a sua senha de novo e fica registrada.">
      {q.isError ? (
        <Card><ErrorState className="afr-state" title="Não foi possível carregar as regras." text={friendlyError(q.error, "Tente de novo em instantes.")} onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
      ) : q.isPending ? (
        <Card pad><SkeletonRows rows={4} /></Card>
      ) : rules.length === 0 ? (
        <Card><EmptyState className="afr-state" title="Nenhuma regra cadastrada" text="As regras de velocidade são criadas pelo banco de dados; hoje não há nenhuma." /></Card>
      ) : (
        <div className="afr-rules">
          {rules.map((r) => <RuleCard key={r.id} rule={r} />)}
        </div>
      )}
    </Section>
  );
}

const ACTIONS: { value: RuleAction; label: string; description: string }[] = [
  { value: "block", label: "Barrar a compra", description: "O comprador não consegue pagar." },
  { value: "flag", label: "Só registrar", description: "A compra passa; fica na trilha para você olhar." },
];

function RuleCard({ rule }: { rule: VelocityRule }) {
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm();
  const [draft, setDraft] = useState<RuleDraft>(() => draftFromRule(rule));
  const [touched, setTouched] = useState(false);
  useEffect(() => { setDraft(draftFromRule(rule)); setTouched(false); }, [rule.is_enabled, rule.max_attempts, rule.time_window_minutes, rule.threshold_amount, rule.action]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<RuleDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = draftDirty(rule, draft);
  const check = validateDraft(rule, draft);
  const preview = check.value ? ruleSentence({ rule_type: rule.rule_type, max_attempts: check.value.max, time_window_minutes: check.value.window, threshold_amount: check.value.threshold, action: check.value.action }) : ruleSentence(rule);

  const save = useMutation({
    mutationFn: async (v: RuleValue) => {
      const { error } = await supabase.rpc("admin_update_velocity_rule" as never, { _id: rule.id, _enabled: v.enabled, _max_attempts: v.max, _window_minutes: v.window, _threshold: v.threshold, _action: v.action } as never);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.enabled ? "Regra salva e ligada." : "Regra salva e desligada.");
      void logAdminAction("update_velocity_rule_ui", "velocity_rules", rule.id, { rule_type: rule.rule_type });
      void qc.invalidateQueries({ queryKey: ["admin-velocity-rules"] });
      void qc.invalidateQueries({ queryKey: ["admin-antifraud-overview"] });
    },
    onError: (e) => toast.error("Não foi possível salvar. A regra continua como estava.", { description: friendlyError(e, "Tente de novo em instantes.") }),
  });

  const onSave = () => {
    setTouched(true);
    if (!check.value) return;
    const v = check.value;
    const lines = [`${ruleTitle(rule)}: ${v.enabled ? "ligada" : "desligada"}.`, ruleSentence({ rule_type: rule.rule_type, max_attempts: v.max, time_window_minutes: v.window, threshold_amount: v.threshold, action: v.action })];
    sensitive.confirm(lines.join(" "), async () => { await save.mutateAsync(v).catch(() => undefined); });
  };

  const error = touched ? check.error : null;
  return (
    <Card pad className="afr-rule" data-on={draft.enabled || undefined}>
      <header className="afr-rule-head">
        <div className="min-w-0">
          <h3 className="cn-h3">{ruleTitle(rule)}</h3>
          <p>{preview}</p>
        </div>
        <label className="afr-rule-switch">
          <span>{draft.enabled ? "Ligada" : "Desligada"}</span>
          <Switch checked={draft.enabled} onCheckedChange={(v) => set({ enabled: v })} aria-label={`${ruleTitle(rule)}: ligar ou desligar`} />
        </label>
      </header>

      <div className="afr-rule-fields">
        <Field label="Tentativas permitidas" hint="A tentativa seguinte é a que cai na regra.">
          {(c) => <Input {...c} inputMode="numeric" autoComplete="off" value={draft.max} onChange={(e) => set({ max: e.target.value })} />}
        </Field>
        <Field label="Janela, em minutos" hint={/^\d+$/.test(draft.window.trim()) ? `= ${fmtWindow(Number(draft.window))}` : "Só números."}>
          {(c) => <Input {...c} inputMode="numeric" autoComplete="off" value={draft.window} onChange={(e) => set({ window: e.target.value })} />}
        </Field>
        {hasThreshold(rule) && (
          <Field className="afr-rule-wide" label="Valor mínimo por compra (R$)" hint="Vazio conta todas as compras, de qualquer valor.">
            {(c) => <Input {...c} inputMode="decimal" autoComplete="off" prefix="R$" value={draft.threshold} onChange={(e) => set({ threshold: e.target.value })} />}
          </Field>
        )}
      </div>

      <div className="cn-field">
        <span className="cn-label" id={`${rule.id}-act`}>Quando a regra dispara</span>
        <AdminChoice<RuleAction> label="Quando a regra dispara" value={draft.action} onChange={(v) => set({ action: v })} options={ACTIONS} />
      </div>

      {error && <p role="alert" className="cn-error">{error}</p>}
      <footer className="afr-rule-foot">
        {dirty && <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => { setDraft(draftFromRule(rule)); setTouched(false); }}>Descartar</Button>}
        <Button size="sm" variant={dirty ? "ink" : "secondary"} disabled={!dirty} busy={save.isPending} onClick={onSave}>Salvar alterações</Button>
      </footer>
      {sensitive.dialog}
    </Card>
  );
}
