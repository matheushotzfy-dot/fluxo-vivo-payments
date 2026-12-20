import { useId, useState, type CSSProperties } from "react";
import { Avatar, Icon, IconChip, Money, Switch } from "@/components/kit";
import { CHAPTERS, SALE, splitSale } from "./siteData";
import { ExampleTag, Facts, SectionHead } from "./Facts";

/**
 * Uma venda de R$ 297,00 aberta em partes, com a conta de verdade (a mesma regra do servidor: tudo sobre o líquido).
 * Os interruptores tiram e põem coprodutor e afiliado; as barras e os valores acompanham.
 */
export function SplitSection() {
  const [partner, setPartner] = useState(true);
  const [affiliate, setAffiliate] = useState(false);
  const ids = useId();
  const s = splitSale(partner, affiliate);
  const pct = (v: number) => `${((v / s.price) * 100).toFixed(2)}%`;

  const parts = [
    { key: "fee", name: "Taxa da CoinPag", sub: "por venda aprovada", value: s.fee, tone: "slate" as const, show: true },
    { key: "partner", name: "Coprodutor", sub: `${SALE.partnerPct}% do líquido`, value: s.partner, tone: "sky" as const, show: partner },
    { key: "affiliate", name: "Afiliado", sub: `${SALE.affiliatePct}% do líquido`, value: s.affiliate, tone: "amber" as const, show: affiliate },
    { key: "seller", name: "Você", sub: "produtor", value: s.seller, tone: "blue" as const, show: true },
  ];

  return (
    <section id="divisao" className="ld-sec ld-split" aria-labelledby="ld-split-title">
      <div className="ld-split-card">
        <div className="ld-split-copy">
          <SectionHead id="ld-split-title" title={CHAPTERS.split.title} lead={CHAPTERS.split.lead} />
          <div className="ld-split-toggles">
            <label className="ld-toggle-row" htmlFor={`${ids}-p`}>
              <Avatar name="Rafael Lima" shape="soft" tone="sky" />
              <span><b>Venda com coprodutor</b><small>{SALE.partnerPct}% do valor líquido</small></span>
              <Switch id={`${ids}-p`} checked={partner} onCheckedChange={setPartner} aria-label="Venda com coprodutor" />
            </label>
            <label className="ld-toggle-row" htmlFor={`${ids}-a`}>
              <Avatar name="Júlia Prado" shape="soft" tone="amber" />
              <span><b>Venda com afiliado</b><small>{SALE.affiliatePct}% do valor líquido, pelo link dele</small></span>
              <Switch id={`${ids}-a`} checked={affiliate} onCheckedChange={setAffiliate} aria-label="Venda com afiliado" />
            </label>
          </div>
          <Facts items={CHAPTERS.split.facts} label="Regras da divisão" />
        </div>

        <div className="ld-split-sale" aria-label="Exemplo de uma venda por Pix" aria-live="polite">
          <div className="ld-split-top">
            <IconChip tone="teal"><Icon name="pix" /></IconChip>
            <div><b>{SALE.product}</b><small>Pix aprovado, {SALE.buyer}</small></div>
            <ExampleTag />
          </div>
          <div className="ld-split-paid">
            <small>O comprador pagou</small>
            <Money size="xl" value={s.price} />
          </div>

          <div className="ld-split-bar" aria-hidden>
            {parts.map((p) => (
              <i key={p.key} data-tone={p.tone} data-on={p.show || undefined} style={{ "--w": p.show ? pct(p.value) : "0%" } as CSSProperties} />
            ))}
          </div>

          <ul className="ld-split-list">
            {parts.filter((p) => p.show).map((p) => (
              <li key={p.key} data-tone={p.tone}>
                <i aria-hidden />
                <span><b>{p.name}</b><small>{p.sub}</small></span>
                <Money size={p.key === "seller" ? "lg" : "md"} value={p.value} tone={p.key === "fee" ? "muted" : "default"} />
              </li>
            ))}
          </ul>
          <p className="ld-split-sum">
            <span>Líquido da venda</span><Money size="sm" value={s.net} />
          </p>
        </div>
      </div>
    </section>
  );
}
