import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { Avatar, Button, EmptyState, Notice, StatusTag } from "@/components/kit";
import { TAG } from "@/features/admin-support/TicketThread";
import { toast } from "sonner";
import { useReason } from "@/components/seller-ui/confirm";
import { copyText } from "@/components/seller-ui/copy";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { friendlyError } from "@/lib/friendlyError";
import { callRpc } from "./goalsApi";
import { awardSteps, awardTag, brl, dateLabel, pctOf, plural, reachedText, type AwardStep, type GoalDetail, type RankRow } from "./goalsModel";

const DONE: Record<string, string> = { paid: "Prêmio marcado como entregue.", cancelled: "Prêmio cancelado.", pending: "Prêmio reaberto." };

/** Quem está pontuando na meta, quanto falta e o que foi feito com o prêmio de cada um que bateu. */
export function GoalRanking({ detail, onChanged }: { detail: GoalDetail; onChanged: () => void }) {
  const { goal, ranking } = detail;
  const { ask, dialog: reasonDialog } = useReason();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [serverError, setServerError] = useState<string | null>(null);

  const apply = useMutation({
    mutationFn: (a: { row: RankRow; to: string; note: string }) => callRpc("admin_set_goal_award", { _goal_id: goal.id, _seller_id: a.row.seller_id, _status: a.to, _note: a.note }),
    onSuccess: (_d, a) => { toast.success(DONE[a.to] ?? "Prêmio atualizado."); onChanged(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível registrar. Nada mudou.")),
  });

  const run = async (row: RankRow, step: AwardStep) => {
    setServerError(null);
    const note = await ask({ title: step.title(row.name), description: step.description(goal.reward_title), tone: step.tone, label: step.field, minLength: 5, confirmLabel: step.confirm, placeholder: step.placeholder });
    if (!note) return;
    sensitive.confirm(`Registrar o prêmio “${goal.reward_title}” de ${row.name} na meta “${goal.title}”.`, async () => { await apply.mutateAsync({ row, to: step.to, note }).catch(() => undefined); });
  };

  const reached = ranking.items.filter((r) => r.reached).length;
  const items = ranking.items;

  return (
    <div className="rc-sec">
      <div className="rc-sec-head">
        <p className="cn-small cn-muted rc-lead">
          Conta o valor líquido das vendas pagas dentro do período, sem vendas simuladas.
          {` ${plural(reached, "seller bateu", "sellers bateram")} a meta.`}
          {ranking.total > items.length && ` Mostrando os ${items.length.toLocaleString("pt-BR")} primeiros de ${ranking.total.toLocaleString("pt-BR")}.`}
        </p>
        <Button size="sm" icon={<Copy />} onClick={() => void copyText(reachedText(goal, items), "Lista copiada.")}>Copiar quem bateu</Button>
      </div>

      {serverError && <Notice tone="bad">{serverError}</Notice>}

      {items.length === 0 ? (
        <EmptyState title="Ninguém pontuou ainda" text="Aparece quando houver vendas pagas dentro do período da meta." />
      ) : (
        <ol className="gl-rank" aria-label="Ranking da meta">
          {items.map((r, i) => {
            const tag = awardTag(r);
            const steps = r.reached || r.award ? awardSteps(r.award?.status ?? null) : [];
            const pct = pctOf(r.revenue, goal.target);
            const a = r.award;
            return (
              <li key={r.seller_id} data-reached={r.reached || undefined}>
                <span className="rc-pos">{i + 1}º</span>
                <Avatar name={r.name} shape="soft" size="sm" />
                <div className="rc-who">
                  <p><b>{r.name}</b>{tag && <StatusTag tone={TAG[tag.tone]} size="sm">{tag.label}</StatusTag>}</p>
                  {r.email && <small>{r.email}</small>}
                </div>
                <div className="rc-amt">
                  <b>{brl(r.revenue)}</b>
                  <small>{plural(r.sales, "venda", "vendas")}</small>
                </div>
                <div className="gl-rank-foot">
                  <div className="gl-meter">
                    <div className="gl-meter-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${r.name}: ${pct}% da meta`}>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <span>{r.reached ? "Meta batida" : `${pct}% da meta`}</span>
                  </div>
                  {a && (
                    <p className="gl-award-note">
                      {a.status === "paid" && a.paid_at ? `Entregue em ${dateLabel(a.paid_at)}` : a.status === "cancelled" ? "Cancelado" : "Registrado como a entregar"}
                      {a.note ? `: ${a.note}` : ""}
                    </p>
                  )}
                  {steps.length > 0 && (
                    <div className="gl-steps">
                      {steps.map((s) => (
                        <Button key={s.to} size="sm" disabled={apply.isPending} onClick={() => void run(r, s)} aria-label={`${s.label}: ${r.name}`}
                          variant={s.to === "paid" ? "soft" : s.tone === "danger" ? "danger-quiet" : "secondary"}>{s.label}</Button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {reasonDialog}
      {sensitive.dialog}
    </div>
  );
}
