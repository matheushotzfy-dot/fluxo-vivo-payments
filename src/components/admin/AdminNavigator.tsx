import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, IconChip, Kbd, SearchInput, type ChipTone } from "@/components/kit";
import { searchSections, type NavSection } from "@/pages/admin/adminNav";
import { useDebouncedValue } from "@/features/admin-antifraud/antifraudModel";
import { SELLER_SEARCH_MIN, parseSellers } from "@/components/admin/sellerSearch";

/**
 * "Ir para uma tela": a busca de telas do admin (Ctrl K, pílula do topo) e, no celular, o "Mais" da barra de baixo.
 * Sem texto mostra todas as seções com as telas em pílulas; com texto, a lista do que achou (Enter abre a primeira).
 * A busca ignora acento e caixa (`searchSections`). Quem pode abrir cada tela já vem filtrado em `sections`.
 */
export interface AdminNavigatorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: NavSection[];
  activeTab: string;
  onOpen: (tabId: string) => void;
  /** Ícone e cor de cada seção (os mesmos da ilha). */
  sectionLook: (sectionId: string) => { icon: ReactNode; tone: ChipTone };
  /** Contagem ao lado de uma tela (saques esperando). */
  countFor?: (tabId: string) => number;
  /** Pé da folha (no celular: sair). */
  foot?: ReactNode;
  /** Com isto, a busca também procura gateways clientes por nome ou e-mail (`admin_search_sellers`) e abre a ficha. */
  onOpenGateway?: (userId: string) => void;
}

export function AdminNavigator({ open, onOpenChange, sections, activeTab, onOpen, sectionLook, countFor, foot, onOpenGateway }: AdminNavigatorProps) {
  const [query, setQuery] = useState("");
  const term = useDebouncedValue(query.trim());
  const gq = useQuery({
    queryKey: ["admin-nav-gateways", term], enabled: open && Boolean(onOpenGateway) && term.length >= SELLER_SEARCH_MIN, staleTime: 30_000, retry: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_search_sellers" as never, { _query: term } as never);
      if (error) throw error;
      return parseSellers(data).slice(0, 6);
    },
  });
  const gateways = term.length >= SELLER_SEARCH_MIN && query.trim() ? gq.data ?? [] : [];
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) { setQuery(""); return; }
    const id = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [open]);

  const filtered = useMemo(() => searchSections(sections, query), [sections, query]);
  const hits = useMemo(() => (query.trim() ? filtered.flatMap((s) => s.items.map((i) => ({ ...i, section: s }))) : []), [filtered, query]);

  const go = (tabId: string) => { onOpen(tabId); onOpenChange(false); };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title="Ir para uma tela" description="Todas as telas do painel da operação, por seção, e as gateways clientes por nome ou e-mail. Enter abre a primeira." className="adx-nav-dialog">
      <div className="adx-navsearch">
        <SearchInput ref={inputRef} label="Buscar tela ou gateway" placeholder="Tela ou gateway (ex.: MED, conciliação, Zentro)" value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const first = hits[0] ?? null;
              if (first) go(first.id);
              else if (gateways[0] && onOpenGateway) { onOpenGateway(gateways[0].user_id); onOpenChange(false); }
            }
          }} />
        <span className="adx-navsearch-kbd" aria-hidden><Kbd>Enter</Kbd></span>
      </div>

      {gateways.length > 0 && onOpenGateway && (
        <ul className="adx-nav-hits" aria-label="Gateways clientes encontradas">
          {gateways.map((g) => (
            <li key={g.user_id}>
              <button type="button" className="adx-nav-hit" onClick={() => { onOpenGateway(g.user_id); onOpenChange(false); }}>
                <IconChip tone="blue" size="sm"><Building2 /></IconChip>
                <span className="adx-nav-hit-text"><b>{g.name}</b><small>{g.email ? `Gateway cliente, ${g.email}` : "Gateway cliente"}</small></span>
                <ArrowRight className="adx-nav-hit-go" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {query.trim() ? (
        hits.length === 0 ? (gateways.length > 0 ? null : (
          <p className="adx-nav-none">{gq.isFetching ? "Procurando…" : `Nada com “${query.trim()}”. Tente o nome de uma tela, como “MED” ou “conciliação”, ou o nome ou e-mail de uma gateway.`}</p>
        )) : (
          <ul className="adx-nav-hits" aria-label="Telas encontradas">
            {hits.slice(0, 12).map((hit, i) => {
              const look = sectionLook(hit.section.id);
              const n = countFor?.(hit.id) ?? 0;
              return (
                <li key={hit.id}>
                  <button type="button" className="adx-nav-hit" data-first={i === 0 || undefined} aria-current={hit.id === activeTab ? "page" : undefined} onClick={() => go(hit.id)}>
                    <IconChip tone={look.tone} size="sm"><hit.icon /></IconChip>
                    <span className="adx-nav-hit-text"><b>{hit.label}</b><small>{hit.section.label}</small></span>
                    {n > 0 && <span className="cn-count">{n}</span>}
                    <ArrowRight className="adx-nav-hit-go" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <div className="adx-nav-groups">
          {filtered.map((section) => {
            const look = sectionLook(section.id);
            return (
              <section key={section.id} className="adx-nav-group" aria-label={section.label}>
                <h3><IconChip tone={look.tone} size="sm">{look.icon}</IconChip>{section.label}<small>{section.items.length}</small></h3>
                <div className="adx-nav-pills">
                  {section.items.map((item) => {
                    const n = countFor?.(item.id) ?? 0;
                    return (
                      <button key={item.id} type="button" className="adx-nav-pill" aria-current={item.id === activeTab ? "page" : undefined} onClick={() => go(item.id)}>
                        {item.label}
                        {n > 0 && <span className="cn-count">{n}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {foot && <div className="adx-nav-foot">{foot}</div>}
    </Dialog>
  );
}
