import { useEffect, useState } from "react";
import { Hourglass, Infinity as InfinityIcon, ShieldOff } from "lucide-react";
import { KEY_EXPIRING_DAYS, keyLife, type ApiKeyRow, type KeyState } from "./intMeta";

const R = 25;
const C = 2 * Math.PI * R;

/**
 * O anel é a vida da chave: começa cheio no dia em que ela nasce e vai esvaziando até a data de validade.
 * No meio fica o número de dias que faltam. Verde enquanto há tempo, âmbar nos últimos dias, vermelho quando vence.
 * Revogada e pausada perdem a cor: não autenticam, então a validade deixa de ser o que importa.
 */
export function KeyRing({ k, state, now }: { k: ApiKeyRow; state: KeyState; now?: number }) {
  const { fraction, days } = keyLife(k, now);
  const dead = state === "revoked";
  const soon = state === "active" && days !== null && days <= KEY_EXPIRING_DAYS;
  const tone = state === "expired" ? "bad" : dead || state === "paused" ? "off" : soon ? "warn" : "ok";
  const arc = dead || state === "expired" ? 0 : fraction;

  // O arco se desenha uma vez, quando a lista aparece; com movimento reduzido ele já nasce no lugar.
  const [on, setOn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id); }, []);
  const gid = `kr-${k.id}`;

  return (
    <span className="ky-ring" data-tone={tone} role="img" aria-label={label(state, days)}>
      <svg viewBox="0 0 64 64" aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            {tone === "warn" ? <><stop offset="0" stopColor="#FFD27A" /><stop offset="1" stopColor="#FFB020" /></>
              : <><stop offset="0" stopColor="#57C7FF" /><stop offset="1" stopColor="#1B5BFF" /></>}
          </linearGradient>
        </defs>
        <circle className="ky-ring-track" cx="32" cy="32" r={R} fill="none" strokeWidth="6" />
        {arc > 0 && (
          <circle cx="32" cy="32" r={R} fill="none" stroke={tone === "off" ? "currentColor" : `url(#${gid})`} strokeWidth="6" strokeLinecap="round"
            strokeDasharray={`${on ? Math.max(arc * C, 1) : 0} ${C}`} className="ky-ring-arc" />
        )}
      </svg>
      <span className="ky-ring-mid">
        {state === "revoked" ? <ShieldOff aria-hidden />
          : state === "expired" ? <Hourglass aria-hidden />
          : days === null ? <InfinityIcon aria-hidden />
          : <><b>{days > 99 ? "99+" : days}</b><small>{days === 1 ? "dia" : "dias"}</small></>}
      </span>
    </span>
  );
}

function label(state: KeyState, days: number | null): string {
  if (state === "revoked") return "Chave revogada";
  if (state === "expired") return "Chave expirada";
  if (days === null) return "Chave sem validade";
  return `Faltam ${days} ${days === 1 ? "dia" : "dias"} para a chave expirar`;
}
