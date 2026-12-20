import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Gift, Pencil, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, ErrorState, Notice, SkeletonRows, StatusTag } from "@/components/kit";
import { useReason } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { TAG } from "@/features/admin-support/TicketThread";
import { friendlyError } from "@/lib/friendlyError";
import { PremiumSegmented } from "@/pages/admin/tabs/AdminPremium";
import { GoalDialog } from "./GoalDialog";
import { GoalHistory } from "./GoalHistory";
import { GoalRanking } from "./GoalRanking";
import { DETAIL_KEY, callRpc, useRefreshGoals } from "./goalsApi";
import { brl, goalTag, parseGoalDetail, phaseLine, phaseOf, plural, shortDate, type GoalDetail as Detail } from "./goalsModel";

type View = "ranking" | "historico";

/** Uma meta por inteiro: situação, prêmio, ações, quem bateu e o histórico. */
export function GoalDetail({ id, onDeleted, onSaved }: { id: string; onDeleted: () => void; onSaved: (id: string) => void }) {
  const refresh = useRefreshGoals();
  const [view, setView] = useState<View>("ranking");

  const q = useQuery({
    queryKey: [...DETAIL_KEY, id],
    queryFn: async () => parseGoalDetail(await callRpc("get_admin_goal_detail", { _id: id })),
    refetchInterval: 60_000,
  });

  if (q.isError && !q.data) return <Card pad><ErrorState title="Não foi possível carregar a meta." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} /></Card>;
  if (!q.data) return <Card pad aria-busy="true"><SkeletonRows rows={6} /><span className="cn-sr">Carregando a meta…</span></Card>;

  return <Loaded detail={q.data} view={view} setView={setView} stale={q.isError} onRetry={() => void q.refetch()} refresh={refresh} onDeleted={onDeleted} onSaved={onSaved} />;
}

function Loaded({ detail, view, setView, stale, onRetry, refresh, onDeleted, onSaved }: {
  detail: Detail; view: View; setView: (v: View) => void; stale: boolean; onRetry: () => void; refresh: () => void; onDeleted: () => void; onSaved: (id: string) => void;
}) {
  const { goal, totals, ranking, history } = detail;
  const { ask, dialog: reasonDialog } = useReason();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [editOpen, setEditOpen] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const tag = goalTag(goal);
  const phase = phaseOf(goal);
  const hasAwards = ranking.items.some((r) => r.award);
  const toDeliver = ranking.items.filter((r) => r.reached && (!r.award || r.award.status === "pending")).length;

  const setActive = useMutation({
    mutationFn: (active: boolean) => callRpc("admin_set_goal_active", { _id: goal.id, _active: active }),
    onSuccess: (_d, active) => { toast.success(active ? "Meta no ar." : "Meta ocultada."); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível mudar a situação da meta. Nada mudou.")),
  });

  const remove = useMutation({
    mutationFn: (reason: string) => callRpc("admin_delete_goal", { _id: goal.id, _reason: reason }),
    onSuccess: () => { toast.success(`“${goal.title}” foi apagada.`); refresh(); onDeleted(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível apagar a meta. Nada mudou.")),
  });

  const onDelete = async () => {
    setServerError(null);
    const reason = await ask({ title: `Apagar “${goal.title}”?`, tone: "danger", minLength: 5, confirmLabel: "Continuar", placeholder: "Por que está apagando?",
      description: "A meta some de vez. Isso não pode ser desfeito; o motivo fica na auditoria." });
    if (!reason) return;
    sensitive.confirm(`Apagar “${goal.title}” de vez.`, async () => { await remove.mutateAsync(reason).catch(() => undefined); });
  };

  const deleteBlock = goal.is_active ? "Oculte a meta antes de apagar." : hasAwards ? "Tem prêmios registrados: mantenha oculta em vez de apagar." : null;
  const busy = setActive.isPending || remove.isPending;

  return (
    <div className="rc-detail">
      <section className="rc-hero gl-hero" aria-label="A meta">
        <div className="rc-hero-art gl-hero-target" aria-hidden><Target /></div>
        <div className="rc-hero-main">
          <div className="rc-hero-top">
            <h2>{goal.title}</h2>
            <StatusTag tone={TAG[tag.tone]} size="sm" live={phase === "running" && goal.is_active}>{tag.label}</StatusTag>
          </div>
          <p className="rc-hero-when">{shortDate(goal.starts_at)} a {shortDate(goal.ends_at)}, horário de Brasília</p>
          <p className="rc-hero-phase">{phaseLine(goal)}</p>
          {goal.description && <p className="rc-hero-desc">{goal.description}</p>}
          <p className="rc-hero-desc">{plural(totals.sellers, "seller com venda", "sellers com venda")}, {brl(totals.revenue)} em {plural(totals.sales, "venda", "vendas")}</p>
        </div>
        <dl className="rc-hero-figs">
          <div><dt>Meta de faturamento</dt><dd>{brl(goal.target)}</dd></div>
          <div className="gl-reward"><dt><Gift aria-hidden /> Prêmio</dt><dd>{goal.reward_title}</dd>{goal.reward_description && <dd className="gl-reward-desc">{goal.reward_description}</dd>}</div>
        </dl>
        <div className="rc-hero-act">
          {goal.is_active
            ? <Button variant="glass" icon={<EyeOff />} disabled={busy} onClick={() => { setServerError(null); setActive.mutate(false); }}>Ocultar</Button>
            : <Button variant="white" bubble icon={<Eye />} busy={setActive.isPending} disabled={busy} onClick={() => { setServerError(null); setActive.mutate(true); }}>Colocar no ar</Button>}
          <Button variant="glass" icon={<Pencil />} disabled={busy} onClick={() => setEditOpen(true)}>Editar</Button>
          <Button variant="glass" icon={<Trash2 />} disabled={busy || deleteBlock !== null} title={deleteBlock ?? undefined} onClick={() => void onDelete()} aria-label={`Apagar ${goal.title}`} className="rc-del">Apagar</Button>
          {deleteBlock && <span className="rc-hero-block">{deleteBlock}</span>}
        </div>
      </section>

      {serverError && <Notice tone="bad">{serverError}</Notice>}
      {stale && <Notice tone="warn" actions={<button type="button" className="cn-link" onClick={onRetry}>Tentar de novo</button>}>Não conseguimos atualizar agora; o que está na tela pode estar desatualizado.</Notice>}

      {toDeliver > 0 && (
        <Notice tone="warn" title="Prêmio a entregar">
          {plural(toDeliver, "seller bateu a meta e ainda não tem", "sellers bateram a meta e ainda não têm")} o prêmio registrado como entregue.
          {phase === "running" && " A meta ainda está correndo: mais gente pode bater até o fim."}
        </Notice>
      )}

      <Card className="rc-board">
        <div className="rc-board-tabs">
          <PremiumSegmented<View> value={view} onChange={setView} options={[{ value: "ranking", label: "Quem bateu" }, { value: "historico", label: "Histórico" }]} />
        </div>
        <div className="rc-board-body">
          {view === "ranking" && <GoalRanking detail={detail} onChanged={refresh} />}
          {view === "historico" && <GoalHistory history={history} />}
        </div>
      </Card>

      <GoalDialog goal={goal} locked={hasAwards} open={editOpen} onClose={() => setEditOpen(false)} onDone={onSaved} />
      {reasonDialog}
      {sensitive.dialog}
    </div>
  );
}
