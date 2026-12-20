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
export function Pagination({ page, pageSize, total, onPageChange, noun = "itens", busy, className }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const fmt = (n: number) => n.toLocaleString("pt-BR");
  return (
    <nav aria-label="Paginação" className={cn("cn-pager", className)}>
      <span>{fmt(from)} a {fmt(to)} de {fmt(total)} {noun}</span>
      <div className="cn-pager-nav">
        <IconButton label="Página anterior" variant="outline" size="sm" disabled={busy || page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft aria-hidden /></IconButton>
        <span className="cn-pager-page" aria-current="page">{fmt(page)} de {fmt(pages)}</span>
        <IconButton label="Próxima página" variant="outline" size="sm" disabled={busy || page >= pages} onClick={() => onPageChange(page + 1)}><ChevronRight aria-hidden /></IconButton>
      </div>
    </nav>
  );
}
