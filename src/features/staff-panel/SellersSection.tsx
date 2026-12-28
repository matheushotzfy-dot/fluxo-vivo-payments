import { usePlatformScope } from "./scope";
import { useEffect, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Avatar, Button, Card, CardHead, Cell, DataTable, EmptyState, IconButton, Money, Pagination, SearchInput, SkeletonRows, Spinner, StatusTag, Toolbar, type Column, type Tone } from "@/components/kit";
import { ACCOUNT_STATUS_LABEL } from "@/features/kyc/kycReviewModel";
import { day, int, type Portfolio } from "./staffPanelModel";
import "./staffPanel.css";

type Row = Portfolio["sellers"][number];
const toneOf = (status: string): Tone =>
  status === "approved" ? "ok" : status === "rejected" || status === "blocked" ? "bad" : status === "pending_review" ? "warn" : "neutral";

/** Sellers da carteira com o desempenho do período. A busca vai para o servidor (nome, e-mail ou ID). */
export function SellersSection({ data, loading, fetching, search, page, onSearch, onPage, onOpen }: {
  data: Portfolio | null;
  loading: boolean;
  fetching: boolean;
  search: string;
  page: number;
  onSearch: (v: string) => void;
  onPage: (p: number) => void;
  onOpen: (id: string) => void;
}) {
  const platform = usePlatformScope();
  const [text, setText] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => { if (text.trim() !== search) onSearch(text.trim()); }, 350);
    return () => clearTimeout(t);
  }, [text, search, onSearch]);

  const rows = data?.sellers ?? [];
  const columns: Column<Row>[] = [
    {
      key: "who", header: "Gateway", primary: true,
      cell: (s) => <Cell lead={<Avatar shape="soft" name={s.name} />} main={s.name}
        sub={<>{s.email ?? "Sem e-mail"}{s.since && <span className="stp-since">{platform ? `Conta criada em ${day(s.since)}` : `Na carteira desde ${day(s.since)}`}</span>}</>} />,
    },
    { key: "status", header: "Situação", cell: (s) => <StatusTag tone={toneOf(s.status)}>{ACCOUNT_STATUS_LABEL[s.status] ?? s.status}</StatusTag> },
    { key: "sales", header: "Vendas", align: "end", cell: (s) => <span className="stp-num">{int(s.sales)}</span> },
    { key: "volume", header: "Volume pago", align: "end", mobileEnd: true, cell: (s) => <Money value={s.volume} /> },
    { key: "net", header: "Líquido", align: "end", hideOnMobile: true, cell: (s) => <Money value={s.net} tone="muted" /> },
    {
      key: "go", header: <span className="cn-sr">Abrir</span>, label: "Abrir", align: "end", actions: true, hideOnMobile: true, width: "64px",
      cell: (s) => <IconButton size="sm" variant="outline" label={`Abrir ${s.name}`} onClick={() => onOpen(s.id)}><ArrowUpRight /></IconButton>,
    },
  ];

  return (
    <div className="stp">
      <AdminPageHeader title="Gateways" subtitle={platform ? "Todas as gateways clientes da sub e quanto movimentaram no período. Abra uma gateway para ver a ficha e o que você pode fazer por ela." : "As gateways da sua carteira, desde quando, e quanto movimentaram no período. Abra uma gateway para ver a ficha e o que você pode fazer por ela."} />
      <Card className="stp-card">
        <CardHead title={data ? `${int(data.metrics.sellers)} ${data.metrics.sellers === 1 ? "gateway" : "gateways"} ${platform ? "na plataforma" : "na carteira"}` : platform ? "Gateways da plataforma" : "Gateways da carteira"}
          action={fetching && !loading ? <Spinner label="Atualizando" /> : undefined} />
        <Toolbar end={<>
          <SearchInput className="stp-search" label="Buscar gateways" placeholder="Nome, e-mail ou ID" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} />
          {search && <Button variant="ghost" size="sm" icon={<X />} onClick={() => { setText(""); onSearch(""); }}>Limpar busca</Button>}
        </>} />
        {loading && !data ? <SkeletonRows rows={6} className="stp-pad" /> : rows.length === 0 ? (
          <EmptyState className="stp-empty" title={search ? "Ninguém com essa busca" : platform ? "Nenhuma gateway cadastrada" : "Sua carteira está vazia"}
            text={search ? "Confira o nome ou o e-mail." : platform ? "Quando alguém criar conta, aparece aqui." : "O dono é quem liga gateways a você. Quando ligar, elas aparecem aqui."} />
        ) : (
          <div aria-busy={fetching || undefined} className={fetching ? "stp-busy" : undefined}>
            <DataTable caption={platform ? "Gateways da plataforma" : "Gateways da carteira"} columns={columns} rows={rows} rowKey={(s) => s.id} onRowClick={(s) => onOpen(s.id)} empty={{ title: "Nada por aqui" }} />
            <Pagination page={page} pageSize={data?.pageSize ?? 25} total={data?.total ?? 0} noun="gateways" onPageChange={onPage} busy={fetching} />
          </div>
        )}
      </Card>
    </div>
  );
}
