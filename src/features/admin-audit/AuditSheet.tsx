import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Copy, ShieldAlert } from "lucide-react";
import { Avatar, Button, DetailList, Dialog, Notice, SkeletonRows, StatusTag } from "@/components/kit";
import { copyText } from "@/components/seller-ui/copy";
import { fmtDateTime } from "@/features/admin-finance/format";
import { friendlyError } from "@/lib/friendlyError";
import { AUDIT_ENTRY_KEY, callRpc } from "./auditApi";
import {
  actionLabel, actorName, agoLabel, deviceLabel, fieldLabel, isEmptyDetail, isHidden, parseAuditEntry, reportText, roleLabel, sortedEntries, sourceLabel, targetLine, valueText,
  type AuditDetail, type AuditEntry, type AuditItem, type SourceKey,
} from "./auditModel";

export interface AuditTarget { source: SourceKey; id: string }

/** Um registro por inteiro: quem fez, em quê, de onde, o que mudou (sem segredos) e as últimas ações no mesmo alvo. */
export function AuditSheet({ target, seed, onClose, onJump }: { target: AuditTarget | null; seed: AuditItem | null; onClose: () => void; onJump: (t: AuditTarget) => void }) {
  // guarda o último registro para o texto não sumir durante a animação de fechar
  const [last, setLast] = useState<{ t: AuditTarget; seed: AuditItem | null } | null>(target ? { t: target, seed } : null);
  useEffect(() => { if (target) setLast({ t: target, seed }); }, [target, seed]);
  const cur = target ? { t: target, seed } : last;
  return cur ? <Body key={`${cur.t.source}:${cur.t.id}`} open={!!target} t={cur.t} seed={cur.seed} onClose={onClose} onJump={onJump} /> : null;
}

function Body({ open, t, seed, onClose, onJump }: { open: boolean; t: AuditTarget; seed: AuditItem | null; onClose: () => void; onJump: (t: AuditTarget) => void }) {
  const q = useQuery({
    queryKey: [...AUDIT_ENTRY_KEY, t.source, t.id],
    queryFn: async () => parseAuditEntry(await callRpc("get_admin_audit_entry", { _source: t.source, _id: t.id })),
    retry: false,
  });
  const e = q.data;
  const head = e ?? seed;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl"
      title={<span className="au-dlg-title">{head ? actionLabel(head.action, head.entity_type) : "Registro da auditoria"}{head?.sensitive && <StatusTag tone="warn" size="sm">Sensível</StatusTag>}</span>}
      description={head ? `${sourceLabel(head.source)}, ${fmtDateTime(head.at)}` : "Carregando…"}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Fechar</Button>
        <Button icon={<Copy />} disabled={!e} onClick={() => e && void copyText(reportText(e), "Relatório copiado.")}>Copiar relatório</Button>
      </>}>
      {q.isPending ? <SkeletonRows rows={6} />
        : q.isError || !e ? (
          <div role="alert" className="au-fail">
            <span>{friendlyError(q.error, "Não foi possível carregar o registro.")}</span>
            <Button size="sm" variant="soft" onClick={() => void q.refetch()}>Tentar de novo</Button>
          </div>
        ) : <View e={e} onJump={onJump} />}
    </Dialog>
  );
}

const Val = ({ k, v }: { k: string; v: unknown }) => (
  <span className="au-val" data-empty={isHidden(v) || v === null || v === "" || undefined}>{valueText(k, v)}</span>
);

