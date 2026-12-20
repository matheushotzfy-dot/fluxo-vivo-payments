import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Gift } from "lucide-react";
import { useEffect, useState } from "react";
import { formatBRL } from "../pricing";
import { loadOffer, type PostPurchaseOffer as Offer } from "../postPurchase";

const REDIRECT_SECONDS = 6;
type Stage = "up" | "down" | "closed";
const stageKey = (tx: string) => `vp-ck-offer:${tx}`;
function readStage(tx: string): Stage {
  try { const v = window.localStorage.getItem(stageKey(tx)); return v === "down" || v === "closed" ? v : "up"; } catch { return "up"; }
}

/**
 * Oferta mostrada depois do pagamento aprovado. Recusar o upsell mostra o downsell (se o vendedor configurou);
 * recusar de novo some com a oferta. Tipo "page": avisa para onde vai, conta alguns segundos e leva o comprador,
 * que pode ficar na página. Sem contador de escassez: o único número na tela é o preço.
 */
export function PostPurchaseOffer({ transactionId }: { transactionId: string }) {
  const query = useQuery({ queryKey: ["post-purchase-offer", transactionId], queryFn: () => loadOffer(transactionId), staleTime: Infinity, retry: false, refetchOnWindowFocus: false });
  // A recusa fica guardada por venda: voltar ao /obrigado não reinicia o redirecionamento.
  const [stage, setStageState] = useState<Stage>(() => readStage(transactionId));
  const setStage = (next: Stage) => {
    setStageState(next);
    try { window.localStorage.setItem(stageKey(transactionId), next); } catch { /* só nesta tela */ }
  };
  const offer = query.data ?? null;
  if (!offer || stage === "closed") return null;
  if (stage === "down") {
    if (!offer.downsell) return null;
    return (
      <OfferCard
        tag="Última oferta" title={offer.name ? `${offer.name} por menos` : "Uma condição melhor para você"}
        text="Antes de sair: a mesma oferta com um preço menor." price={offer.downsell.price} before={offer.price}
        url={offer.downsell.url} host={offer.downsell.host} accept="Quero com este preço" onDecline={() => setStage("closed")}
      />
    );
  }
  const decline = () => setStage(offer.downsell ? "down" : "closed");
  if (offer.type === "page") return <RedirectCard offer={offer} onStay={decline} />;
  return (
    <OfferCard
      tag="Oferta para quem acabou de comprar" title={offer.name ?? "Oferta complementar"}
      text="Combina com o que você acabou de comprar. Abre em outra página, e a sua compra já está garantida."
      price={offer.price} discount={offer.discount}
      url={offer.url} host={offer.host} accept="Quero aproveitar" onDecline={decline}
    />
  );
}

function OfferCard(props: { tag: string; title: string; text: string; price: number | null; before?: number | null; discount?: number | null; url: string; host: string; accept: string; onDecline: () => void }) {
  const { tag, title, text, price, before, discount, url, host, accept, onDecline } = props;
  return (
    <section className="ck-offer" aria-label="Oferta depois da compra">
      <p className="ck-offer-tag"><Gift size={15} aria-hidden="true" /> {tag}</p>
      <h2 className="ck-offer-title">{title}</h2>
      <p className="ck-offer-text">{text}</p>
      {price !== null && (
        <p className="ck-offer-price ck-num">
          {before && before > price ? <s>{formatBRL(before)}</s> : null}
          <strong>{formatBRL(price)}</strong>
          {discount ? <span className="ck-offer-off">{discount}% de desconto</span> : null}
        </p>
      )}
      <a className="ck-btn" data-primary="true" data-wide="true" href={url} target="_blank" rel="noopener noreferrer">{accept} <ArrowUpRight size={16} aria-hidden="true" /></a>
      <p className="ck-offer-host">Abre em {host}</p>
      <button type="button" className="ck-link-btn ck-offer-no" onClick={onDecline}>Não, obrigado</button>
    </section>
  );
}

function RedirectCard({ offer, onStay }: { offer: Offer; onStay: () => void }) {
  const [left, setLeft] = useState(REDIRECT_SECONDS);
  useEffect(() => {
    if (left <= 0) { window.location.assign(offer.url); return; }
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left, offer.url]);
  return (
    <section className="ck-offer" aria-label="Oferta depois da compra">
      <p className="ck-offer-tag"><Gift size={15} aria-hidden="true" /> O vendedor preparou uma oferta</p>
      <h2 className="ck-offer-title">{offer.name ?? "Uma oferta para você"}</h2>
      <p className="ck-offer-text" role="status">Sua compra já está garantida. Em {left > 0 ? `${left} s` : "instantes"} você vai para {offer.host}.</p>
      <a className="ck-btn" data-primary="true" data-wide="true" href={offer.url}>Ver a oferta agora <ArrowUpRight size={16} aria-hidden="true" /></a>
      <button type="button" className="ck-link-btn ck-offer-no" onClick={onStay}>Ficar nesta página</button>
    </section>
  );
}
