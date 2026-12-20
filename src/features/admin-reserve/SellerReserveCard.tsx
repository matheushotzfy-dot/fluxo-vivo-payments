import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Button, Card, CardHead, ErrorState, Icon, IconChip, RowList, SkeletonRows, StatusTag } from "@/components/kit";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { RESERVE_KEY, useAdminReserve } from "./reserveApi";
import { ReserveDialog, type ReserveDialogState } from "./ReserveDialog";
import { RemoveReserveDialog } from "./ReservePanel";
import { RESERVE_METHODS, holdLabel, resolve } from "./reserveModel";

const METHOD_LOOK = { pix: { tone: "teal" as const, icon: "pix" as const }, card: { tone: "blue" as const, icon: "card" as const }, boleto: { tone: "slate" as const, icon: "boleto" as const } };

/** Retenção de saldo na ficha do seller: mostra a regra que vale para ele e deixa definir ou tirar a regra própria. */
export function SellerReserveCard({ seller, canEdit }: { seller: SellerHit; canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useAdminReserve(seller.user_id, canEdit);
  const [edit, setEdit] = useState<ReserveDialogState | null>(null);
  const [remove, setRemove] = useState(false);
  const s = q.data?.seller;
  const own = s?.own === true && s.origin === "manual";

  return (
    <Card pad className="sx-rule">
      <CardHead title="Retenção de saldo" description="A parte de cada venda deste seller que fica retida antes de cair no saldo. A mudança vale só para as vendas feitas depois dela."
        action={canEdit && s ? <StatusTag tone={own ? "info" : s.own ? "warn" : "neutral"} size="sm">{own ? "Regra própria" : s.own ? "Regra anterior mantida" : "Segue a plataforma"}</StatusTag> : undefined} />
      {!canEdit ? (
        <p className="sx-faint">Só o administrador vê e altera a retenção de saldo.</p>
      ) : !q.data || !s ? (
        q.isError ? <ErrorState title="Não foi possível carregar a retenção deste seller." onRetry={() => void q.refetch()} retrying={q.isFetching} /> : <SkeletonRows rows={3} />
      ) : (
        <>
          <RowList className="sx-rule-list" items={[
            { key: "geral", lead: <IconChip tone="navy" size="sm"><ShieldCheck /></IconChip>, title: "Regra geral", sub: own ? "definida pela equipe para esta conta" : s.own ? "regra antiga da plataforma, mantida nesta conta" : "a mesma da plataforma", end: <b className="sx-rule-v">{holdLabel(s.rule.general_pct, s.rule.general_days)}</b> },
            ...RESERVE_METHODS.map((m) => {
              const r = resolve(s.rule, m.id);
              const look = METHOD_LOOK[m.id];
              return { key: m.id, lead: <IconChip tone={look.tone} size="sm"><Icon name={look.icon} /></IconChip>, title: m.label, end: r.own ? <b className="sx-rule-v">{holdLabel(r.pct, r.days)}</b> : <span className="sx-faint">Segue a geral</span> };
            }),
          ]} />
          <div className="sx-card-actions">
            {s.own && <Button variant="ghost" size="sm" onClick={() => setRemove(true)}>Voltar para a regra da plataforma</Button>}
            <Button variant="soft" size="sm" icon={<Icon name="tag" size={16} />} onClick={() => setEdit({ target: "seller", seller, rule: s.rule, own })}>{own ? "Alterar regra" : "Definir regra própria"}</Button>
          </div>
          <ReserveDialog state={edit} onClose={() => setEdit(null)} />
          <RemoveReserveDialog seller={remove ? seller : null} last={seller} onClose={() => setRemove(false)} globalRule={q.data.global} onDone={() => void qc.invalidateQueries({ queryKey: RESERVE_KEY })} />
        </>
      )}
    </Card>
  );
}
