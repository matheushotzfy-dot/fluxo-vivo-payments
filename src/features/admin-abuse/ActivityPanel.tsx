import { CapsuleBars, EmptyState, MixBar } from "@/components/kit";
import { PanelCard } from "@/features/admin-antifraud/parts";
import { endpointLabel, eventLabel, hourLabel, lastLabel, peakOf, share, type HourBucket, type Overview } from "./abuseModel";

const events = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "evento" : "eventos"}`;

/** Barras em cápsula por hora (horário de Brasília), as mesmas do gráfico de faturamento. A hora mais movimentada sai em marinho. */
function HourlyChart({ hourly }: { hourly: HourBucket[] }) {
  const peak = peakOf(hourly);
  const first = hourly[0]; const lastB = hourly[hourly.length - 1];
  return (
    <figure className="abu-chart">
      <figcaption>
        {peak ? <>Hora mais movimentada: <b>{events(peak.count)}</b> em {hourLabel(peak.bucket)}.</> : "Sem eventos nesta janela."}
      </figcaption>
      <CapsuleBars label={`Eventos por hora, de ${first ? hourLabel(first.bucket) : "—"} até ${lastB ? hourLabel(lastB.bucket) : "—"}`}
        data={hourly.map((h) => ({ label: hourLabel(h.bucket), value: h.count }))}
        formatValue={events} labelEvery={Math.max(1, Math.ceil(hourly.length / 6))} height={190} />
    </figure>
  );
}

const TONES = ["navy", "coral", "amber", "teal", "sky"] as const;

function Split({ title, rows, total }: { title: string; rows: { key: string; label: string; count: number }[]; total: number }) {
  return (
    <div className="abu-col">
      <h3 className="cn-h3">{title}</h3>
      <MixBar label={title} parts={rows.map((r, i) => ({ key: `${r.key}-${i}`, label: r.label, value: r.count, tone: TONES[i % TONES.length] }))} />
      <ul className="abu-rows">
        {rows.map((r, i) => (
          <li key={`${r.key}-${i}`} data-tone={TONES[i % TONES.length]}>
            <span className="abu-name">{r.label}</span>
            <span className="abu-n">{r.count.toLocaleString("pt-BR")} <span>({share(r.count, total)}%)</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ActivityPanel({ o, hours }: { o: Overview; hours: number }) {
  return (
    <PanelCard title="Atividade" className="abu-activity"
      description={`Tentativas de login com erro ${lastLabel(hours)}, contadas pelo banco inteiro. Só o login de vendedores e alunos registra aqui: o login do painel admin, a recuperação de senha e o cadastro têm limites próprios e não aparecem nesta tela.`}>
      {o.total === 0 ? (
        <EmptyState className="afr-state" title="Nenhuma tentativa com erro" text="Quando alguém errar a senha no login de vendedores ou alunos, aparece aqui." />
      ) : (
        <div className="abu-body">
          <HourlyChart hourly={o.hourly} />
          <div className="abu-split">
            <Split title="O que aconteceu" total={o.total} rows={o.by_type.map((t) => ({ key: t.event_type, label: eventLabel(t.event_type), count: t.count }))} />
            <Split title="Onde aconteceu" total={o.total} rows={o.by_endpoint.map((t) => ({ key: t.endpoint, label: endpointLabel(t.endpoint), count: t.count }))} />
          </div>
        </div>
      )}
    </PanelCard>
  );
}
