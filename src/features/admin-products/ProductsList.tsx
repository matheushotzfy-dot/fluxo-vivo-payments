import { ArrowRight, Check } from "lucide-react";
import { Button, Cell, DataTable, Money, type Column } from "@/components/kit";
import { Cover, Tag, int, plural, waited } from "@/features/admin-content/parts";
import { CLASS_INFO, approvalRate, isDeleted, statusInfo, type ProductItem } from "./productsModel";

const needsLook = (p: ProductItem) => !isDeleted(p) && p.status === "pending_review";

const COLUMNS: Column<ProductItem>[] = [
  {
    key: "product", header: "Produto e seller", primary: true,
    cell: (p) => (
      <span className="ac-cell-cover">
        <Cell lead={<Cover url={p.image_url} name={p.name} dim={isDeleted(p)} />} main={p.name} sub={<>{p.seller_name}, <Money value={p.price} /></>} />
      </span>
    ),
  },
  {
    key: "state", header: "Situação",
    cell: (p) => {
      const st = statusInfo(p);
      return (
        <>
          <span className="ac-tags">
            <Tag tone={st.tone} live={needsLook(p)}>{st.label}</Tag>
            {p.classification !== "white" && <Tag tone={CLASS_INFO[p.classification].tone}>{CLASS_INFO[p.classification].label}</Tag>}
          </span>
          {p.rejection_reason && p.status !== "active" && <span className="ac-note">Motivo: {p.rejection_reason}</span>}
        </>
      );
    },
  },
  {
    key: "sales", header: "Vendas",
    cell: (p) => {
      const rate = approvalRate(p.sales, p.attempts);
      return (
        <>
          <span className="ac-mini">
            <span className="ac-num">{plural(p.sales, "venda", "vendas")}</span>
            {rate !== null && <span className="ac-mini-bar" aria-hidden><i style={{ width: `${Math.min(100, rate)}%` }} /></span>}
          </span>
          <span className="ac-sub">{p.attempts === 0 ? "sem tentativas" : plural(p.attempts, "tentativa", "tentativas")}</span>
        </>
      );
    },
  },
  {
    key: "issues", header: "Contestações", hideOnMobile: true,
    cell: (p) => (p.chargebacks === 0 && p.refunds === 0 ? <span className="ac-muted">Nenhuma</span> : (
      <>
        {p.chargebacks > 0 && <span className="ac-bad">{p.chargebacks} {p.chargebacks === 1 ? "chargeback" : "chargebacks"}</span>}
        {p.refunds > 0 && <span className="ac-sub">{p.refunds} {p.refunds === 1 ? "reembolso" : "reembolsos"}</span>}
      </>
    )),
  },
  {
    key: "gross", header: "Faturado", align: "end", mobileEnd: true,
    cell: (p) => (
      <>
        <Money value={p.gross} />
        {p.refunded > 0 && <span className="ac-sub"><Money value={p.refunded} /> reembolsados</span>}
      </>
    ),
  },
];

export function ProductsTable({ rows, onOpen, loading }: { rows: ProductItem[]; onOpen: (p: ProductItem) => void; loading?: boolean }) {
  const columns: Column<ProductItem>[] = [
    ...COLUMNS,
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "128px",
      cell: (p) => (
        <Button size="sm" variant={needsLook(p) ? "soft" : "ghost"} onClick={() => onOpen(p)} aria-label={`${needsLook(p) ? "Analisar" : "Ver"} ${p.name}`}>
          {needsLook(p) ? "Analisar" : "Ver detalhes"}
        </Button>
      ),
    },
  ];
  return (
    <DataTable caption="Produtos" columns={columns} rows={rows} rowKey={(p) => p.id} onRowClick={onOpen} loading={loading}
      empty={{ title: "Nada por aqui" }} />
  );
}

/** Fila "esperando análise": os mais antigos primeiro, cada um com a capa grande, o seller, o preço e há quanto tempo espera. */
export function ProductsQueue({ items, total, loading, onOpen, onSeeAll }: { items: ProductItem[]; total: number | undefined; loading: boolean; onOpen: (p: ProductItem) => void; onSeeAll: () => void }) {
  const oldest = items[0];
  return (
    <section className="cn-feature ac-queue" aria-label="Fila de análise">
      <div className="ac-queue-head">
        <div>
          <h2>Esperando a sua análise</h2>
          <p>Produto novo só vende depois que alguém da equipe aprova. Os que esperam há mais tempo vêm primeiro.</p>
        </div>
        <div className="ac-queue-n">
          <strong>{total === undefined ? "–" : int(total)}</strong>
          <span><b>{total === 1 ? "produto na fila" : "produtos na fila"}</b>{oldest ? `o primeiro chegou ${waited(oldest.created_at)}` : "fila em dia"}</span>
        </div>
      </div>

      {loading ? (
        <div className="ac-queue-row" aria-hidden>
          {[0, 1, 2].map((i) => <div key={i} className="ac-qcard"><span className="ac-cover" style={{ opacity: .25 }} /><div className="ac-qcard-body"><span className="cn-skel" style={{ width: "70%", height: 12 }} /></div></div>)}
        </div>
      ) : items.length === 0 ? (
        <div className="ac-queue-empty">
          <span className="ac-queue-ok" aria-hidden><Check size={20} /></span>
          <div><b>Nada esperando agora</b><span>Quando um seller mandar um produto para análise, ele aparece aqui.</span></div>
        </div>
      ) : (
        <div className="ac-queue-row">
          {items.slice(0, 3).map((p) => {
            const days = (Date.now() - new Date(p.created_at).getTime()) / 864e5;
            return (
              <button key={p.id} type="button" className="ac-qcard" onClick={() => onOpen(p)} aria-label={`Analisar ${p.name}, de ${p.seller_name}`}>
                <Cover url={p.image_url} name={p.name} />
                <span className="ac-qcard-wait" data-old={days >= 3 || undefined}><i aria-hidden />{waited(p.created_at)}</span>
                <span className="ac-qcard-body">
                  <span className="ac-qcard-name">{p.name}</span>
                  <span className="ac-qcard-seller">{p.seller_name}</span>
                  <span className="ac-qcard-foot"><Money size="md" value={p.price} /><span className="ac-qcard-go" aria-hidden><ArrowRight /></span></span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!loading && (total ?? 0) > 3 && (
        <div className="ac-queue-foot">
          <span>Mais {int((total ?? 0) - 3)} na fila</span>
          <Button size="sm" variant="soft" iconEnd={<ArrowRight size={15} />} onClick={onSeeAll}>Ver a fila inteira</Button>
        </div>
      )}
    </section>
  );
}
