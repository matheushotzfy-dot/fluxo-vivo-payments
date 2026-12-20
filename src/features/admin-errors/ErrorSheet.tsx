import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, DetailList, Dialog, Notice, SkeletonRows, StatusTag } from "@/components/kit";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { accountLabel } from "@/features/admin-referrals/referralsModel";
import { friendlyError } from "@/lib/friendlyError";
import { ERROR_DETAIL_KEY, callRpc, useSetResolved } from "./errorsApi";
import { agoLabel, areaInfo, dayLabel, deviceLabel, firstFrame, kindLabel, parseErrorDetail, reportText, timesLabel, type ErrDetail, type ErrItem } from "./errorsModel";

/** Um erro por inteiro: o que aconteceu, onde, quantas vezes, quem viu e a pilha para quem for consertar. */
export function ErrorSheet({ id, seed, onClose }: { id: string | null; seed: ErrItem | null; onClose: () => void }) {
  // guarda o último erro para o texto não sumir durante a animação de fechar
  const [last, setLast] = useState<{ id: string; seed: ErrItem | null } | null>(id ? { id, seed } : null);
  useEffect(() => { if (id) setLast({ id, seed }); }, [id, seed]);
  const cur = id ? { id, seed } : last;
  return cur ? <Body key={cur.id} open={!!id} id={cur.id} seed={cur.seed} onClose={onClose} /> : null;
}

function Body({ open, id, seed, onClose }: { open: boolean; id: string; seed: ErrItem | null; onClose: () => void }) {
  const set = useSetResolved();
  const q = useQuery({
    queryKey: [...ERROR_DETAIL_KEY, id],
    queryFn: async () => parseErrorDetail(await callRpc("get_admin_error_log_detail", { _id: id })),
  });
  const d = q.data;
  const resolved = d?.resolved ?? seed?.resolved ?? false;
  const context = d ? (typeof d.metadata.context === "string" ? d.metadata.context : null) : seed?.context ?? null;
  const sub = d ? `${areaInfo(d.area).label}, ${timesLabel(d.occurrences)}` : seed ? `${areaInfo(seed.area).label}, ${timesLabel(seed.occurrences)}` : "Erro registrado";

  const copy = async () => {
    if (!d) return;
    try { await navigator.clipboard.writeText(reportText(d)); toast.success("Relatório copiado."); }
    catch { toast.error("Não foi possível copiar. Selecione o texto e copie à mão."); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl"
      title={<span className="er-dlg-title">{kindLabel(context, d?.error_type ?? seed?.error_type)}<StatusTag tone={resolved ? "ok" : "bad"} size="sm">{resolved ? "Resolvido" : "Aberto"}</StatusTag></span>}
      description={sub}
      footerLead={d ? `Registrado ${agoLabel(d.created_at)}` : undefined}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Fechar</Button>
        <Button icon={<Copy />} onClick={() => void copy()} disabled={!d}>Copiar relatório</Button>
        <Button variant="primary" busy={set.isPending} disabled={!d} icon={d?.resolved ? <RotateCcw /> : <CheckCircle2 />}
          onClick={() => d && set.mutate({ id: d.id, resolved: !d.resolved })}>{d?.resolved ? "Reabrir" : "Marcar como resolvido"}</Button>
      </>}>
      {q.isPending ? <SkeletonRows rows={6} />
        : q.isError || !d ? (
          <div role="alert" className="er-fail">
            <span>{friendlyError(q.error, "Não foi possível carregar o erro.")}</span>
            <Button size="sm" variant="soft" onClick={() => void q.refetch()}>Tentar de novo</Button>
          </div>
        ) : <DetailView d={d} />}
    </Dialog>
  );
}

interface Frame { raw: string; fn: string | null; file: string | null; pos: string | null; vendor: boolean }

/** Quebra a pilha em linhas: função, arquivo e linha:coluna. O que não segue o formato fica como veio. */
export function parseStack(stack: string): { head: string[]; frames: Frame[] } {
  const head: string[] = [];
  const frames: Frame[] = [];
  for (const line of stack.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const m = /^at\s+(?:(.+?)\s+\()?(.+?)(?::(\d+):(\d+))?\)?$/.exec(t) ?? /^(.*?)@(.+?)(?::(\d+):(\d+))?$/.exec(t);
    if (!m) { if (frames.length === 0) head.push(t); else frames.push({ raw: t, fn: null, file: null, pos: null, vendor: false }); continue; }
    const file = m[2] ?? null;
    frames.push({
      raw: t, fn: m[1] || null, file, pos: m[3] ? `${m[3]}:${m[4]}` : null,
      vendor: !!file && /node_modules|react-dom|chunk-|vendor|\/deps\//.test(file),
    });
  }
  return { head, frames };
}

const shortFile = (f: string) => { try { const u = new URL(f); return u.pathname; } catch { return f; } };

