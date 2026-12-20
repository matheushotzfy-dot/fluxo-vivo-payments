import type { CSSProperties, ReactNode } from "react";
import { CalendarDays, Copy } from "lucide-react";
import { Meter, Money, StatusTag } from "@/components/kit";
import { STATE_META, expiryNote, type Coupon, type CouponState } from "./couponMeta";
import { toTone } from "./Thumb";

export interface CouponTicketProps {
  coupon: Pick<Coupon, "code" | "discount_type" | "discount_value" | "max_uses" | "current_uses" | "expires_at" | "apply_to_bumps" | "total_discount_amount" | "admin_hold_at" | "admin_hold_reason">;
  state: CouponState;
  productName: string;
  /** Vendido com este cupom (vendas pagas), quando a conta foi feita. */
  sold?: number | null;
  /** Prévia do popup: sem botões, valores de exemplo. */
  preview?: boolean;
  onCopyCode?: () => void;
  menu?: ReactNode;
  busy?: boolean;
  now?: number;
  style?: CSSProperties;
  className?: string;
}

const pctLabel = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** O desconto escrito no canhoto: "25%" ou "R$ 50". */
export function TicketOff({ type, value }: { type: string; value: number }) {
  if (type === "percentage") return <span className="mk-tk-off">{pctLabel(value)}<sub>%</sub></span>;
  const [int, dec] = value.toFixed(2).split(".");
  return <span className="mk-tk-off" data-fixed><small>R$</small>{Number(int).toLocaleString("pt-BR")}{dec !== "00" && <sub>,{dec}</sub>}</span>;
}

/**
 * Cupom desenhado como um tíquete: canhoto colorido com o desconto (a cor diz a situação) e,
 * depois do picote, o código grande em mono, onde vale, o uso e a validade.
 */
export function CouponTicket({ coupon: c, state, productName, sold, preview, onCopyCode, menu, busy, now = Date.now(), style, className }: CouponTicketProps) {
  const meta = STATE_META[state];
  const ex = c.expires_at ? expiryNote(c as Coupon, now) : { text: "Sem prazo", sub: undefined, soon: false, past: false };
  const pct = c.max_uses ? Math.min(100, (c.current_uses / c.max_uses) * 100) : 0;
  const used = c.current_uses.toLocaleString("pt-BR");
  const code = c.code || "SEUCODIGO";

  return (
    <article className={["mk-tk", className].filter(Boolean).join(" ")} data-state={state} data-busy={busy || undefined} data-preview={preview || undefined} style={style} aria-label={preview ? "Prévia do cupom" : `Cupom ${c.code}`}>
      <div className="mk-tk-in">
        <div className="mk-tk-stub">
          <TicketOff type={c.discount_type} value={Number(c.discount_value) || 0} />
          <span className="mk-tk-kind">{c.discount_type === "percentage" ? "de desconto" : "a menos"}</span>
          <span className="mk-tk-mark" aria-hidden><i /><i /><i /><i /></span>
        </div>

        <div className="mk-tk-body">
          <div className="mk-tk-top">
            {onCopyCode ? (
              <button type="button" className="mk-tk-code" onClick={onCopyCode} title="Copiar o código" aria-label={`Copiar o código ${c.code}`}>
                <span>{code}</span><Copy aria-hidden />
              </button>
            ) : (
              <span className="mk-tk-code" data-static data-empty={!c.code || undefined}><span>{code}</span></span>
            )}
            {menu && <span className="mk-tk-menu">{menu}</span>}
          </div>

          <p className="mk-tk-where">
            <span>{productName}</span>
            {c.apply_to_bumps && <em>e order bumps</em>}
          </p>

          <div className="mk-tk-use">
            <div className="mk-tk-use-h">
              <span><b>{used}</b>{c.max_uses ? ` de ${c.max_uses.toLocaleString("pt-BR")}` : c.current_uses === 1 ? " resgate" : " resgates"}</span>
              {!preview && (
                <span className="mk-tk-sold">
                  {sold && sold > 0 ? <><Money value={sold} /> vendidos</> : Number(c.total_discount_amount) > 0 ? <><Money value={Number(c.total_discount_amount)} /> em desconto</> : "Nenhuma venda ainda"}
                </span>
              )}
            </div>
            {c.max_uses
              ? <Meter value={pct} tone={state === "exhausted" || pct >= 80 ? "warn" : undefined} label={`${Math.round(pct)}% do limite usado`} />
              : <span className="mk-tk-free">Sem limite de resgates</span>}
          </div>

          <div className="mk-tk-foot">
            <span className="mk-tk-date" data-soon={ex.soon || undefined} data-past={ex.past || undefined}>
              <CalendarDays aria-hidden />
              {c.expires_at ? <>Até {ex.text}{ex.sub && <small>{ex.sub}</small>}</> : ex.text}
            </span>
            <StatusTag tone={toTone(meta.tone)} size="sm">{meta.label}</StatusTag>
          </div>

          {state === "held" && (
            <p className="mk-tk-held">
              A equipe pausou este cupom{c.admin_hold_reason ? `: ${c.admin_hold_reason}` : ""}. Fale com o suporte para liberar.
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
