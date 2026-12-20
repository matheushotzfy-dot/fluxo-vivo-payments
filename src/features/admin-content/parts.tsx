import { useRef, useState, type ReactNode } from "react";
import { Spinner, ErrorState, StatusTag, toneOf, type Tone as KitTone } from "@/components/kit";
import { safeNavigationUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";
import "./content.css";

/** Tons antigos das abas (success/warning/…) para os do kit (ok/warn/…). */
export type LegacyTone = "success" | "warning" | "info" | "neutral" | "destructive";
const KIT: Record<LegacyTone, KitTone> = { success: "ok", warning: "warn", info: "info", neutral: "neutral", destructive: "bad" };
export const kitTone = (t: LegacyTone | string): KitTone => KIT[t as LegacyTone] ?? "neutral";

/** Etiqueta de estado com o tom antigo das regras de cada aba. */
export const Tag = ({ tone, children, live }: { tone: LegacyTone | string; children: ReactNode; live?: boolean }) => (
  <StatusTag tone={kitTone(tone)} live={live}>{children}</StatusTag>
);

const initials = (name: string) => {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toUpperCase();
};

/** Capa: a imagem do produto ou, sem ela (ou se falhar), a cor do nome com as iniciais. */
export function Cover({ url, name, className, dim, icon }: { url?: string | null; name: string; className?: string; dim?: boolean; icon?: ReactNode }) {
  const [broken, setBroken] = useState(false);
  const safe = url ? safeNavigationUrl(url) : null;
  return (
    <span className={cn("ac-cover", className)} data-tone={toneOf(name || "?")} data-dim={dim || undefined}>
      {safe && !broken
        ? <img src={safe} alt={`Capa de ${name}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : icon ?? <span aria-hidden>{initials(name)}</span>}
    </span>
  );
}

/** Guarda o último valor não nulo, para o popup não ficar vazio durante a animação de fechar. */
export function useLast<T>(value: T | null): T | null {
  const last = useRef<T | null>(value);
  if (value) last.current = value;
  return value ?? last.current;
}

/** Bloco do raio-X: título, apoio à direita e o conteúdo. */
export function XSection({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("ac-x-sec", className)}>
      <div className="ac-x-sec-h"><h3>{title}</h3>{aside && <span>{aside}</span>}</div>
      {children}
    </section>
  );
}

export interface Fig { label: string; value: ReactNode; sub?: ReactNode; tone?: "ok" | "warn" | "bad" }

/** Números pequenos do raio-X, cada um num poço com o ponto de cor. */
export function Figs({ items, cols = 3 }: { items: Fig[]; cols?: 2 | 3 | 4 }) {
  return (
    <div className="ac-figs" data-cols={cols}>
      {items.map((f) => (
        <div key={f.label} className="ac-fig" data-tone={f.tone}>
          <p className="ac-fig-l"><i aria-hidden />{f.label}</p>
          <p className="ac-fig-v">{f.value}</p>
          {f.sub && <p className="ac-fig-s">{f.sub}</p>}
        </div>
      ))}
    </div>
  );
}

export interface Row { key: string; lead?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode }

/** Lista de linhas dentro de um poço (vendas recentes, links, cobranças). */
export function Rows({ items, empty }: { items: Row[]; empty?: ReactNode }) {
  if (items.length === 0) return <div className="ac-well"><p className="ac-empty-line">{empty}</p></div>;
  return (
    <div className="ac-well ac-well--tight">
      <ul className="ac-rows">
        {items.map((r) => (
          <li key={r.key}>
            <div className="ac-rows-main">{r.lead}<div><b>{r.title}</b>{r.sub && <small>{r.sub}</small>}</div></div>
            {r.end && <div className="ac-rows-end">{r.end}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface TimelineItem { id: string; title: ReactNode; when: ReactNode; text?: ReactNode }

/** Histórico em linha do tempo: o mais novo em cima, com o ponto cheio. */
export function Timeline({ items, empty }: { items: TimelineItem[]; empty: string }) {
  if (items.length === 0) return <div className="ac-well"><p className="ac-empty-line">{empty}</p></div>;
  return (
    <div className="ac-well">
      <ol className="ac-tl">
        {items.map((h) => <li key={h.id}><b>{h.title}</b><small>{h.when}</small>{h.text && <p>{h.text}</p>}</li>)}
      </ol>
    </div>
  );
}

/** Pessoa dona do item (seller, afiliado, indicador): avatar, nome, e-mail e, à direita, um dado curto. */
export function Who({ avatar, name, sub, endLabel, endValue, plain }: { avatar: ReactNode; name: ReactNode; sub?: ReactNode; endLabel?: string; endValue?: ReactNode; /** Dado da direita em texto normal (sem a fonte de código). */ plain?: boolean }) {
  return (
    <div className="ac-x-who">
      {avatar}
      <div><b>{name}</b>{sub && <span>{sub}</span>}</div>
      {endValue && <em data-plain={plain || undefined}>{endLabel}<strong>{endValue}</strong></em>}
    </div>
  );
}

/** Carregando ou falhou, dentro do raio-X. */
export function XState({ loading, error, what, onRetry, retrying }: { loading: boolean; error: string | null; what: string; onRetry: () => void; retrying?: boolean }) {
  if (loading) return <div className="grid place-items-center py-14"><Spinner label={`Carregando ${what}`} /></div>;
  if (error !== null) return <ErrorState title={`Não foi possível carregar ${what}.`} text={error} onRetry={onRetry} retrying={retrying} />;
  return null;
}

/** "há 3 dias", "há 5 h": quanto tempo algo está esperando. */
export function waited(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const ms = now - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "agora";
  const h = Math.floor(ms / 36e5);
  if (h < 1) return "há menos de 1 h";
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

export const int = (n: number | null | undefined) => (n ?? 0).toLocaleString("pt-BR");
export const plural = (n: number, one: string, many: string) => `${int(n)} ${n === 1 ? one : many}`;
