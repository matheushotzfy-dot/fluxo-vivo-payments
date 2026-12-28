import { type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight, CircleDollarSign, Copy, Gauge, Lock, LogIn, Percent, ShieldAlert,
  StickyNote, Unlock, Wallet,
} from "lucide-react";
import { Amount, Bar, ErrorState, Skeleton, StatusChip, TileIcon } from "@/components/kit";
import { cn } from "@/lib/utils";
import { friendlyError } from "@/lib/friendlyError";
import { NotYetCard } from "@/features/sub/opsv2/parts";
import "@/features/sub/opsv2/opsv2.css";
import { OpChart, axisMoney, shortMoney } from "./OpChart";
import { opIcon } from "./opIcons";
import { initialsOf } from "./centralReal";
import type { FichaData, OpTone } from "./types";
import { SubaccountsAdmin } from "./SubAdminScreens";
import "./central.css";
import "./ficha.css";

export type FichaTab = "resumo" | "info" | "subaccounts" | "overview" | "disputes" | "fees" | "pix" | "financial" | "notes";

const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tone = (t: OpTone) => (t === "neutral" ? "neutral" : t);
const hhmmss = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export interface GatewayFichaProps {
  data: FichaData | undefined;
  loading: boolean;
  error?: unknown;
  onRetry?: () => void;
  tab: FichaTab;
  onTab: (t: FichaTab) => void;
  /** Conteúdo das abas que leem a conta (KYB, MED, tarifas…), vindo da ficha antiga do seller. */
  section?: ReactNode;
  /** Ações: só aparecem com conta (`data.userId`). */
  frozen?: boolean;
  busy?: boolean;
  onImpersonate?: () => void;
  onBlock?: () => void;
  onAntifraud?: () => void;
  onAllTransactions?: () => void;
}

