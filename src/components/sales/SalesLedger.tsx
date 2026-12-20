import type { Tables } from "@/integrations/supabase/types";
import { Avatar, Button, Card, CardHead, Cell, DataTable, Icon, IconChip, Money, Pagination, SearchInput, Segmented, Select, StatusTag, Toolbar, formatBRL, type Column } from "@/components/kit";
import type { SalesStatusKey } from "@/lib/sales-status-filter";
import { SALES_STATUS_OPTIONS } from "./salesOptions";
import { methodMeta, saleStatus, sellerReceives, whenLabel } from "./salesMeta";

type Tx = Tables<"transactions">;

export interface SalesLedgerProps {
  items: Tx[];
  products: Record<string, string>;
  /** "Ocultar valores": o escopo (`CnRoot hideValues`) desfoca os valores; aqui só some o que é texto solto. */
  hidden: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onOpen: (tx: Tx) => void;
  search: string;
  onSearch: (v: string) => void;
  status: SalesStatusKey;
  onStatus: (s: SalesStatusKey) => void;
  /** Produto escolhido no filtro ("" = todos). */
  productId: string;
  onProduct: (id: string) => void;
  productOptions: { id: string; name: string }[];
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onCreateLink: () => void;
  /** Venda aberta no detalhe (fica marcada na lista). */
  selectedId?: string | null;
  /** Texto do período no título do cartão ("Hoje"). */
  rangeLabel?: string;
}

/** Valor do item "Todos os produtos" (o Select do Radix não aceita valor vazio). */
const ALL = "all";

/** Lista de vendas: a protagonista da tela. Filtros em pílula, produto, busca, linhas com avatar e fichas no celular. */
export function SalesLedger(p: SalesLedgerProps) {
  const filtering = p.status !== "all" || p.search.trim() !== "" || p.productId !== "";
  // Com um produto só não há o que filtrar. O produto escolhido continua aparecendo mesmo se a lista de produtos mudar.
  const hasProductFilter = p.productOptions.length > 1 || p.productId !== "";
  const showCount = !p.loading && !p.error;

  const columns: Column<Tx>[] = [
    {
      key: "cliente", header: "Cliente", primary: true,
      cell: (t) => {
        const product = t.product_id ? p.products[t.product_id] : undefined;
        const name = t.customer_name || product || "Cliente";
        return (
          <Cell
            lead={<Avatar name={name} shape="soft" />}
            main={<span className="vd-name">{name}{t.is_simulated && <StatusTag size="sm" tone="info" className="vd-sim">Teste</StatusTag>}</span>}
            sub={<><span>{product ?? "Venda avulsa"}</span><span className="vd-only-m"> · {whenLabel(t.created_at)}</span></>}
          />
        );
      },
    },
    {
      key: "forma", header: "Forma", hideOnMobile: true, width: "150px",
      cell: (t) => { const m = methodMeta(t.payment_method); return <span className="cn-pay"><IconChip tone={m.tone} size="sm"><Icon name={m.icon} /></IconChip>{m.label}</span>; },
    },
    {
      key: "situacao", header: "Situação", label: "", width: "176px",
      cell: (t) => {
        const st = saleStatus(t); const m = methodMeta(t.payment_method);
        return <span className="vd-state"><StatusTag tone={st.tone} live={st.live}>{st.label}</StatusTag><span className="vd-only-m vd-state-m"><Icon name={m.icon} size={14} />{m.label}</span></span>;
      },
    },
    { key: "quando", header: "Quando", hideOnMobile: true, width: "136px", cell: (t) => <span className="vd-when">{whenLabel(t.created_at)}</span> },
    {
      key: "valor", header: "Valor", align: "end", mobileEnd: true, width: "150px",
      cell: (t) => {
        const net = sellerReceives(t);
        return (
          <span className="vd-value" data-off={net === null || undefined}>
            <Money value={net ?? Number(t.amount)} tone={net === null ? "muted" : "default"} />
            <small className="cn-v">{net === null ? "não entrou" : `de ${formatBRL(Number(t.amount))}`}</small>
          </span>
        );
      },
    },
  ];

  const statusItems = SALES_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label, count: showCount && o.value === p.status ? p.total : undefined }));

  return (
    <Card className="vd-ledger" aria-label="Lista de vendas">
      <CardHead
        title="Vendas do período"
        description={p.rangeLabel ? `${p.rangeLabel}. Toque numa venda para ver o caminho dela, o cliente e reembolsar.` : "Toque numa venda para ver o caminho dela, o cliente e reembolsar."}
      />
      <Toolbar
        className="vd-toolbar"
        end={(
          <>
            {hasProductFilter && (
              <Select aria-label="Filtrar por produto" className="vd-product" value={p.productId || ALL} onValueChange={(v) => p.onProduct(v === ALL ? "" : v)}
                options={[{ value: ALL, label: "Todos os produtos" }, ...p.productOptions.map((o) => ({ value: o.id, label: o.name }))]} />
            )}
            <SearchInput label="Buscar vendas" placeholder="Cliente, e-mail ou ID" value={p.search} onChange={(e) => p.onSearch(e.target.value)} className="vd-search" />
          </>
        )}
      >
        {/* A contagem chega depois da lista: a chave remonta o alternador para o polegar medir de novo (o kit só mede ao trocar de item). */}
        <Segmented key={`${p.status}:${showCount ? p.total : "-"}`} label="Filtrar por status" value={p.status} onChange={p.onStatus} items={statusItems} className="vd-status" />
      </Toolbar>

      <DataTable
        caption="Vendas"
        className="vd-table"
        columns={columns}
        rows={p.items}
        rowKey={(t) => t.id}
        onRowClick={p.onOpen}
        selectedKey={p.selectedId ?? null}
        loading={p.loading && p.items.length === 0}
        skeletonRows={7}
        error={p.error ? { title: "Não foi possível carregar as vendas", text: "Confira sua conexão e tente de novo. Suas vendas continuam guardadas.", onRetry: p.onRetry } : null}
        empty={filtering ? {
          title: "Nenhuma venda encontrada",
          text: "Troque o filtro, o produto, o período ou o termo da busca para ver outras vendas.",
          actions: <Button variant="soft" onClick={() => { p.onStatus("all"); p.onSearch(""); p.onProduct(""); }}>Limpar filtros</Button>,
        } : {
          title: "Nenhuma venda neste período",
          text: "Quando alguém pagar por um link ou checkout seu, a venda aparece aqui na hora.",
          actions: <Button variant="primary" icon={<Icon name="arrow-up-right" />} onClick={p.onCreateLink}>Criar link de pagamento</Button>,
        }}
      />

      {!p.error && p.total > 0 && <Pagination page={p.page} pageSize={p.pageSize} total={p.total} noun={p.total === 1 ? "venda" : "vendas"} onPageChange={p.onPage} busy={p.loading} />}
    </Card>
  );
}
