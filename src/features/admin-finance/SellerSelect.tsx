import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Avatar, SearchInput, Spinner, useCnAttrs } from "@/components/kit";
import { cn } from "@/lib/utils";

interface SellerSelectProps {
  profiles: Tables<"profiles">[];
  value: string;
  onChange: (userId: string) => void;
  allowAll?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

interface Option { user_id: string; name: string; email: string | null }

/**
 * Escolha de seller em pílula (visual do kit): busca por nome ou e-mail. Primeiro nos perfis que o painel já carregou;
 * com duas letras ou mais pergunta também ao servidor (`admin_search_sellers`), para achar quem não está na lista carregada.
 */
export function SellerSelect({ profiles, value, onChange, allowAll, id, className, ...aria }: SellerSelectProps) {
  const attrs = useCnAttrs();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [picked, setPicked] = useState<Option | null>(null);
  useEffect(() => { const t = window.setTimeout(() => setDebounced(q.trim()), 250); return () => window.clearTimeout(t); }, [q]);
  useEffect(() => { if (!open) setQ(""); }, [open]);

  const local = useMemo<Option[]>(() => {
    const s = q.trim().toLowerCase();
    return profiles
      .filter((p) => !s || p.full_name?.toLowerCase().includes(s) || p.email?.toLowerCase().includes(s))
      .slice(0, 60)
      .map((p) => ({ user_id: p.user_id, name: p.full_name || p.email || `Conta ${p.user_id.slice(0, 8)}`, email: p.email }));
  }, [profiles, q]);

  const remote = useQuery({
    queryKey: ["seller-select-search", debounced],
    enabled: open && debounced.length >= 2,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_search_sellers" as never, { _query: debounced } as never);
      if (error) throw error;
      return (Array.isArray(data) ? data : []).map((s: Record<string, unknown>) => ({ user_id: String(s.user_id ?? ""), name: String(s.name ?? "") || "Gateway sem nome", email: (s.email as string) ?? null })).filter((s) => s.user_id) as Option[];
    },
  });

  const options = useMemo(() => {
    const seen = new Set(local.map((o) => o.user_id));
    return [...local, ...(remote.data ?? []).filter((o) => !seen.has(o.user_id))];
  }, [local, remote.data]);

  const current = useMemo(() => {
    if (!value) return null;
    const p = profiles.find((x) => x.user_id === value);
    if (p) return { user_id: p.user_id, name: p.full_name || p.email || `Conta ${p.user_id.slice(0, 8)}`, email: p.email };
    return picked?.user_id === value ? picked : { user_id: value, name: `Conta ${value.slice(0, 8)}`, email: null };
  }, [value, profiles, picked]);

  const choose = (o: Option | null) => { setPicked(o); onChange(o?.user_id ?? ""); setOpen(false); };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger id={id} type="button" className={cn("cn-select afn-seller", className)} {...aria}>
        <span className="flex min-w-0 items-center gap-2 truncate">
          {current ? <><Avatar shape="soft" size="sm" name={current.name} /><span className="truncate">{current.name}</span></> : <span className="text-[rgb(var(--cn-ink-3))]">{allowAll ? "Todas as gateways" : "Selecione uma gateway"}</span>}
        </span>
        <ChevronDown aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content {...attrs} className="cn-menu afn-seller-menu" sideOffset={8} collisionPadding={12} align="start"
          style={{ minWidth: "var(--radix-popover-trigger-width)", maxHeight: "min(420px, var(--radix-popover-content-available-height))" }}>
          <SearchInput label="Buscar gateway por nome ou e-mail" size="sm" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <div role="listbox" aria-label="Gateways" className="mt-1.5 flex flex-col">
            {allowAll && (
              <button type="button" role="option" aria-selected={!value} className="cn-menu-item" onClick={() => choose(null)}>
                <span className="flex-1 text-left">Todas as gateways</span>{!value && <Check aria-hidden />}
              </button>
            )}
            {options.map((o) => (
              <button key={o.user_id} type="button" role="option" aria-selected={o.user_id === value} className="cn-menu-item" onClick={() => choose(o)}>
                <Avatar shape="soft" size="sm" name={o.name} />
                <span className="min-w-0 flex-1 text-left">
                  <span className="block truncate">{o.name}</span>
                  {o.email && <span className="block truncate text-[11.5px] font-medium text-[rgb(var(--cn-ink-3))]">{o.email}</span>}
                </span>
                {o.user_id === value && <Check aria-hidden />}
              </button>
            ))}
            {remote.isFetching && <span className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-[rgb(var(--cn-ink-3))]"><Spinner label="Buscando" /> Buscando no servidor…</span>}
            {!remote.isFetching && options.length === 0 && <p className="px-3 py-3 text-[12.5px] text-[rgb(var(--cn-ink-3))]">{q.trim().length < 2 ? "Digite pelo menos duas letras." : "Nenhuma gateway com esse nome ou e-mail."}</p>}
            {remote.isError && <p className="px-3 py-2 text-[12px] text-[rgb(var(--cn-warn))]">A busca no servidor falhou; mostrando só os perfis já carregados.</p>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