function StackView({ stack }: { stack: string }) {
  const { head, frames } = parseStack(stack);
  return (
    <div tabIndex={0} aria-label="Pilha do erro" className="er-stack">
      {head.map((h, i) => <p key={`h${i}`} className="er-stack-head">{h}</p>)}
      <ol>
        {frames.map((f, i) => (
          <li key={i} data-vendor={f.vendor || undefined}>
            <span className="er-stack-n" aria-hidden>{i + 1}</span>
            {f.file ? (
              <span className="er-stack-line">
                <span className="er-stack-at">at </span>
                <b>{f.fn ?? "(anônima)"}</b>{" "}
                <span className="er-stack-file" title={f.file}>{shortFile(f.file)}</span>
                {f.pos && <span className="er-stack-pos">{f.pos}</span>}
              </span>
            ) : <span className="er-stack-line">{f.raw}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function DetailView({ d }: { d: ErrDetail }) {
  const ua = typeof d.metadata.ua === "string" ? d.metadata.ua : null;
  const context = typeof d.metadata.context === "string" ? d.metadata.context : null;
  const frame = firstFrame(d.stack_trace);
  const extra = Object.entries(d.metadata).filter(([k]) => k !== "ua");
  const hot = d.occurrences >= 10 && !d.resolved;

  return (
    <div className="er-sheet">
      {d.resolved ? (
        <Notice tone="ok">Resolvido{d.resolved_by ? ` por ${d.resolved_by}` : ""}{d.resolved_at ? ` em ${dateLabel(d.resolved_at)}` : ""}. Se o mesmo erro voltar, ele reabre sozinho e soma mais uma vez.</Notice>
      ) : hot ? (
        <Notice tone="warn">Este erro já aconteceu {timesLabel(d.occurrences)}. Vale olhar antes dos outros.</Notice>
      ) : null}

      <section className="er-hero" aria-label="O que aconteceu">
        <p className="er-hero-eyebrow">O que aconteceu</p>
        <p className="er-hero-msg">{d.message}</p>
        {frame && <p className="er-hero-frame">Estourou em: {frame}</p>}
        <dl className="er-hero-figs">
          <div data-hot={hot || undefined}><dt>Vezes</dt><dd className="cn-num">{d.occurrences.toLocaleString("pt-BR")}</dd><small>{d.occurrences === 1 ? "só esta" : "repetições somadas"}</small></div>
          <div><dt>Primeira vez</dt><dd>{dayLabel(d.created_at)}</dd><small>{agoLabel(d.created_at)}</small></div>
          <div><dt>Última vez</dt><dd>{agoLabel(d.last_seen_at)}</dd><small>{dateLabel(d.last_seen_at)}</small></div>
        </dl>
      </section>

      <div className="er-cols">
        <section className="er-block" aria-label="Pilha do erro (seção)">
          <div className="er-block-h"><h3>Pilha do erro</h3>{d.stack_trace && <small>onde o código estourou</small>}</div>
          {d.stack_trace ? <StackView stack={d.stack_trace} /> : <p className="cn-small cn-muted">O navegador não enviou a pilha deste erro.</p>}
          {extra.length > 0 && (
            <details className="er-tech">
              <summary>Dados técnicos gravados</summary>
              <pre tabIndex={0} aria-label="Dados técnicos">{JSON.stringify(Object.fromEntries(extra), null, 2)}</pre>
            </details>
          )}
        </section>
        <div className="er-side-col">
          <section className="er-block">
            <div className="er-block-h"><h3>Onde aconteceu</h3></div>
            <DetailList items={[
              { label: "Página", value: d.route ? <code className="er-route">{d.route}</code> : "Não registrada" },
              { label: "Parte do site", value: areaInfo(d.area).long },
              { label: "Origem", value: kindLabel(context, d.error_type) },
              { label: "Navegador", value: deviceLabel(ua) },
            ]} />
          </section>
          <section className="er-block">
            <div className="er-block-h"><h3>Quem viu</h3>{d.occurrences > 1 && <small>conta do 1º registro</small>}</div>
            {d.user ? (
              <>
                <div className="er-who">
                  <Avatar name={d.user.name} shape="soft" />
                  <div className="min-w-0"><b>{d.user.name}</b><small>{d.user.email ?? "—"}</small></div>
                  <StatusTag size="sm" tone="neutral">{accountLabel(d.user.account_status)}</StatusTag>
                </div>
                {d.occurrences > 1 && <p className="cn-hint">As outras {(d.occurrences - 1).toLocaleString("pt-BR")} {d.occurrences - 1 === 1 ? "vez pode" : "vezes podem"} ter sido com outras pessoas.</p>}
              </>
            ) : <p className="cn-small cn-muted">Visitante sem login: o erro aconteceu numa página aberta sem conta.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