/** Ficha da gateway cliente: identidade, ações, abas, números de 30 dias, risco, operações e KYB. */
export function GatewayFicha({ data, loading, error, onRetry, tab, onTab, section, frozen, busy, onImpersonate, onBlock, onAntifraud, onAllTransactions }: GatewayFichaProps) {
  if (error && !data) return <ErrorState title="Não foi possível abrir a ficha desta gateway." text={friendlyError(error, "Confira a conexão e tente de novo.")} onRetry={onRetry} />;
  if (loading || !data) {
    return <div className="gf" aria-busy aria-label="Carregando a ficha"><Skeleton height={190} /><div className="gf-stats">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={130} />)}</div><Skeleton height={360} /></div>;
  }
  const d = data;
  const live = Boolean(d.userId);
  const tabs: Array<{ id: FichaTab; label: string; count?: number; warn?: boolean }> = [
    { id: "resumo", label: "Resumo" },
    { id: "info", label: "KYB e documentos", count: d.counts.kyb, warn: true },
    { id: "subaccounts", label: "Subcontas", count: d.counts.subaccounts },
    { id: "overview", label: "Movimento" },
    { id: "disputes", label: "MED", count: d.counts.med, warn: true },
    { id: "fees", label: "Limites e tarifas" },
    { id: "pix", label: "Chaves Pix" },
    { id: "financial", label: "Saldo e saques" },
    { id: "notes", label: "Notas e histórico", count: d.counts.notes },
  ];
  const copy = (text: string) => { void navigator.clipboard?.writeText(text).then(() => toast.success("Copiado.")).catch(() => toast.error("Não deu para copiar.")); };
  const max30 = Math.max(...d.daily.in, ...d.daily.out);
  const sumIn = d.daily.in.reduce((a, b) => a + b, 0), sumOut = d.daily.out.reduce((a, b) => a + b, 0);
  const n = d.daily.labels.length;
  const dlabels: Array<[number, string, boolean?]> = d.daily.labels.map((l, i) => [i, l, i === n - 1] as [number, string, boolean?]).filter(([i]) => i === n - 1 || (i % 5 === 0 && n - 1 - i > 2));
  const usedPct = d.limit ? Math.round((d.limit.used / d.limit.total) * 100) : 0;

  return (
    <div className="gf">
      <section className="cn-card gf-head" aria-label={`Ficha de ${d.legalName}`}>
        <div className="gf-top">
          <span className="gf-av" aria-hidden>{initialsOf(d.shortName)}</span>
          <div className="gf-id">
            <h2>{d.legalName} <StatusChip tone={tone(d.status.tone)}>{d.status.label}</StatusChip></h2>
            <p>{d.idLine}</p>
          </div>
          <div className="gf-acts">
            {live ? (
              <>
                <button type="button" className="gf-btn" data-pri onClick={onImpersonate} disabled={busy}><LogIn aria-hidden />Entrar como cliente</button>
                <button type="button" className="gf-btn" onClick={() => onTab("fees")}><Gauge aria-hidden />Ajustar limites</button>
                <button type="button" className="gf-btn" onClick={() => onTab("fees")}><Percent aria-hidden />Ajustar tarifas</button>
                <button type="button" className="gf-btn" data-dg={!frozen || undefined} onClick={onBlock}>{frozen ? <Unlock aria-hidden /> : <Lock aria-hidden />}{frozen ? "Desbloquear" : "Bloquear"}</button>
              </>
            ) : (
              <StatusChip tone="neutral">Exemplo do vitrine, sem conta</StatusChip>
            )}
          </div>
        </div>
        <dl className="gf-facts">
          {d.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>
                {f.initials && <span className="gf-mini" aria-hidden>{f.initials}</span>}
                {f.dot && <i className="gf-dot" data-tone={f.dot} aria-hidden />}
                {f.value}
                {f.copy && <button type="button" className="gf-cp" aria-label={`Copiar ${f.label}`} onClick={() => copy(f.copy!)}><Copy aria-hidden /></button>}
              </dd>
            </div>
          ))}
        </dl>
        <nav className="gf-tabs" aria-label="Partes da ficha">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} className="gf-tab" onClick={() => onTab(t.id)}
              disabled={!live && t.id !== "resumo" && t.id !== "subaccounts"}>
              {t.label}{t.count ? <em data-warn={t.warn || undefined}>{t.count.toLocaleString("pt-BR")}</em> : null}
            </button>
          ))}
        </nav>
      </section>

      {tab === "subaccounts" ? (
        d.companyId ? <SubaccountsAdmin companyId={d.companyId} embedded />
          : <NotYetCard icon={opIcon("users")} lead="Esta conta ainda não tem empresa na Sub. As subcontas que a gateway abrir para os clientes dela aparecem aqui depois que o cadastro da empresa for enviado." points={["Saldo, situação e KYC de cada subconta", "Bloquear e liberar com motivo e senha", "MED por subconta"]} />
      ) : tab !== "resumo" ? (
        <div className="gf-section">{section}</div>
      ) : (
        <>
          <div className="gf-stats">
            <section className="cn-card gf-stat">
              <span className="oc-lbl"><TileIcon icon={Wallet} size="sm" />Saldo em conta</span>
              <strong>{d.stats.balance.value === null ? "—" : <Amount value={d.stats.balance.value} flat className="gf-stat-v" />}</strong>
              <em>{d.stats.balance.note}</em>
            </section>
            <section className="cn-card gf-stat">
              <span className="oc-lbl"><TileIcon icon={ArrowLeftRight} tone="neutral" size="sm" />Volume em 30 dias</span>
              <strong><Amount value={d.stats.volume30.value} flat className="gf-stat-v" /></strong>
              <em>{d.stats.volume30.delta !== null && <span className="oc-up" data-dir={d.stats.volume30.delta < 0 ? "down" : undefined}>{d.stats.volume30.delta > 0 ? "+" : ""}{d.stats.volume30.delta.toLocaleString("pt-BR")}%</span>}{d.stats.volume30.note}</em>
            </section>
            <section className="cn-card gf-stat">
              <span className="oc-lbl"><TileIcon icon={ShieldAlert} tone="ok" size="sm" />Taxa de MED em 30 dias</span>
              <strong>{d.stats.medRate.value === null ? "—" : `${d.stats.medRate.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`}</strong>
              <em>{d.stats.medRate.note}</em>
              {d.stats.medRate.cap && d.stats.medRate.value !== null && (
                <Bar value={(d.stats.medRate.value / d.stats.medRate.cap) * 100} tone={d.stats.medRate.value > d.stats.medRate.cap ? "bad" : "ok"} label="Taxa de MED contra o teto do contrato" />
              )}
            </section>
            <section className="cn-card gf-stat">
              <span className="oc-lbl"><TileIcon icon={CircleDollarSign} tone="neutral" size="sm" />Receita que ela gera</span>
              <strong>{d.stats.revenue.value === null ? "—" : <Amount value={d.stats.revenue.value} flat className="gf-stat-v" />}</strong>
              <em>{d.stats.revenue.note}</em>
            </section>
          </div>

          <div className="oc-grid oc-mt">
            <section className="cn-card oc-pad oc-c8" aria-labelledby="gf-ch">
              <div className="oc-chhd">
                <div><h3 id="gf-ch">Volume diário</h3><p>Últimos 30 dias, em reais</p></div>
                <div className="oc-lg"><span><i />Entradas</span><b>{shortMoney(sumIn)}</b></div>
                <div className="oc-lg" data-o><span><i />Saídas</span><b>{shortMoney(sumOut)}</b></div>
                <span className="oc-chip">30 dias</span>
              </div>
              {max30 > 0
                ? <OpChart className="oc-chart" a={d.daily.in} b={d.daily.out} slots={n} labels={dlabels} fmt={axisMoney} w={760} h={306} aria={`Entradas e saídas de ${d.shortName} nos últimos 30 dias`} />
                : <p className="oc-empty">Nenhuma cobrança paga nem saque nos últimos 30 dias.</p>}
            </section>

            <section className="cn-card oc-pad oc-c4" aria-labelledby="gf-al">
              <div className="oc-hd"><h3 id="gf-al">Alertas de risco</h3>{d.alerts.length > 0 && <span className="oc-cnt" data-tone="bad">{d.alerts.length}</span>}
                <div className="oc-r"><button type="button" className="oc-lk" onClick={onAntifraud}>Antifraude</button></div></div>
              {d.alerts.length === 0 ? <p className="oc-empty">Nenhum alerta para esta gateway agora.</p> : (
                <div className="oc-list">
                  {d.alerts.map((a) => (
                    <button type="button" key={a.title} className="oc-li" onClick={() => a.to && live && onTab(a.to as FichaTab)} disabled={!a.to || !live}>
                      <TileIcon icon={opIcon(a.icon)} tone={tone(a.tone)} size="sm" />
                      <div><strong>{a.title}</strong><small>{a.sub}</small></div>
                      {a.to && live && <ChevronRight aria-hidden className="gf-chev" />}
                    </button>
                  ))}
                </div>
              )}
              {d.limit ? (
                <div className="gf-lim">
                  <div><span>{d.limit.label}</span><b>{usedPct}% usado</b></div>
                  <Bar value={usedPct} tone={usedPct >= 90 ? "bad" : usedPct >= 70 ? "warn" : undefined} label={d.limit.label} />
                  <div><span>R$ {brl(d.limit.used)}</span><span>de R$ {brl(d.limit.total)}</span></div>
                </div>
              ) : (
                <div className="gf-lim"><div><span>Limite diário de saída</span><b>Em implantação</b></div><p>O limite por dia ainda não existe no servidor. O limite por venda fica em Limites e tarifas.</p></div>
              )}
            </section>

            <section className="cn-card oc-c8 oc-tbl" aria-labelledby="gf-op">
              <div className="oc-tbhd"><h3 id="gf-op">Últimas operações</h3><p>{d.opsNote}</p><span className="oc-r" />
                {onAllTransactions && <button type="button" className="oc-lk" onClick={onAllTransactions}>Ver transações</button>}</div>
              {d.ops.length === 0 ? <p className="oc-empty oc-empty--pad">Nenhuma operação nos últimos 30 dias.</p> : (
                <table data-table="wide">
                  <thead><tr><th>Operação</th><th className="oc-h">Referência</th><th className="oc-h">Status</th><th className="oc-h">Hora</th><th>Valor (R$)</th></tr></thead>
                  <tbody>
                    {d.ops.map((o) => (
                      <tr key={o.id}>
                        <td><div className="oc-who"><span className="gf-dir" data-dir={o.dir} aria-hidden>{o.dir === "in" ? <ArrowDownLeft /> : <ArrowUpRight />}</span><div><strong>{o.title}</strong><small>{o.sub}</small><small className="gf-st-m" data-tone={o.tone}>{o.status}</small></div></div></td>
                        <td className="oc-h gf-ref">{o.ref}</td>
                        <td className="oc-h"><StatusChip tone={tone(o.tone)}>{o.status}</StatusChip></td>
                        <td className="oc-h">{hhmmss(o.at)}</td>
                        <td className={cn("oc-val", o.amount > 0 && "gf-in")}>{o.amount > 0 ? "+ " : "− "}{brl(Math.abs(o.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="cn-card oc-pad oc-c4" aria-labelledby="gf-kyb">
              <div className="oc-hd"><h3 id="gf-kyb">Documentos do KYB</h3>{live && <div className="oc-r"><button type="button" className="oc-lk" onClick={() => onTab("info")}>Abrir KYB</button></div>}</div>
              {d.docs ? (
                <>
                  <p className="gf-sub">{d.docs.note}</p>
                  <div className="gf-docs">
                    {d.docs.items.map((x) => (
                      <div key={x.title} className="gf-doc">
                        <TileIcon icon={opIcon(x.icon)} tone={x.tone === "ok" ? "neutral" : tone(x.tone)} size="sm" />
                        <div><strong>{x.title}</strong><small>{x.sub}</small></div>
                        <StatusChip tone={tone(x.tone)}>{x.status}</StatusChip>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="gf-sub gf-sub--gap">Os documentos só abrem na análise, e cada abertura fica registrada na auditoria. Use Abrir KYB para ver os arquivos e a decisão.</p>
              )}
              {d.note && (
                <div className="gf-note"><StickyNote aria-hidden /><span><b>{d.note.who}:</b> {d.note.text}</span></div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
