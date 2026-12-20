import type { KeyboardEvent, ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState, Skeleton, type EmptyStateProps, type ErrorStateProps } from "./States";

export interface Column<T> {
  /** Chave estável da coluna. */
  key: string;
  /** Título no cabeçalho (escreva normal; o kit põe em caixa alta pequena). */
  header: ReactNode;
  /** Rótulo no celular quando `header` não é texto. */
  label?: string;
  cell: (row: T, index: number) => ReactNode;
  /** `end` para dinheiro, número e ações. */
  align?: "start" | "end" | "center";
  /** Largura fixa (ex.: "140px", "18%"). */
  width?: string;
  /** A coluna que identifica a linha: no celular vira o título da ficha. Uma por tabela. */
  primary?: boolean;
  /** Coluna de botões/menu: no celular vai para o pé da ficha. */
  actions?: boolean;
  /** No celular vai para o canto de cima à direita da ficha, sem rótulo (o valor). Uma por tabela. */
  mobileEnd?: boolean;
  /** Some no celular (dado secundário). */
  hideOnMobile?: boolean;
  /** Ordenação resolvida fora (no servidor): a tabela só mostra o estado e avisa o clique. */
  sortable?: boolean;
}

export interface SortState { key: string; dir: "asc" | "desc" }

export interface DataTableProps<T> {
  /** Nome da tabela para leitor de tela ("Vendas do período"). */
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** A linha inteira abre o detalhe (Enter e clique). */
  onRowClick?: (row: T) => void;
  selectedKey?: string | null;
  sort?: SortState | null;
  onSortChange?: (sort: SortState) => void;
  loading?: boolean;
  /** Linhas de esqueleto enquanto carrega. */
  skeletonRows?: number;
  /** Falha ao carregar: mostra o erro no lugar das linhas. */
  error?: ErrorStateProps | null;
  /** Sem linhas: o que mostrar. */
  empty: EmptyStateProps;
  /** Padrão true: até 760px cada linha vira uma ficha. */
  cards?: boolean;
  className?: string;
}

const labelOf = <T,>(column: Column<T>) => column.label ?? (typeof column.header === "string" ? column.header : undefined);

/**
 * Tabela do kit. UM só DOM: no computador é tabela de linhas arredondadas; até 760px cada linha vira
 * ficha (a coluna `primary` é o título, as outras viram "rótulo: valor", `actions` vai ao pé).
 * Vai dentro de um `<Card>` sem respiro, depois da `<Toolbar>` e antes da `<Pagination>`.
 */
export function DataTable<T>({
  caption, columns, rows, rowKey, onRowClick, selectedKey, sort, onSortChange, loading = false, skeletonRows = 6, error, empty, cards = true, className,
}: DataTableProps<T>) {
  if (error) return <ErrorState {...error} />;
  if (!loading && rows.length === 0) return <EmptyState {...empty} />;

  const onKey = (row: T) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRowClick?.(row); }
  };

  return (
    <div className={cn("cn-table-wrap", !cards && "overflow-x-auto", className)}>
      <table className="cn-table" data-cards={cards || undefined} aria-busy={loading || undefined}>
        <caption className="cn-sr">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sort?.key === column.key;
              return (
                <th key={column.key} scope="col" data-align={column.align} style={column.width ? { width: column.width } : undefined}
                  aria-sort={column.sortable ? (active ? (sort!.dir === "asc" ? "ascending" : "descending") : "none") : undefined}>
                  {column.sortable && onSortChange ? (
                    <button type="button" className="cn-th-sort" data-active={active || undefined}
                      onClick={() => onSortChange({ key: column.key, dir: active && sort!.dir === "desc" ? "asc" : "desc" })}>
                      {column.header}
                      {active ? (sort!.dir === "asc" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />) : <ChevronsUpDown aria-hidden />}
                    </button>
                  ) : column.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading
            ? Array.from({ length: skeletonRows }, (_, r) => (
                <tr key={r}>
                  {columns.map((column, c) => (
                    <td key={column.key} data-align={column.align} data-primary={column.primary || undefined} data-mobile={column.hideOnMobile || column.actions ? "hide" : undefined}>
                      {!column.actions && <Skeleton width={c === 0 ? `${62 - (r % 3) * 12}%` : 64} style={{ display: "inline-block" }} />}
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row, index) => {
                const key = rowKey(row);
                return (
                  <tr key={key} data-clickable={onRowClick ? "true" : undefined} data-selected={selectedKey === key ? "true" : undefined}
                    tabIndex={onRowClick ? 0 : undefined} onClick={onRowClick ? () => onRowClick(row) : undefined} onKeyDown={onRowClick ? onKey(row) : undefined}>
                    {columns.map((column) => (
                      <td key={column.key} data-align={column.align} data-label={column.primary || column.actions || column.mobileEnd ? undefined : labelOf(column)} data-lead-end={column.mobileEnd || undefined}
                        data-primary={column.primary || undefined} data-actions={column.actions || undefined} data-mobile={column.hideOnMobile ? "hide" : undefined}
                        onClick={column.actions ? (event) => event.stopPropagation() : undefined}>
                        {column.cell(row, index)}
                      </td>
                    ))}
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}

/** Célula de duas linhas: o principal em cima, o apoio embaixo; `lead` é avatar ou miniatura. */
export function Cell({ main, sub, lead }: { main: ReactNode; sub?: ReactNode; lead?: ReactNode }) {
  const text = (
    <span className="cn-cell">
      <span className="cn-cell-main">{main}</span>
      {sub && <span className="cn-cell-sub">{sub}</span>}
    </span>
  );
  return lead ? <span className="cn-cell-row">{lead}{text}</span> : text;
}
