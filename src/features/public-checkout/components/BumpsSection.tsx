import { Check, Gift } from "lucide-react";
import { formatBRL } from "../pricing";
import type { CheckoutBump } from "../types";
import { SectionHead } from "./CustomerSection";
import { ProductCover } from "./ProductCover";

/**
 * Ofertas do pedido (order bump). Cada uma é um cartão inteiro clicável: a faixa de cima diz o que o toque faz
 * ("Sim, quero adicionar" / "Adicionado ao pedido") e mostra o preço que entra no total.
 */
export function BumpsSection({ bumps, selected, onToggle }: { bumps: CheckoutBump[]; selected: Set<string>; onToggle: (id: string) => void }) {
  if (bumps.length === 0) return null;
  return (
    <section className="ck-card ck-card-bumps" aria-labelledby="ck-h-bumps">
      <SectionHead id="ck-h-bumps" icon={<Gift size={19} />} title="Leve junto" sub="Opcional. Um toque adiciona ao mesmo pagamento." />
      <div className="ck-bumps">
        {bumps.map((bump) => {
          const checked = selected.has(bump.id);
          return (
            <label key={bump.id} className="ck-bump" data-checked={checked}>
              <input type="checkbox" checked={checked} onChange={() => onToggle(bump.id)} aria-label={`${bump.name}, mais ${formatBRL(bump.price)}`} />
              <span className="ck-bump-top" aria-hidden="true">
                <span className="ck-mark"><Check size={14} strokeWidth={3.2} /></span>
                <span className="ck-bump-call">{checked ? "Adicionado ao pedido" : "Sim, quero adicionar"}</span>
                <span className="ck-bump-price ck-num">+ {formatBRL(bump.price)}</span>
              </span>
              <span className="ck-bump-body" aria-hidden="true">
                <ProductCover src={bump.imageUrl} name={bump.name} className="ck-bump-cover" />
                <span className="ck-bump-text">
                  <span className="ck-bump-name">{bump.name}</span>
                  {bump.description && <span className="ck-bump-desc">{bump.description}</span>}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}
