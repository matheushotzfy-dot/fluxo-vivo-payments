import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Button, Card, CardHead, Icon, IconChip, ProgressTrack, RowList, type ChipTone, type IconName } from "@/components/kit";

export interface AccountTask { id: string; title: string; desc: string; to: string; done?: boolean; icon: IconName; tone: ChipTone; action?: string }

/** Pendências da conta: o que falta para liberar tudo (verificação, recebimento) e o que espera a equipe. */
export function AccountTasks({ items, className }: { items: AccountTask[]; className?: string }) {
  if (items.length === 0) return null;
  const steps = items.filter((t) => t.done !== undefined);
  const done = steps.filter((t) => t.done).length;
  return (
    <Card pad className={className}>
      <CardHead title="Pendências da conta" description={steps.length ? `${done} de ${steps.length} etapas concluídas` : "O que está esperando você ou a equipe"} />
      {steps.length > 0 && <ProgressTrack className="hm-tasks-track" thin value={Math.round((done / steps.length) * 100)} label="Etapas da ativação concluídas" />}
      <RowList className="hm-tasks" items={items.map((t) => ({
        key: t.id,
        lead: t.done ? <IconChip tone="teal" round><Check aria-hidden strokeWidth={2.6} /></IconChip> : <IconChip tone={t.tone}><Icon name={t.icon} /></IconChip>,
        title: <span data-done={t.done || undefined} className="hm-task-title">{t.title}</span>,
        sub: t.done ? "Feito" : t.desc,
        end: t.done ? undefined : <Button variant="soft" size="sm" asChild><Link to={t.to}>{t.action ?? "Abrir"}</Link></Button>,
      }))} />
    </Card>
  );
}
