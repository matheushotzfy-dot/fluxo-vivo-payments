import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Field, Input, Spinner } from "@/components/kit";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { brl } from "@/features/admin-finance/types";
import { friendlyError } from "@/lib/friendlyError";
import { SALE_SEARCH_MIN, dateLabel, methodLabel, parseSales, remainingOf, saleBlockedForDispute, saleBlockedForRefund, shortId, type SaleHit } from "./disputesModel";
import "./disputes.css";

/** Venda escolhida: um cartão com os dados e "Trocar". */
export function SaleSummary({ sale, onClear }: { sale: SaleHit; onClear?: () => void }) {
  const who = sale.customer_name || sale.customer_email || "Comprador sem nome";
  return (
    <div className="dsp-pick">
      <Avatar shape="soft" name={who} />
      <div className="dsp-pick-main">
        <p className="dsp-pick-who">{who}</p>
        {sale.customer_name && sale.customer_email && <p>{sale.customer_email}</p>}
        <p>{sale.product_name || "Produto"}, {sale.seller_name || "Gateway"}</p>
        <p><b className="cn-num">{brl(sale.amount)}</b> no {methodLabel(sale.payment_method)}, {dateLabel(sale.created_at)}, venda {shortId(sale.id)}</p>
        {sale.refunded_amount > 0 && <p>Já reembolsado: {brl(sale.refunded_amount)}. Ainda pode: {brl(remainingOf(sale))}.</p>}
      </div>
      {onClear && <Button size="sm" variant="soft" onClick={onClear}>Trocar</Button>}
    </div>
  );
}

/** Busca a venda por e-mail ou nome do comprador, CPF/CNPJ ou ID — no lugar de pedir o ID colado na mão. */
export function SalePicker({ value, onChange, mode }: { value: SaleHit | null; onChange: (sale: SaleHit | null) => void; mode: "dispute" | "refund" }) {
  const [term, setTerm] = useState("");
  const debounced = useDebouncedValue(term.trim());
  const ready = debounced.length >= SALE_SEARCH_MIN;

  const q = useQuery({
    queryKey: ["admin-sale-search", debounced],
    enabled: ready && !value,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_search_sales" as never, { _query: debounced } as never);
      if (error) throw error;
      return parseSales(data);
    },
  });

  if (value) return <div className="cn-field"><span className="cn-label">Venda</span><SaleSummary sale={value} onClear={() => { onChange(null); setTerm(""); }} /></div>;

  const blockedOf = mode === "refund" ? saleBlockedForRefund : saleBlockedForDispute;
  const hits = q.data ?? [];
  return (
    <div className="dsp-picker">
      <Field label="Venda" hint={!ready ? `Digite pelo menos ${SALE_SEARCH_MIN} caracteres. Só vendas pagas de verdade aparecem.` : undefined}>
        {(c) => <Input {...c} prefix={<Search aria-hidden size={16} />} autoComplete="off" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="E-mail ou nome do comprador, CPF ou ID da venda" />}
      </Field>
      <div aria-live="polite" className="dsp-picker-state">
        {ready && q.isFetching && <p className="dsp-picker-note"><Spinner label="Procurando" /> Procurando…</p>}
        {ready && q.isError && !q.isFetching && (
          <p role="alert" className="cn-error">
            {friendlyError(q.error, "Não foi possível buscar as vendas.")} <button type="button" className="cn-link" onClick={() => void q.refetch()}>Tentar de novo</button>
          </p>
        )}
        {ready && !q.isFetching && !q.isError && q.data && hits.length === 0 && <p className="cn-hint">Nenhuma venda encontrada para “{debounced}”.</p>}
      </div>
      {hits.length > 0 && (
        <ul className="dsp-hits">
          {hits.map((s) => {
            const blocked = blockedOf(s);
            const who = s.customer_name || s.customer_email || "Comprador sem nome";
            return (
              <li key={s.id}>
                <button type="button" disabled={!!blocked} onClick={() => onChange(s)} className="dsp-hit">
                  <Avatar shape="soft" size="sm" name={who} />
                  <span className="dsp-hit-main">
                    <span className="dsp-hit-top"><span className="dsp-hit-who">{who}</span><b className="cn-num">{brl(s.amount)}</b></span>
                    <span className="dsp-hit-sub">{s.customer_email}, {s.product_name || "Produto"}, {s.seller_name || "Gateway"}</span>
                    <span className="dsp-hit-sub">{methodLabel(s.payment_method)}, {dateLabel(s.created_at)}, venda {shortId(s.id)}</span>
                    {blocked && <span className="dsp-hit-blocked">{blocked}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
