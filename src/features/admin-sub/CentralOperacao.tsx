import { useMemo, useState } from "react";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, CircleCheck, CircleDollarSign, Clock, RefreshCw, Scale, ShieldAlert,
  TrendingUp, TriangleAlert,
} from "lucide-react";
import { Amount, Bar, ErrorState, Skeleton, StatusChip, TileIcon } from "@/components/kit";
import { cn } from "@/lib/utils";
import { friendlyError } from "@/lib/friendlyError";
import { OpChart, axisMoney, shortMoney } from "./OpChart";
import { opIcon } from "./opIcons";
import { initialsOf } from "./centralReal";
import type { CentralData, OpLink, OpTone } from "./types";
import "./central.css";

const pct = (v: number | null, d = 2) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: d })}%`);
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const chipTone = (t: OpTone | "or") => (t === "or" ? undefined : t === "neutral" ? "neutral" : t);

type Sort = "volume" | "med" | "fail";

export interface CentralOperacaoProps {
  data: CentralData | undefined;
  loading: boolean;
  error?: unknown;
  refreshing?: boolean;
  onRefresh?: () => void;
  onGo: (to: OpLink) => void;
}

/**
 * Central de operação (Visão geral do admin da sub): volume Pix de hoje, conciliação, o que espera a equipe,
 * Pix por hora, MEDs com prazo, gateways por volume e integrações. Mesmo desenho no vitrine e no real.
 */
export function CentralOperacao({ data, loading, error, refreshing, onRefresh, onGo }: CentralOperacaoProps) {
  const [sort, setSort] = useState<Sort>("volume");
  const ranking = useMemo(() => {
    const rows = [...(data?.ranking ?? [])];
    if (sort === "med") rows.sort((a, b) => (b.medRate ?? -1) - (a.medRate ?? -1));
    if (sort === "fail") rows.sort((a, b) => (b.failRate ?? -1) - (a.failRate ?? -1));
    return rows;
  }, [data, sort]);

  if (error && !data) {
    return <ErrorState title="Não foi possível abrir a central de operação." text={friendlyError(error, "Confira a conexão e tente de novo. Nenhum número aparece como zero no lugar do que não carregou.")} onRetry={onRefresh} retrying={refreshing} />;
  }
  if (loading || !data) {
    return (
      <div className="oc" aria-busy aria-label="Carregando a central de operação">
        <div className="oc-grid"><Skeleton height={340} className="oc-c8" /><Skeleton height={340} className="oc-c4" /></div>
        <div className="oc-queue">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={210} />)}</div>
      </div>
    );
  }

  const d = data;
  const maxShare = Math.max(1, ...d.ranking.map((r) => r.share));
  const inShare = d.volume.total > 0 ? (d.in.amount / d.volume.total) * 100 : 0;
  const last = d.hourly.hours.length - 1;
  const hh = (h: number) => `${String(h).padStart(2, "0")}h`;
  const labelsAt = (step: number): Array<[number, string, boolean?]> => [
    ...d.hourly.hours.map((h, k) => [k, h] as const).filter(([k, h]) => h % step === 0 && last - k > 1).map(([k, h]) => [k, hh(h)] as [number, string]),
    [last, hh(d.hourly.hours[last] ?? 0), true],
  ];
  const sumIn = d.hourly.in.reduce((a, b) => a + b, 0), sumOut = d.hourly.out.reduce((a, b) => a + b, 0);
  const at = d.at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const slow = d.services.filter((s) => s.tone === "warn" || s.tone === "bad").length;

  return (
    <div className="oc">
      <div className="oc-grid">
        {/* ── herói: volume do dia ── */}
        <section className="cn-card oc-hero oc-c8" aria-labelledby="oc-vol">
          <div className="oc-htop">
            <ArrowLeftRight aria-hidden /><span id="oc-vol">Volume Pix de hoje</span>
            <button type="button" className="oc-pill" onClick={onRefresh} disabled={refreshing} aria-label={`Atualizado às ${at}. Atualizar agora`}>
              Atualizado às <b>{at}</b><RefreshCw aria-hidden className={cn(refreshing && "animate-spin")} />
            </button>
          </div>
          <div className="oc-bal">
            <Amount value={d.volume.total} className="oc-bal-v" />
            <em>{d.volume.delta !== null && <span className="oc-up" data-dir={d.volume.delta < 0 ? "down" : undefined}><TrendingUp aria-hidden />{signed(d.volume.delta)}</span>}{d.volume.deltaNote}</em>
          </div>
          <div className="oc-io">
            <div>
              <div className="oc-io-row"><ArrowDownLeft aria-hidden /><span>Entradas</span>{d.in.delta !== null && <span className="oc-up">{signed(d.in.delta)}</span>}</div>
              <strong><Amount value={d.in.amount} flat className="oc-io-v" /></strong>
              <em>{d.in.note}</em>
              <Bar value={inShare} label="Parte das entradas no volume de hoje" />
            </div>
            <div>
              <div className="oc-io-row"><ArrowUpRight aria-hidden /><span>Saídas</span>{d.out.delta !== null && <span className="oc-dn">{signed(d.out.delta)}</span>}</div>
              <strong><Amount value={d.out.amount} flat className="oc-io-v" /></strong>
              <em>{d.out.note}</em>
              <div className="oc-bar-gr"><Bar value={100 - inShare} label="Parte das saídas no volume de hoje" /></div>
            </div>
          </div>
          <div className="oc-trio">
            <div><span className="oc-lbl"><CircleDollarSign aria-hidden />Receita de tarifas hoje</span><strong><Amount value={d.fees.today} flat className="oc-trio-v" /></strong><em>{d.fees.note}</em></div>
            <div><span className="oc-lbl"><CircleCheck aria-hidden />{d.rate.label}</span><strong>{d.rate.value}</strong><em>{d.rate.note}</em></div>
            <div><span className="oc-lbl"><ShieldAlert aria-hidden />MEDs abertos</span><strong>{d.med.open.toLocaleString("pt-BR")}</strong><em className={cn(d.med.urgent && "oc-t-bad")}>{d.med.note}</em></div>
          </div>
        </section>

        {/* ── conciliação ── */}
        <section className="cn-card oc-cc oc-c4" aria-labelledby="oc-cc">
          <div className="oc-hd"><TileIcon icon={Scale} tone="neutral" /><div><h3 id="oc-cc">Conciliação</h3><p>Custódia contra saldos dos clientes</p></div></div>
          {d.recon ? (
            <>
              <div className="oc-cc-big"><span className="oc-lbl">Saldo custodiado na instituição parceira</span><strong><Amount value={d.recon.custody} className="oc-cc-v" /></strong></div>
              <div className="oc-led">
                <div><span>Soma dos saldos dos clientes</span><b>− R$ {d.recon.clients.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</b></div>
                <div><span>Conta própria, tarifas a repassar</span><b>− R$ {d.recon.own.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</b></div>
              </div>
              <div className="oc-dif" data-tone={Math.abs(d.recon.diff) <= d.recon.tolerance ? "ok" : "bad"}>
                <TileIcon icon={Math.abs(d.recon.diff) <= d.recon.tolerance ? Check : TriangleAlert} tone={Math.abs(d.recon.diff) <= d.recon.tolerance ? "ok" : "bad"} size="sm" />
                <div><strong>Diferença de R$ {d.recon.diff.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong><small>{Math.abs(d.recon.diff) <= d.recon.tolerance ? "Dentro" : "Fora"} da tolerância de R$ {d.recon.tolerance.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</small></div>
                <button type="button" className="oc-sm" onClick={() => onGo({ tab: "settlement", view: "recon" })}>Abrir</button>
              </div>
              <p className="oc-ft">{d.recon.checkedAt}</p>
            </>
          ) : (
            <div className="oc-soon">
              <StatusChip tone="warn">Em implantação</StatusChip>
              <p>A conferência entre o saldo guardado na instituição parceira e a soma dos saldos das gateways começa quando a conta na parceira estiver ligada.</p>
              <p className="oc-ft">Enquanto isso, a conferência diária confere o razão da Sub contra as caixinhas das gateways.</p>
              <button type="button" className="oc-sm" onClick={() => onGo({ tab: "settlement", view: "recon" })}>Abrir a conciliação</button>
            </div>
          )}
        </section>
      </div>

      {/* ── esperando você ── */}
      <div className="oc-sec">
        <h2>Esperando você</h2>
        <span className="oc-cnt" data-tone="or">{d.queueTotal.toLocaleString("pt-BR")}</span>
        <p>O que precisa de decisão da equipe agora</p>
        <button type="button" className="oc-lk" onClick={() => onGo({ tab: "approvals" })}>Abrir fila de aprovações</button>
      </div>
      <div className="oc-queue">
        {d.queue.map((q) => (
          <section key={q.key} className="cn-card oc-qc" aria-label={q.title}>
            <div className="oc-qh">
              <TileIcon icon={opIcon(q.icon)} tone={chipTone(q.tone)} />
              <div><strong>{q.title}</strong><small>{q.sub}</small></div>
              <b>{q.count === null ? "—" : q.count.toLocaleString("pt-BR")}</b>
            </div>
            {q.rows.length > 0
              ? <ul>{q.rows.map((r) => <li key={r.label}><span>{r.label}</span><b>{r.value}</b></li>)}</ul>
              : <p className="oc-qempty">{q.empty}</p>}
            <button type="button" className="oc-sm oc-qbtn" data-acc={q.primary || undefined} onClick={() => onGo(q.to)}>{q.action}</button>
          </section>
        ))}
      </div>

      <div className="oc-grid oc-mt">
        {/* ── Pix por hora ── */}
        <section className="cn-card oc-pad oc-c8" aria-labelledby="oc-ch">
          <div className="oc-chhd">
            <div><h3 id="oc-ch">Pix nas últimas 24 horas</h3><p>Por hora, em reais</p></div>
            <div className="oc-lg"><span><i />Entradas</span><b>{shortMoney(sumIn)}</b></div>
            <div className="oc-lg" data-o><span><i />Saídas</span><b>{shortMoney(sumOut)}</b></div>
            <span className="oc-chip">24 horas</span>
          </div>
          <OpChart className="oc-chart oc-chart--m" a={d.hourly.in} b={d.hourly.out} slots={24} labels={labelsAt(2)} fmt={axisMoney} w={760} h={292} aria="Entradas e saídas Pix de hoje por hora" />
          <OpChart className="oc-chart oc-chart--s" a={d.hourly.in} b={d.hourly.out} slots={24} labels={labelsAt(4)} fmt={axisMoney} w={360} h={220} aria="Entradas e saídas Pix de hoje por hora" />
        </section>

        {/* ── MEDs com prazo ── */}
        <section className="cn-card oc-pad oc-c4" aria-labelledby="oc-med">
          <div className="oc-hd"><h3 id="oc-med">MEDs com prazo</h3><span className="oc-cnt" data-tone="bad">{d.medsTotal.toLocaleString("pt-BR")}</span>
            <div className="oc-r"><button type="button" className="oc-lk" onClick={() => onGo({ tab: "med", view: "medpix" })}>Ver todos</button></div></div>
          {d.meds.length === 0 ? <p className="oc-empty">Nenhum MED aberto agora.</p> : (
            <div className="oc-list">
              {d.meds.map((m) => (
                <button type="button" key={m.id} className="oc-li" onClick={() => onGo(m.gw ? { tab: "gateways", gw: m.gw } : { tab: "med" })}>
                  <TileIcon icon={ShieldAlert} tone={m.tone === "neutral" ? "neutral" : m.tone} size="sm" />
                  <div><strong>{m.gateway}</strong><small>{m.desc}</small></div>
                  <span className="oc-dl" data-tone={m.tone}>{m.tone !== "neutral" && <Clock aria-hidden />}{m.due}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* ── gateways por volume ── */}
        <section className="cn-card oc-c8 oc-tbl" aria-labelledby="oc-rk">
          <div className="oc-tbhd">
            <h3 id="oc-rk">Gateways por volume</h3><p>{d.rankingNote}</p>
            <div className="oc-seg" role="group" aria-label="Ordenar por">
              {([["volume", "Volume"], ["med", "Taxa de MED"], ["fail", "Falhas"]] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>
              ))}
            </div>
            <button type="button" className="oc-lk" onClick={() => onGo({ tab: "gateways", view: "volume" })}>Ver todas</button>
          </div>
          {ranking.length === 0 ? <p className="oc-empty oc-empty--pad">Nenhuma gateway com movimento hoje.</p> : (
            <table data-table="wide">
              <thead><tr><th>Gateway</th><th className="oc-n">Volume hoje</th><th className="oc-n oc-h">Participação</th><th className="oc-n oc-h">Taxa de MED</th><th className="oc-n oc-h">Falhas</th><th>Saúde</th></tr></thead>
              <tbody>
                {ranking.map((r, i) => (
                  <tr key={r.key} onClick={() => r.gw && onGo({ tab: "gateways", gw: r.gw })} data-click={r.gw ? true : undefined}>
                    <td>
                      <div className="oc-who">
                        <span className="oc-rk">{i + 1}</span><span className="oc-av" aria-hidden>{initialsOf(r.name)}</span>
                        <div>{r.gw ? <button type="button" className="oc-name" onClick={(e) => { e.stopPropagation(); onGo({ tab: "gateways", gw: r.gw }); }}>{r.name}</button> : <strong>{r.name}</strong>}<small>{r.code}</small></div>
                      </div>
                    </td>
                    <td className="oc-n oc-val">{shortMoney(r.volume)}</td>
                    <td className="oc-n oc-h"><div className="oc-shr"><Bar value={(r.share / maxShare) * 100} label={`Participação de ${r.name}`} /><b>{pct(r.share, 1)}</b></div></td>
                    <td className={cn("oc-n oc-h", r.health.tone === "bad" && "oc-t-bad", r.health.tone === "warn" && "oc-t-warn")}>{pct(r.medRate)}</td>
                    <td className={cn("oc-n oc-h", r.health.tone === "bad" && "oc-t-bad")} title={r.failRate === null ? "Falha de envio ainda não é medida" : undefined}>{pct(r.failRate)}</td>
                    <td><StatusChip tone={r.health.tone === "neutral" ? "neutral" : r.health.tone}>{r.health.label}</StatusChip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* ── integrações ── */}
        <section className="cn-card oc-pad oc-c4" aria-labelledby="oc-int">
          <div className="oc-hd"><h3 id="oc-int">Integrações</h3>
            <div className="oc-r">{slow > 0 ? <StatusChip tone="warn">{slow === 1 ? "1 com atenção" : `${slow} com atenção`}</StatusChip> : <StatusChip tone="ok">Tudo operante</StatusChip>}</div></div>
          <div className="oc-list">
            {d.services.map((s) => (
              <div key={s.title} className="oc-sv">
                <TileIcon icon={opIcon(s.icon)} tone={s.tone === "neutral" ? "neutral" : s.tone} size="sm" />
                <div><strong>{s.title}</strong><small>{s.sub}</small></div>
                <div className="oc-m"><b data-tone={s.tone}>{s.status}</b>{s.metric && <small>{s.metric}</small>}</div>
              </div>
            ))}
          </div>
          {d.servicesNote && (
            <div className="oc-note"><TriangleAlert aria-hidden /><span>{d.servicesNote.strong && <b>{d.servicesNote.strong} </b>}{d.servicesNote.text}</span></div>
          )}
        </section>
      </div>
    </div>
  );
}