function Changes({ d }: { d: AuditDetail }) {
  const changes = sortedEntries(d.changes);
  const fields = sortedEntries(d.fields);
  const snap = sortedEntries(d.snapshot);
  return (
    <div className="au-changes">
      {changes.length > 0 && (
        <ul aria-label="Campos que mudaram" className="au-diff">
          {changes.map(([k, c]) => (
            <li key={k}>
              <p className="au-diff-k">{fieldLabel(k)}</p>
              {isHidden(c.from) && isHidden(c.to)
                ? <p className="au-diff-hidden">Mudou, mas o valor não é mostrado aqui.</p>
                : <div className="au-diff-vals">
                    <p className="au-diff-from"><span className="cn-sr">Antes: </span><Val k={k} v={c.from} /></p>
                    <ArrowRight aria-hidden className="au-diff-arrow" />
                    <p className="au-diff-to"><span className="cn-sr">Depois: </span><Val k={k} v={c.to} /></p>
                  </div>}
            </li>
          ))}
        </ul>
      )}
      {snap.length > 0 && (
        <div>
          <p className="cn-hint au-snap-note">
            {d.snapshot_of === "before" ? "Como o registro estava antes de a ação acontecer." : "Como o registro ficou depois da ação."}
          </p>
          <DetailList items={snap.map(([k, v]) => ({ label: fieldLabel(k), value: <Val k={k} v={v} /> }))} />
        </div>
      )}
      {fields.length > 0 && <DetailList items={fields.map(([k, v]) => ({ label: fieldLabel(k), value: <Val k={k} v={v} /> }))} />}
    </div>
  );
}

function View({ e, onJump }: { e: AuditEntry; onJump: (t: AuditTarget) => void }) {
  const tl = targetLine(e);
  const empty = isEmptyDetail(e.detail);
  const who = actorName(e.actor);
  return (
    <div className="au-sheet">
      {e.sensitive && <Notice tone="warn" icon={<ShieldAlert />}>Ação sensível: mexe com dinheiro, acesso ou dados pessoais de alguém.</Notice>}

      <div className="au-cols">
        <section className="au-block" aria-label="O que mudou">
          <div className="au-block-h"><h3>O que mudou</h3>{!empty && <small>senhas, chaves e documentos nunca aparecem</small>}</div>
          {empty || !e.detail
            ? <p className="cn-small cn-muted">{e.detail?.changes ? "Nenhum campo relevante mudou." : "Esta ação não gravou mais detalhes."}</p>
            : <Changes d={e.detail} />}
        </section>

        <div className="au-side">
          <section className="au-block" aria-label="Quem fez">
            <div className="au-block-h"><h3>Quem fez</h3></div>
            <div className="au-who">
              <Avatar name={who} />
              <div className="min-w-0"><b>{who}</b><small>{e.actor.email ?? "Não registrado"}</small></div>
              <StatusTag size="sm" tone="neutral">{roleLabel(e.actor.role)}</StatusTag>
            </div>
            <DetailList items={[
              { label: "Quando", value: <>{fmtDateTime(e.at)} <span className="au-ago">({agoLabel(e.at)})</span></> },
              ...(e.source === "admin" ? [{ label: "IP", value: <code>{e.ip ?? "Não registrado"}</code> }, { label: "Navegador", value: deviceLabel(e.user_agent) }] : []),
            ]} />
            {!e.actor.name && e.actor.id && <p className="cn-hint">A conta de quem fez não existe mais no cadastro (código {e.actor.id.slice(0, 8)}).</p>}
          </section>

          <section className="au-block" aria-label="Em quê">
            <div className="au-block-h"><h3>Em quê</h3></div>
            <DetailList items={[
              { label: "Alvo", value: tl.title },
              { label: "Tipo", value: tl.sub ?? "—" },
              ...(e.entity_id ? [{ label: "Código", value: <code className="au-code">{e.entity_id}</code> }] : []),
              { label: "Código da ação", value: <code className="au-code">{e.action}</code> },
            ]} />
          </section>
        </div>
      </div>

      {e.related.length > 0 && (
        <section className="au-block" aria-label="Outras ações neste alvo">
          <div className="au-block-h"><h3>Outras ações neste alvo</h3><small>as mais recentes</small></div>
          <ul className="au-related">
            {e.related.map((r) => (
              <li key={`${r.source}:${r.id}`}>
                <button type="button" onClick={() => onJump({ source: r.source, id: r.id })}>
                  <span className="min-w-0">
                    <b>{actionLabel(r.action, e.entity_type)}</b>
                    <small>{r.actor_name ?? "Conta removida"}</small>
                  </span>
                  <span className="au-related-when">{agoLabel(r.at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
