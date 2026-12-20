import { useQuery } from "@tanstack/react-query";
import { CalendarX2, Link2, Link2Off, Lock, TicketX } from "lucide-react";
import { useEffect } from "react";
import { Seo } from "@/components/Seo";
import { supabase } from "@/integrations/supabase/client";
import { CheckoutFoot, CheckoutShell } from "./components/CheckoutShell";
import { Price } from "./components/Price";
import { ProductCover } from "./components/ProductCover";
import { LoadErrorScreen, ResultCard, UnavailableNotice } from "./components/Screens";
import { loadPaymentLink, type PublicPaymentLink } from "./loadPaymentLink";
import { formatBRL } from "./pricing";
import { safeCheckoutSlug } from "./slug";
import { readJson, writeJson } from "./storage";

const PAYMENT_LINK_QUERY_KEY = "public-payment-link";

/** O contador de cliques do vendedor soma uma vez por visita, não a cada recarga da página. */
function useCountClickOnce(slug: string | null, enabled: boolean) {
  useEffect(() => {
    if (!slug || !enabled) return;
    const key = `vp-pl-click:${slug}`;
    if (readJson("session", key)) return;
    writeJson("session", key, 1);
    void supabase.rpc("increment_payment_link_clicks", { _slug: slug }).then(() => null, () => null);
  }, [slug, enabled]);
}

function ClosedState({ icon, title, text }: { icon: "missing" | "expired" | "exhausted"; title: string; text: string }) {
  const Icon = icon === "expired" ? CalendarX2 : icon === "exhausted" ? TicketX : Link2Off;
  return (
    <CheckoutShell mode="gray">
      <ResultCard icon={<Icon size={30} aria-hidden="true" />} title={title} text={text} />
    </CheckoutShell>
  );
}

function Skeleton() {
  return (
    <CheckoutShell mode="gray">
      <div className="ck-page ck-page-narrow" role="status" aria-label="Carregando o link de pagamento">
        <div className="ck-stack">
          <div className="ck-hero"><span className="ck-cover ck-skel ck-hero-cover" /><div className="ck-hero-text"><div className="ck-skel" style={{ height: 12, width: 110, marginBottom: 12 }} /><div className="ck-skel" style={{ height: 26, width: "70%" }} /></div></div>
          <div className="ck-order"><div className="ck-order-scene ck-skel-scene" /><div className="ck-order-body"><div className="ck-skel" style={{ height: 56 }} /></div></div>
        </div>
      </div>
    </CheckoutShell>
  );
}

export function methodsText(link: Pick<PublicPaymentLink, "acceptPix" | "acceptCard">): string {
  if (link.acceptPix && link.acceptCard) return "Aceita Pix ou cartão de crédito";
  if (link.acceptCard) return "Aceita cartão de crédito";
  if (link.acceptPix) return "Aceita Pix";
  return "Nenhuma forma de pagamento liberada";
}

function LinkView({ link }: { link: PublicPaymentLink }) {
  const remaining = link.maxUses !== null ? Math.max(link.maxUses - link.currentUses, 0) : null;
  return (
    <CheckoutShell mode="gray">
      <Seo title={`${link.title} · Pagar`} description={link.description ?? `Cobrança de ${formatBRL(link.amount)}`} path={`/pl/${link.slug}`} noindex image={/^https:\/\//i.test(link.coverUrl ?? "") ? link.coverUrl : undefined} />
      <main className="ck-page ck-page-narrow">
        <div className="ck-stack">
          <header className="ck-hero" data-wrap>
            <ProductCover src={link.coverUrl} name={link.title} className="ck-hero-cover" />
            <div className="ck-hero-text">
              <p className="ck-hero-eyebrow"><Link2 size={13} aria-hidden="true" /> Link de pagamento</p>
              <h1 className="ck-title">{link.title}</h1>
            </div>
            {link.description && <p className="ck-hero-desc">{link.description}</p>}
          </header>

          <UnavailableNotice text="Este link ainda não está recebendo pagamentos. Nada será cobrado. Fale com quem enviou o link." />

          <div className="ck-order">
            <div className="ck-order-scene">
              <div className="ck-total">
                <span className="ck-total-label">Total</span>
                <Price value={link.amount} size="xl" className="ck-total-value" />
              </div>
              <p className="ck-total-sub">{methodsText(link)}{remaining !== null ? ` · ${remaining} ${remaining === 1 ? "vaga" : "vagas"}` : ""}</p>
            </div>
            <div className="ck-order-body">
              <button type="button" className="ck-cta" disabled aria-describedby="pl-cta-help"><Lock size={18} aria-hidden="true" />Pagamento indisponível</button>
              <p id="pl-cta-help" className="ck-cta-help">Quando o pagamento estiver ativo, este link passa a funcionar sozinho.</p>
              <p className="ck-secure"><Lock size={13} aria-hidden="true" /> Conexão criptografada (HTTPS)</p>
            </div>
          </div>
        </div>
        <CheckoutFoot />
      </main>
    </CheckoutShell>
  );
}

export function PaymentLinkPage({ slug }: { slug: string | undefined }) {
  const safeSlug = safeCheckoutSlug(slug);
  const query = useQuery({
    queryKey: [PAYMENT_LINK_QUERY_KEY, safeSlug],
    queryFn: () => (safeSlug ? loadPaymentLink(safeSlug) : Promise.resolve({ kind: "missing" as const })),
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  useCountClickOnce(safeSlug, query.data?.kind === "ready");

  if (query.isPending) return <Skeleton />;
  if (query.isError) return <LoadErrorScreen title="Não foi possível abrir o link" onRetry={() => void query.refetch()} />;
  const result = query.data;
  if (result.kind === "ready") return <LinkView link={result.link} />;
  if (result.kind === "blocked") return <ClosedState icon="missing" title="Este link está indisponível" text="Não é possível pagar por este link agora. Fale com quem enviou." />;
  if (result.kind === "expired") return <ClosedState icon="expired" title="Este link venceu" text="O prazo para pagar por este link acabou. Peça um novo link a quem enviou." />;
  if (result.kind === "exhausted") return <ClosedState icon="exhausted" title="Este link esgotou" text="O limite de pagamentos por este link foi atingido. Peça um novo link a quem enviou." />;
  return <ClosedState icon="missing" title="Link não encontrado" text="Este link de pagamento não existe ou foi desativado pelo vendedor." />;
}
