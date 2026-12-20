import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Dialog, IconChip, Kbd, SearchInput, type ChipTone } from "@/components/kit";
import { searchSections, type NavSection } from "@/pages/admin/adminNav";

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
  /** Pé da folha (no celular: tema e sair). */
  foot?: ReactNode;
}

export function AdminNavigator({ open, onOpenChange, sections, activeTab, onOpen, sectionLook, countFor, foot }: AdminNavigatorProps) {
  const [query, setQuery] = useState("");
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
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title="Ir para uma tela" description="Todas as telas do admin, por seção. Digite para filtrar; Enter abre a primeira." className="adx-nav-dialog">
      <div className="adx-navsearch">
        <SearchInput ref={inputRef} label="Buscar tela do painel" placeholder="Buscar tela (ex.: saques, cupons, erros)" value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const first = hits[0] ?? null;
              if (first) go(first.id);
            }
          }} />
        <span className="adx-navsearch-kbd" aria-hidden><Kbd>Enter</Kbd></span>
      </div>

      {query.trim() ? (
        hits.length === 0 ? (
          <p className="adx-nav-none">Nenhuma tela com “{query.trim()}”. Tente outra palavra, como “saques” ou “sellers”.</p>
        ) : (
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
