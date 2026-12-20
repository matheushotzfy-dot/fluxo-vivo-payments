import { useMemo, useState } from "react";
import { Check, Layers } from "lucide-react";
import { SearchInput, formatBRL } from "@/components/kit";
import { cn } from "@/lib/utils";
import "./integrations.css";

export interface ProductOption { id: string; name: string; image?: string | null; price?: number | null; paused?: boolean }

const brl = (v: number) => formatBRL(v);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Miniatura do produto: a capa quando existe, senão a inicial num quadrado. */
export function ProductThumb({ product, className }: { product: Pick<ProductOption, "name" | "image">; className?: string }) {
  return (
    <span aria-hidden className={cn("cx-thumb", className)}>
      {product.image ? <img src={product.image} alt="" loading="lazy" decoding="async" /> : product.name.trim().charAt(0).toUpperCase() || "P"}
    </span>
  );
}

/**
 * Escolha de produto em lista: "Todos os produtos" primeiro, depois um por linha com capa, nome e preço.
 * Substitui a caixa de seleção comum, em que só aparecia o nome e era fácil errar entre produtos parecidos.
 * `value` é o id do produto ou "all".
 */
export function ProductPicker({ value, onChange, products, taken, label = "Produto", allHint = "Vale também para os que você criar depois.", allowAll = true, takenLabel = "Já tem conexão" }: {
  value: string;
  onChange: (value: string) => void;
  products: ProductOption[];
  /** Ids que já têm outra conexão ativa deste app ("all" quando há uma que cobre todos). */
  taken?: Set<string>;
  label?: string;
  allHint?: string;
  /** Sem a opção "Todos os produtos" (quando a escolha precisa ser de um produto só). */
  allowAll?: boolean;
  takenLabel?: string;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const needle = norm(q.trim());
    return needle ? products.filter((p) => norm(p.name).includes(needle)) : products;
  }, [products, q]);
  const searchable = products.length > 5;

  return (
    <div className="cx-picker">
      {searchable && (
        <SearchInput label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      )}
      <div role="radiogroup" aria-label={label} className="cx-list">
        {!q.trim() && allowAll && (
          <button type="button" role="radio" aria-checked={value === "all"} onClick={() => onChange("all")} className="cx-row">
            <span aria-hidden className="cx-thumb cx-thumb-all"><Layers aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="cx-row-name">Todos os produtos</span>
              <span className="cx-row-sub">{allHint}</span>
            </span>
            <span aria-hidden className="cx-radio"><Check strokeWidth={3} /></span>
          </button>
        )}
        {list.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={value === p.id} onClick={() => onChange(p.id)} className="cx-row">
            <ProductThumb product={p} />
            <span className="min-w-0 flex-1">
              <span className="cx-row-name">{p.name}</span>
              <span className="cx-row-sub">
                {p.price != null ? brl(p.price) : "Produto"}
                {p.paused && <span className="cx-tag">Pausado</span>}
                {taken?.has(p.id) && <span className="cx-tag cx-tag-warn">{takenLabel}</span>}
              </span>
            </span>
            <span aria-hidden className="cx-radio"><Check strokeWidth={3} /></span>
          </button>
        ))}
        {list.length === 0 && (
          <p className="cx-none">
            {products.length === 0 ? (allowAll ? "Você ainda não tem produto. A conexão vale para todos os que criar." : "Nenhum produto disponível.") : "Nenhum produto com esse nome."}
          </p>
        )}
      </div>
    </div>
  );
}
