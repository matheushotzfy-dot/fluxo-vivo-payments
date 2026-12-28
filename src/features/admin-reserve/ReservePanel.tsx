import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { History, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, Card, CardHead, ErrorState, Icon, IconButton, IconChip, Money, SkeletonRows, type ChipTone, type IconName } from "@/components/kit";
import { ReasonDialog } from "@/features/admin-settings/ReasonDialog";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { whenLabel } from "@/features/admin-settings/settingsModel";
import { RESERVE_KEY, useAdminReserve } from "./reserveApi";
import { ReserveDialog, type ReserveDialogState } from "./ReserveDialog";
import { RESERVE_METHODS, describeReserveHistory, holdLabel, resolve, ruleSummary, type ReserveRule, type ReserveSeller } from "./reserveModel";
import "./reserve.css";

const METHOD_LOOK: Record<string, { tone: ChipTone; icon: IconName }> = { pix: { tone: "teal", icon: "pix" }, card: { tone: "blue", icon: "card" }, boleto: { tone: "slate", icon: "boleto" } };
/** Quantas regras próprias aparecem antes do "Ver todas". */
const SHOWN = 6;

/** A regra em quatro linhas: geral e cada forma de pagamento (com "segue a geral" quando não tem a própria). */
export function RuleTable({ rule }: { rule: ReserveRule }) {
  return (
    <dl className="rs-rule">
      <div className="rs-rule-row" data-main>
        <IconChip tone="navy" size="sm"><ShieldCheck /></IconChip>
        <dt>Regra geral</dt>
        <dd className="cn-num">{holdLabel(rule.general_pct, rule.general_days)}</dd>
      </div>
      {RESERVE_METHODS.map((m) => {
        const r = resolve(rule, m.id);
        const look = METHOD_LOOK[m.id] ?? { tone: "slate" as ChipTone, icon: "tag" as IconName };
        return (
          <div key={m.id} className="rs-rule-row">
            <IconChip tone={look.tone} size="sm"><Icon name={look.icon} /></IconChip>
            <dt>{m.label}</dt>
            <dd className="cn-num">{r.own ? holdLabel(r.pct, r.days) : <span className="rs-faint">Segue a geral</span>}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Painel de Configurações: retenção de saldo da plataforma, regras próprias por seller e as últimas mudanças. */
export function ReservePanel() {
  const qc = useQueryClient();
  const q = useAdminReserve();
  const [edit, setEdit] = useState<ReserveDialogState | null>(null);
  const [remove, setRemove] = useState<ReserveSeller | null>(null);
  const [lastRemove, setLastRemove] = useState<ReserveSeller | null>(null);
  const [all, setAll] = useState(false);
  const d = q.data;
  const sellers = d ? (all ? d.sellers : d.sellers.slice(0, SHOWN)) : [];

  return (
    <Card className="rs">
      <CardHead title="Retenção de saldo"
        description="Uma parte de cada venda fica retida por alguns dias antes de cair no saldo da gateway, como reserva para reembolsos e disputas. A mudança vale só para as vendas feitas depois dela." />
      <div className="rs-body">
        {!d ? (
          q.isError ? <ErrorState title="Não foi possível carregar a retenção de saldo." onRetry={() => void q.refetch()} retrying={q.isFetching} />
            : <div aria-busy="true"><SkeletonRows rows={4} /><span className="cn-sr">Carregando a regra…</span></div>
        ) : (
          <>
            <div className="rs-cols">
              <section className="rs-col" aria-labelledby="rs-global">
                <div className="rs-sub-head">
                  <div>
                    <h3 id="rs-global" className="cn-h3">Regra da plataforma</h3>
                    <p className="cn-small cn-muted">{d.global.updated_at ? `Alterada ${whenLabel(d.global.updated_at)}.` : "Ainda não alterada."}</p>
                  </div>
                  <Button size="sm" variant="soft" icon={<Pencil />} onClick={() => setEdit({ target: "global", seller: null, rule: d.global })}>Alterar regra</Button>
                </div>
                <RuleTable rule={d.global} />
                <p className="rs-held">
                  {d.heldCount === 0 ? "Nenhum valor retido por esta regra agora." : <><Money value={d.heldTotal} size="sm" /> retidos agora, em {d.heldCount} {d.heldCount === 1 ? "venda" : "vendas"}.</>}
                  {d.keptCount > 0 && ` ${d.keptCount} ${d.keptCount === 1 ? "conta ficou" : "contas ficaram"} com a regra anterior, da última mudança feita só para contas novas.`}
                </p>

                {d.history.length > 0 && (
                  <div className="rs-hist">
                    <h3 className="cn-h3 rs-hist-title"><History aria-hidden /> Últimas mudanças</h3>
                    <ol>
                      {d.history.slice(0, 5).map((h) => {
                        const l = describeReserveHistory(h);
                        return (
                          <li key={h.id}>
                            <div className="rs-hist-top"><b>{l.title}</b><small>{whenLabel(h.created_at)}{h.admin ? `, por ${h.admin}` : ""}</small></div>
                            {l.detail && <p>{l.detail}</p>}
                            {l.reason && <p className="rs-faint">Motivo: {l.reason}</p>}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </section>

              <section className="rs-col" aria-labelledby="rs-own">
                <div className="rs-sub-head">
                  <div>
                    <h3 id="rs-own" className="cn-h3">Regras próprias</h3>
                    <p className="cn-small cn-muted">
                      {d.sellers.length === 0 ? "Nenhuma gateway com regra definida pela equipe." : `${d.sellers.length} ${d.sellers.length === 1 ? "seller tem" : "sellers têm"} regra própria.`}
                    </p>
                  </div>
                  <Button size="sm" variant="soft" icon={<Plus />} onClick={() => setEdit({ target: "seller", seller: null, rule: d.global })}>Adicionar regra própria</Button>
                </div>
                {d.sellers.length === 0 ? (
                  <p className="rs-empty">Todos seguem a regra da plataforma.</p>
                ) : (
                  <ul className="rs-people">
                    {sellers.map((s) => (
                      <li key={s.user_id}>
                        <Avatar name={s.name} shape="soft" size="sm" />
                        <div className="rs-people-text">
                          <b>{s.name}</b>
                          <small>{ruleSummary(s)}</small>
                        </div>
                        <div className="rs-people-act">
                          <IconButton label={`Alterar regra de ${s.name}`} size="sm" variant="outline" onClick={() => setEdit({ target: "seller", seller: { user_id: s.user_id, name: s.name, email: s.email }, rule: s, own: true })}><Pencil /></IconButton>
                          <IconButton label={`Remover regra de ${s.name}`} size="sm" variant="danger-quiet" onClick={() => { setLastRemove(s); setRemove(s); }}><Trash2 /></IconButton>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {d.sellers.length > SHOWN && (
                  <Button size="sm" variant="ghost" className="rs-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
                    {all ? "Mostrar menos" : `Ver todas as ${d.sellers.length} regras`}
                  </Button>
                )}
              </section>
            </div>

            <ReserveDialog state={edit} onClose={() => setEdit(null)} keptCount={d.keptCount} />
            <RemoveReserveDialog seller={remove} last={lastRemove} onClose={() => setRemove(null)} globalRule={d.global} onDone={() => void qc.invalidateQueries({ queryKey: RESERVE_KEY })} />
          </>
        )}
      </div>
    </Card>
  );
}

/** Tira a regra própria de um seller (também usado na ficha do seller). */
export function RemoveReserveDialog({ seller, last, onClose, globalRule, onDone }: { seller: { user_id: string; name: string } | null; last: { user_id: string; name: string } | null; onClose: () => void; globalRule: ReserveRule; onDone?: () => void }) {
  const who = (seller ?? last)?.name ?? "esta gateway";
  return (
    <ReasonDialog open={!!seller} onClose={onClose} icon={<Trash2 className="h-5 w-5" />} title="Remover a regra própria?" subtitle={who}
      confirmLabel="Remover regra" danger reason="required" presets={["Voltar ao padrão", "Regra não é mais necessária"]}
      confirmText={`Remover a regra própria de retenção de ${who}: ele volta para a regra da plataforma (${ruleSummary(globalRule)}).`}
      onSubmit={async (reason) => {
        await callRpc("admin_clear_reserve", { _user_id: (seller ?? last)!.user_id, _reason: reason });
        toast.success("Regra própria removida. A gateway foi avisada.");
        onDone?.();
      }}>
      <p className="rs-dlg-text">
        {who} volta a seguir a regra da plataforma ({ruleSummary(globalRule)}) nas próximas vendas e é avisado. O que já está retido mantém a data que tinha.
      </p>
    </ReasonDialog>
  );
}
