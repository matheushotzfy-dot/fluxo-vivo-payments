import { useEffect, useState } from "react";
import { Crown } from "lucide-react";
import { LiveBadge, Money, ProgressTrack } from "@/components/kit";
import { Face } from "./Face";
import {
  countdownTarget, elapsedFraction, formatRaceDate, ordinal, racePhase, spokenTime, timeParts,
  type Leader, type Race, type RacePhase,
} from "./raceMeta";

/** Relógio da temporada: anda sozinho a cada segundo, sem renderizar a página inteira. */
function Clock({ race }: { race: Race }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const target = countdownTarget(race, now);
  if (target === null) return null;
  const ms = Math.max(0, target - now);
  const t = timeParts(ms);
  const upcoming = racePhase(race, now) === "upcoming";
  const cells: Array<[string, number]> = [["dias", t.d], ["horas", t.h], ["min", t.m], ["seg", t.s]];
  return (
    <div className="rc-clock" role="timer" aria-label={`${upcoming ? "Começa em" : "Termina em"} ${spokenTime(ms)}`}>
      <p className="rc-clock-k">{upcoming ? "Começa em" : "Termina em"}</p>
      <div className="rc-clock-cells" aria-hidden>
        {cells.map(([k, v]) => (
          <span key={k}><b>{String(v).padStart(2, "0")}</b><small>{k}</small></span>
        ))}
      </div>
    </div>
  );
}

function Step({ l, mine, hidden }: { l: Leader; mine: boolean; hidden: boolean }) {
  const first = l.rank_position === 1;
  return (
    <li className="rc-pod" data-rank={l.rank_position} data-me={mine || undefined}>
      <span className="rc-pod-face">
        {first && <span className="rc-crown" aria-hidden><Crown /></span>}
        <Face name={l.seller_name} src={l.seller_avatar} size="lg" />
      </span>
      <span className="rc-pod-name">{l.seller_name}</span>
      <Money size={first ? "md" : "sm"} cents={l.revenue_cents} hidden={mine && hidden} />
      {mine && <span className="rc-me">Você</span>}
      <span className="rc-pod-bar"><b aria-label={`${ordinal(l.rank_position)} lugar`}>{l.rank_position}º</b></span>
    </li>
  );
}

export function Podium({ leaders, userId, hidden }: { leaders: Leader[]; userId: string | null | undefined; hidden: boolean }) {
  const by = (n: number) => leaders.find((l) => l.rank_position === n);
  const order = [by(2), by(1), by(3)].filter(Boolean) as Leader[];
  return (
    <ol className="rc-podium" aria-label="Os três primeiros colocados">
      {order.map((l) => <Step key={`${l.rank_position}-${l.seller_name}`} l={l} mine={!!userId && l.seller_id === userId} hidden={hidden} />)}
    </ol>
  );
}

const PHASE_LABEL: Record<RacePhase, string> = { live: "Ao vivo", ended: "Encerrada", upcoming: "Começa em breve" };

/** Cena da temporada: nome, relógio, tempo percorrido e o pódio. */
export function Arena({ race, phase, leaders, userId, hidden, logo, participants }: {
  race: Race; phase: RacePhase; leaders: Leader[]; userId: string | null | undefined; hidden: boolean; logo?: string | null; participants: number;
}) {
  const elapsed = elapsedFraction(race, Date.now()) * 100;
  const empty = leaders.length === 0;
  return (
    <section className="rc-hero" aria-labelledby="corrida-titulo">
      <svg className="rc-hero-deco" viewBox="0 0 1000 420" preserveAspectRatio="xMidYMax slice" aria-hidden>
        <g fill="none" stroke="#fff">
          <path d="M-40 400 C 220 300, 420 380, 1040 250" strokeOpacity=".10" strokeWidth="1.5" />
          <path d="M-40 430 C 260 330, 520 410, 1040 300" strokeOpacity=".07" strokeWidth="1.5" />
        </g>
      </svg>
      <div className="rc-hero-top">
        <div className="rc-hero-id">
          {phase === "live" ? <LiveBadge /> : <span className="cn-glasschip" data-phase={phase}><i aria-hidden />{PHASE_LABEL[phase]}</span>}
          <div className="rc-hero-title">
            {logo && <img src={logo} alt="" className="rc-logo" />}
            <h2 id="corrida-titulo">{race.title}</h2>
          </div>
          {race.description && <p className="rc-hero-desc">{race.description}</p>}
        </div>
        {phase === "ended" ? (
          <div className="rc-clock">
            <p className="rc-clock-k">Temporada encerrada</p>
            <p className="rc-ended">{formatRaceDate(race.ends_at, "long")}</p>
            <p className="rc-clock-k">{participants === 0 ? "Ninguém pontuou nesta temporada." : `${participants} ${participants === 1 ? "participante" : "participantes"} no ranking final.`}</p>
          </div>
        ) : (
          <Clock race={race} />
        )}
      </div>

      <div className="rc-season">
        <ProgressTrack thin value={elapsed} label="Tempo percorrido da temporada" />
        <div className="rc-season-dates">
          <span>{formatRaceDate(race.starts_at, "time")}</span>
          <span>{formatRaceDate(race.ends_at, "time")}</span>
        </div>
      </div>

      {empty ? (
        <div className="rc-empty">
          <p className="rc-empty-t">O pódio ainda está vazio</p>
          <p className="rc-empty-s">
            {phase === "ended" ? "A temporada terminou sem vendas registradas." : phase === "upcoming" ? "O pódio aparece quando a temporada começar e as primeiras vendas forem aprovadas." : "O pódio aparece assim que as primeiras vendas aprovadas entrarem na temporada."}
          </p>
        </div>
      ) : (
        <Podium leaders={leaders} userId={userId} hidden={hidden} />
      )}
    </section>
  );
}
