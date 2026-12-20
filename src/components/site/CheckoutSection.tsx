import { useState } from "react";
import { Checkbox, CnRoot, Icon, Money, Segmented } from "@/components/kit";
import { CHAPTERS, SALE } from "./siteData";
import { ExampleTag, Facts, SectionHead } from "./Facts";

type Method = "pix" | "card" | "boleto";
type Theme = "claro" | "cinza" | "escuro";

const METHODS: { value: Method; label: string }[] = [
  { value: "pix", label: "Pix" },
  { value: "card", label: "Cartão" },
  { value: "boleto", label: "Boleto" },
];

const PAY_LABEL: Record<Method, string> = { pix: "Pagar com Pix", card: "Pagar com cartão", boleto: "Gerar boleto" };
const METHOD_NOTE: Record<Method, string> = {
  pix: "O QR Code e o copia e cola aparecem na própria página.",
  card: "Parcelado em até 12x, com as parcelas escolhidas na página.",
  boleto: "O boleto abre numa nova aba para pagar no banco ou no app.",
};
const THEMES: { value: Theme; label: string }[] = [
  { value: "claro", label: "Tema claro" },
  { value: "cinza", label: "Tema cinza" },
  { value: "escuro", label: "Tema escuro" },
];

/** O checkout desenhado: forma de pagamento, oferta adicional e tema mudam a página na hora. Exemplo, não cobra nada. */
export function CheckoutSection() {
  const [method, setMethod] = useState<Method>("pix");
  const [bump, setBump] = useState(true);
  const [theme, setTheme] = useState<Theme>("claro");
  const total = SALE.price + (bump ? SALE.bump.price : 0);

  return (
    <section id="checkout" className="ld-sec ld-ck" aria-labelledby="ld-ck-title">
      <div className="ld-ck-copy">
        <SectionHead id="ld-ck-title" title={CHAPTERS.checkout.title} lead={CHAPTERS.checkout.lead} />
        <Facts items={CHAPTERS.checkout.facts} label="Regras do checkout" />
      </div>

      <div className="ld-ck-demo">
        <div className="ld-ck-tools">
          <span className="ld-ck-tools-l">Experimente</span>
          <div role="group" aria-label="Tema do checkout" className="ld-swatches">
            {THEMES.map((t) => (
              <button key={t.value} type="button" aria-pressed={theme === t.value} aria-label={t.label} data-swatch={t.value} onClick={() => setTheme(t.value)} />
            ))}
          </div>
          <ExampleTag />
        </div>

        <CnRoot as="article" area="site" theme={theme === "escuro" ? "dark" : "light"} className="ld-ckp" data-theme={theme} aria-label="Exemplo de página de pagamento">
          <header className="ld-ckp-banner">
            <span className="ld-ckp-art" aria-hidden><Icon name="chart" size={26} /></span>
            <div>
              <h3>{SALE.product}</h3>
              <p>Curso online com área de membros</p>
            </div>
            <span className="ld-ckp-timer" aria-hidden><Icon name="calendar" size={15} />Oferta termina em 14:59</span>
          </header>

          <div className="ld-ckp-body">
            <div className="ld-ckp-row">
              <span>Forma de pagamento</span>
              <Segmented label="Forma de pagamento" value={method} onChange={(v) => setMethod(v as Method)} items={METHODS} />
            </div>
            <p className="ld-ckp-note" aria-live="polite"><Icon name={method === "card" ? "card" : method === "boleto" ? "boleto" : "pix"} size={17} />{METHOD_NOTE[method]}</p>

            <div className="ld-ckp-bump" data-on={bump || undefined}>
              <Checkbox checked={bump} onCheckedChange={(v) => setBump(v === true)} aria-label={`Levar também ${SALE.bump.name}`} />
              <div>
                <b>Leve também: {SALE.bump.name}</b>
                <small>Oferta adicional marcada pelo comprador na página</small>
              </div>
              <Money size="md" value={SALE.bump.price} />
            </div>

            <div className="ld-ckp-total">
              <span>Total</span>
              <Money size="xl" value={total} />
            </div>
            <div className="ld-ckp-pay" aria-hidden>{PAY_LABEL[method]}</div>
            <p className="ld-ckp-foot"><Icon name="shield" size={15} />Garantia de 7 dias</p>
          </div>
        </CnRoot>
      </div>
    </section>
  );
}
