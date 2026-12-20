import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Input, Spinner } from "@/components/kit";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { SELLER_SEARCH_MIN, parseSellers, type SellerHit } from "@/features/admin-referrals/referralsModel";
import { friendlyError } from "@/lib/friendlyError";
import "./admin-kit.css";

/** Escolhe um seller por nome ou e-mail. A busca roda no servidor (`admin_search_sellers`), nunca numa lista carregada. Estilo em `admin-kit.css` (`adk-`). */
export function AdminSellerPicker({ id, value, onChange, error, label = "Seller" }: { id: string; value: SellerHit | null; onChange: (s: SellerHit | null) => void; error?: string | null; label?: string }) {
  const [term, setTerm] = useState("");
  const debounced = useDebouncedValue(term.trim());
  const ready = debounced.length >= SELLER_SEARCH_MIN;
  const sq = useQuery({
    queryKey: ["admin-seller-search", debounced],
    enabled: ready && !value,
    queryFn: async () => {
      const { data, error: e } = await supabase.rpc("admin_search_sellers" as never, { _query: debounced } as never);
      if (e) throw e;
      return parseSellers(data);
    },
  });
  const hits = sq.data ?? [];

  if (value) {
    return (
      <div className="cn-field">
        <p className="cn-label">{label}</p>
        <div className="adk-picked" data-chosen>
          <Avatar name={value.name} shape="soft" />
          <div className="min-w-0"><b>{value.name}</b>{value.email && <small>{value.email}</small>}</div>
          <Button size="sm" variant="ghost" onClick={() => { onChange(null); setTerm(""); }}>Trocar</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="cn-field">
      <label className="cn-label" htmlFor={id}>{label}</label>
      <Input id={id} prefix={<Search />} autoComplete="off" value={term} onChange={(e) => setTerm(e.target.value)}
        placeholder="Nome ou e-mail do seller" aria-describedby={`${id}-msg`} aria-invalid={error ? true : undefined} />
      <div id={`${id}-msg`} aria-live="polite">
        {!ready && !error && <p className="cn-hint">Digite pelo menos {SELLER_SEARCH_MIN} letras.</p>}
        {ready && sq.isFetching && <p className="cn-hint adk-searching"><Spinner label="Procurando" /> Procurando…</p>}
        {ready && sq.isError && !sq.isFetching && (
          <p role="alert" className="cn-error">
            {friendlyError(sq.error, "Não foi possível buscar os sellers.")} <button type="button" className="cn-link" onClick={() => void sq.refetch()}>Tentar de novo</button>
          </p>
        )}
        {ready && !sq.isFetching && !sq.isError && sq.data && hits.length === 0 && <p className="cn-hint">Nenhuma conta encontrada para “{debounced}”.</p>}
        {error && <p role="alert" className="cn-error">{error}</p>}
      </div>
      {hits.length > 0 && (
        <ul className="adk-hits">
          {hits.map((s) => (
            <li key={s.user_id}>
              <button type="button" onClick={() => onChange(s)} className="adk-hit">
                <Avatar name={s.name} shape="soft" size="sm" />
                <span className="min-w-0"><b>{s.name}</b>{s.email && <small>{s.email}</small>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
