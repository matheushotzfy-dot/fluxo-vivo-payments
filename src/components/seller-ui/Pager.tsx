import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useScopeAttrs } from "./scope";

/** Paginação enxuta: resumo à esquerda, páginas num trilho de pílula à direita (a atual com o polegar marinho). */
export function Pager({ page, pageSize, total, onPage, loading }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; loading?: boolean }) {
  const attrs = useScopeAttrs();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  if (total <= 0) return null;
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);
  const start = Math.max(1, Math.min(current - 2, pages - 4));
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, i) => start + i);
  return (
    <nav aria-label="Paginação" {...attrs} className="sui-pager">
      <p className="tabular-nums">Mostrando {from.toLocaleString("pt-BR")} a {to.toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")}</p>
      {pages > 1 && <div className={cn("sui-pager-nav", loading && "opacity-60")}>
        <button type="button" className="sui-pager-n" onClick={() => onPage(current - 1)} disabled={current === 1} aria-label="Página anterior"><ChevronLeft aria-hidden /></button>
        {numbers.map((n) => (
          <button key={n} type="button" className="sui-pager-n" onClick={() => onPage(n)} aria-current={n === current ? "page" : undefined}>{n}</button>
        ))}
        <button type="button" className="sui-pager-n" onClick={() => onPage(current + 1)} disabled={current === pages} aria-label="Próxima página"><ChevronRight aria-hidden /></button>
      </div>}
    </nav>
  );
}
