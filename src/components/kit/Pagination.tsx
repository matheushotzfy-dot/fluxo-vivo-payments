import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./Button";

export interface PaginationProps {
  /** Página atual, começando em 1. */
  page: number;
  pageSize: number;
  /** Total de itens no servidor. */
  total: number;
  onPageChange: (page: number) => void;
  /** Nome do que está sendo contado, no plural ("vendas"). */
  noun?: string;
  busy?: boolean;
  className?: string;
}

/** Rodapé de lista paginada no servidor: "1 a 20 de 134 vendas" e os botões de página. */
/** Páginas a mostrar: a primeira, a última e as vizinhas da aberta, com "…" nos buracos. */
export function pageList(page: number, pages: number): Array<number | "gap"> {
  const want = new Set([1, pages, page - 1, page, page + 1, ...(page <= 3 ? [2, 3] : []), ...(page >= pages - 2 ? [pages - 2, pages - 1] : [])]);
  const list = [...want].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  list.forEach((n, i) => { if (i > 0 && n - list[i - 1]! > 1) out.push("gap"); out.push(n); });
  return out;
}

export function Pagination({ page, pageSize, total, onPageChange, noun = "itens", busy, className }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const fmt = (n: number) => n.toLocaleString("pt-BR");
  return (
    <nav aria-label="Paginação" className={cn("cn-pager", className)}>
      <span>{fmt(from)} a {fmt(to)} de {fmt(total)} {noun}</span>
      <div className="cn-pager-nav">
        <IconButton label="Página anterior" variant="ghost" size="sm" disabled={busy || page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft aria-hidden /></IconButton>
        <span className="cn-pager-page" aria-current="page" data-only-current>{fmt(page)} de {fmt(pages)}</span>
        {pageList(page, pages).map((n, i) => n === "gap"
          ? <span key={`g${i}`} className="cn-pager-gap" aria-hidden>…</span>
          : <button key={n} type="button" className="cn-pager-n" aria-current={n === page ? "page" : undefined} aria-label={`Página ${fmt(n)}`} disabled={busy} onClick={() => n !== page && onPageChange(n)}>{fmt(n)}</button>)}
        <IconButton label="Próxima página" variant="ghost" size="sm" disabled={busy || page >= pages} onClick={() => onPageChange(page + 1)}><ChevronRight aria-hidden /></IconButton>
      </div>
    </nav>
  );
}
