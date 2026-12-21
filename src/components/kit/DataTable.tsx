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
  /**
   * Tema da sub (v2): até 900px a tabela dá lugar a uma lista em linhas (ícone, título, apoio e valor à direita).
   * Devolva `day` para pôr um separador de dia antes da linha.
   */
  mobileRow?: (row: T, index: number) => MobileRow;
  /** Linhas de 56 em vez de 64. */
  compact?: boolean;
  className?: string;
}

export interface MobileRow { lead?: ReactNode; title: ReactNode; sub?: ReactNode; value?: ReactNode; valueSub?: ReactNode; day?: ReactNode }

const labelOf = <T,>(column: Column<T>) => column.label ?? (typeof column.header === "string" ? column.header : undefined);

/**
 * Tabela do kit. UM só DOM: no computador é tabela de linhas arredondadas; até 760px cada linha vira
 * ficha (a coluna `primary` é o título, as outras viram "rótulo: valor", `actions` vai ao pé).
 * Vai dentro de um `<Card>` sem respiro, depois da `<Toolbar>` e antes da `<Pagination>`.
 */
export function DataTable<T>({
  caption, columns, rows, rowKey, onRowClick, selectedKey, sort, onSortChange, loading = false, skeletonRows = 6, error, empty, cards = true, mobileRow, compact, className,
}: DataTableProps<T>) {
  if (error) return <ErrorState {...error} />;
  if (!loading && rows.length === 0) return <EmptyState {...empty} />;

  const onKey = (row: T) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRowClick?.(row); }
  };

  return (
    <div className={cn("cn-table-wrap", !cards && "overflow-x-auto", className)} data-mlist={mobileRow ? "" : undefined}>
      <table className="cn-table" data-cards={(cards && !mobileRow) || undefined} data-compact={compact || undefined} aria-busy={loading || undefined}>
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
      {mobileRow && (
        <div className="cn-mlist" aria-hidden={loading || undefined}>
          {loading
            ? Array.from({ length: Math.min(skeletonRows, 5) }, (_, r) => (
                <div key={r} className="cn-mrow"><Skeleton width={36} height={36} style={{ borderRadius: 11 }} /><div className="cn-mrow-main"><Skeleton width="60%" /><Skeleton width="35%" height={10} style={{ marginTop: 8 }} /></div><Skeleton width={64} /></div>
              ))
            : rows.map((row, index) => {
                const m = mobileRow(row, index);
                const inner = (
                  <>
                    {m.lead}
                    <div className="cn-mrow-main"><div className="cn-mrow-t">{m.title}</div>{m.sub && <div className="cn-mrow-s">{m.sub}</div>}</div>
                    {(m.value != null || m.valueSub != null) && <div className="cn-mrow-end">{m.value != null && <div className="cn-mrow-v">{m.value}</div>}{m.valueSub != null && <div className="cn-mrow-s">{m.valueSub}</div>}</div>}
                  </>
                );
                return (
                  <div key={rowKey(row)} className="contents">
                    {m.day && <div className="cn-mday">{m.day}</div>}
                    {onRowClick
                      ? <button type="button" className="cn-mrow" data-clickable onClick={() => onRowClick(row)}>{inner}</button>
                      : <div className="cn-mrow">{inner}</div>}
                  </div>
                );
              })}
        </div>
      )}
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
