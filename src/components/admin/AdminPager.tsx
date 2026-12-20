import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/kit";
import { cn } from "@/lib/utils";

interface AdminPagerProps {
  /** 1-based current page */
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  loading?: boolean;
  className?: string;
}

/**
 * Rodapé das listas do admin paginadas no servidor (`.range()` + `{ count: "exact" }`), no desenho do `Pagination`
 * do kit: o resumo "Página X de Y, N registros" à esquerda e os botões em pílula "Anterior" / "Próxima" à direita.
 */
export default function AdminPager({ page, pageSize, totalCount, onPageChange, loading, className }: AdminPagerProps) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  return (
    <nav aria-label="Paginação" className={cn("cn-pager adx-pager", className)}>
      <span>
        Página {safePage} de {totalPages}, {totalCount.toLocaleString("pt-BR")} registro{totalCount === 1 ? "" : "s"}
      </span>
      <div className="cn-pager-nav">
        <Button size="sm" variant="secondary" icon={<ChevronLeft aria-hidden />} onClick={() => onPageChange(Math.max(1, safePage - 1))} disabled={safePage <= 1 || !!loading}>
          Anterior
        </Button>
        <Button size="sm" variant="secondary" iconEnd={<ChevronRight aria-hidden />} onClick={() => onPageChange(Math.min(totalPages, safePage + 1))} disabled={safePage >= totalPages || !!loading}>
          Próxima
        </Button>
      </div>
    </nav>
  );
}
