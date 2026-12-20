import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Plus, Users } from "lucide-react";
import {
  Button, Card, CardHead, DataTable, EmptyState, Icon, MetricStrip, Money, Notice, Pagination, Segmented, StatusTag, Switch, type Column,
} from "@/components/kit";
import { SALE_STATUS, affiliateCode, isHeldLink, isPaidSale, sinceLabel, type AffiliateLink, type AffiliateSale } from "./affiliateMeta";
import { CodeBadge, Thumb, toTone } from "./Thumb";

export interface ProgramProductRow {
  id: string; name: string; price: number; status: string; image_url: string | null;
  enabled: boolean; commission: number;
}

const PAGE = 8;

export interface ProgramTabProps {
  loading: boolean;
  hidden: boolean;
  products: ProgramProductRow[];
  /** Links de outras pessoas nos seus produtos. */
  links: AffiliateLink[];
  /** Vendas feitas por afiliados nos seus produtos. */
  sales: AffiliateSale[];
  /** A soma parou no teto de páginas: os números são parciais. */
  capped?: boolean;
  productName: (id: string) => string;
  busyLinkId: string | null;
  /** `intent`: true = abrir o programa, false = encerrar, ausente = ajustar a comissão. */
  onConfigure: (id: string, intent?: boolean) => void;
  onToggleLink: (l: AffiliateLink) => void;
}

const STEPS = [
  { t: "Abra o programa num produto", d: "e escolha quanto o afiliado ganha por venda." },
  { t: "O produto aparece em Encontrar produtos", d: "para outros vendedores pegarem o link." },
  { t: "Cada venda pelo link paga a comissão sozinha", d: "descontada do seu saldo quando o pagamento é aprovado." },
];

export function ProgramTab(p: ProgramTabProps) {
  const [view, setView] = useState<"affiliates" | "sales">("affiliates");
  const [page, setPage] = useState(1);

  const paid = useMemo(() => p.sales.filter(isPaidSale), [p.sales]);
  const stats = useMemo(() => ({
    revenue: paid.reduce((s, x) => s + Number(x.sale_amount), 0),
    commissions: paid.reduce((s, x) => s + Number(x.commission_amount), 0),
    affiliates: new Set(p.links.map((l) => l.affiliate_user_id)).size,
    clicks: p.links.reduce((s, l) => s + Number(l.clicks || 0), 0),
    inProgram: p.products.filter((x) => x.enabled).length,
  }), [paid, p.links, p.products]);

  const byProduct = (id: string) => {
    const s = paid.filter((x) => x.product_id === id);
    return { links: p.links.filter((x) => x.product_id === id).length, sales: s.length, commissions: s.reduce((a, x) => a + Number(x.commission_amount), 0) };
  };
  const byLink = useMemo(() => {
    const m = new Map<string, { sales: number; earned: number }>();
    for (const s of paid) {
      const cur = m.get(s.affiliate_link_id) ?? { sales: 0, earned: 0 };
      cur.sales += 1; cur.earned += Number(s.commission_amount);
      m.set(s.affiliate_link_id, cur);
    }
    return m;
  }, [paid]);

  const money = (v: number, size: "sm" | "md" | "lg" = "sm") => <Money value={v} size={size} hidden={p.hidden} />;
  const nothing = stats.inProgram === 0 && p.links.length === 0 && paid.length === 0 && !p.loading;
  const list = view === "affiliates" ? p.links : p.sales;
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const current = Math.min(page, pages);
  const slice = <T,>(rows: T[]) => rows.slice((current - 1) * PAGE, current * PAGE);

  const linkCols: Column<AffiliateLink>[] = [
    { key: "who", header: "Afiliado", primary: true, cell: (l) => (
      <span className="mk-who">
        <CodeBadge code={affiliateCode(l.affiliate_user_id)} active={l.is_active} />
        <span className="min-w-0"><b>Afiliado {affiliateCode(l.affiliate_user_id)}</b><small>{isHeldLink(l) ? <span className="mk-bad">Pausado pela equipe</span> : `Desde ${sinceLabel(l.created_at)}`}</small></span>
      </span>
    ) },
    { key: "product", header: "Produto", cell: (l) => <span className="mk-ellipsis">{p.productName(l.product_id)}</span> },
    { key: "pct", header: "Comissão", align: "end", width: "96px", cell: (l) => <b className="cn-num">{Number(l.commission_pct)}%</b> },
    { key: "clicks", header: "Cliques", align: "end", width: "90px", hideOnMobile: true, cell: (l) => <span className="cn-num">{Number(l.clicks || 0).toLocaleString("pt-BR")}</span> },
    { key: "sales", header: "Vendas", align: "end", width: "86px", cell: (l) => <span className="cn-num">{byLink.get(l.id)?.sales ?? 0}</span> },
    { key: "earned", header: "Ganhou", align: "end", width: "130px", mobileEnd: true, cell: (l) => money(byLink.get(l.id)?.earned ?? 0) },
    { key: "on", header: "Link ativo", align: "end", width: "104px", actions: true, cell: (l) => (
      <Switch checked={l.is_active} onCheckedChange={() => p.onToggleLink(l)} disabled={p.busyLinkId === l.id || isHeldLink(l)}
        aria-label={isHeldLink(l) ? `A equipe pausou o link do afiliado ${affiliateCode(l.affiliate_user_id)}; só o suporte libera` : l.is_active ? `Pausar o link do afiliado ${affiliateCode(l.affiliate_user_id)}` : `Reativar o link do afiliado ${affiliateCode(l.affiliate_user_id)}`} />
    ) },
  ];
  const saleCols: Column<AffiliateSale>[] = [
    { key: "product", header: "Produto", primary: true, cell: (s) => <span className="mk-who"><span className="min-w-0"><b>{p.productName(s.product_id)}</b><small>{sinceLabel(s.created_at)}</small></span></span> },
    { key: "aff", header: "Afiliado", cell: (s) => `Afiliado ${affiliateCode(s.affiliate_user_id)}` },
    { key: "sale", header: "Venda", align: "end", width: "130px", cell: (s) => money(Number(s.sale_amount)) },
    { key: "comm", header: "Comissão", align: "end", width: "130px", mobileEnd: true, cell: (s) => money(Number(s.commission_amount)) },
    { key: "st", header: "Situação", align: "end", width: "130px", cell: (s) => { const st = SALE_STATUS[s.status] ?? { label: s.status, tone: "idle" as const }; return <StatusTag tone={toTone(st.tone)} size="sm">{st.label}</StatusTag>; } },
  ];

  return (
    <div className="mk-stack">
      {nothing ? (
        <ol className="mk-steps" aria-label="Como funciona">
          {STEPS.map((s, i) => <li key={i}><span aria-hidden>{i + 1}</span><p><b>{s.t}</b> {s.d}</p></li>)}
        </ol>
      ) : (
        <MetricStrip
          label="Resumo do seu programa de afiliados"
          columns={4}
          items={[
            { label: "Vendas por afiliados", icon: <Icon name="chart" />, tone: "blue", loading: p.loading, value: money(stats.revenue, "lg"), foot: `${paid.length} ${paid.length === 1 ? "venda paga" : "vendas pagas"}` },
            { label: "Comissões pagas", icon: <Icon name="withdraw" />, tone: "amber", loading: p.loading, value: money(stats.commissions, "lg"), foot: "descontadas do seu saldo" },
            { label: "Afiliados", icon: <Users aria-hidden />, tone: "teal", loading: p.loading, value: String(stats.affiliates), foot: `${stats.clicks.toLocaleString("pt-BR")} cliques nos links` },
            { label: "Produtos no programa", icon: <Icon name="box" />, tone: "sky", loading: p.loading, value: String(stats.inProgram), foot: `de ${p.products.length} ${p.products.length === 1 ? "produto" : "produtos"}` },
          ]}
        />
      )}
      {p.capped && <Notice tone="warn">Há mais vendas de afiliados do que conseguimos somar aqui. Os números acima são parciais.</Notice>}

      <Card aria-label="Produtos e programa de afiliados">
        <CardHead title="Seus produtos" description="Escolha em quais produtos outras pessoas podem divulgar e quanto ganham por venda." />
        {p.loading && p.products.length === 0 ? (
          <div className="mk-rows-skel">{Array.from({ length: 3 }, (_, i) => <span key={i} className="cn-skel" />)}</div>
        ) : p.products.length === 0 ? (
          <EmptyState title="Você ainda não tem produtos" text="Publique um produto para poder abrir o programa de afiliados nele." actions={<Button asChild variant="primary" icon={<Plus aria-hidden />}><Link to="/vendas/produtos">Ir para produtos</Link></Button>} />
        ) : (
          <ul aria-label="Produtos" className="mk-prows">
            {p.products.map((pr) => {
              const d = byProduct(pr.id);
              return (
                <li key={pr.id} className="mk-prow" data-on={pr.enabled || undefined}>
                  <Thumb src={pr.image_url} name={pr.name} size="lg" />
                  <span className="mk-prow-main">
                    <b>{pr.name}</b>
                    <small>
                      {pr.enabled
                        ? <>{d.links} {d.links === 1 ? "afiliado" : "afiliados"}, {d.sales} {d.sales === 1 ? "venda" : "vendas"}{d.sales > 0 && <>, {money(d.commissions)} em comissões</>}</>
                        : pr.status === "active" ? "Ninguém pode divulgar ainda" : pr.status === "pending_review" ? "Em revisão" : "Produto pausado"}
                    </small>
                  </span>
                  {pr.enabled ? (
                    <span className="mk-prow-end">
                      <button type="button" className="mk-pct" onClick={() => p.onConfigure(pr.id)} aria-label={`Comissão de ${pr.commission}% em ${pr.name}. Alterar`}>
                        <b>{pr.commission}%</b><span>por venda</span><Pencil aria-hidden />
                      </button>
                      <Switch checked onCheckedChange={() => p.onConfigure(pr.id, false)} aria-label={`Encerrar o programa em ${pr.name}`} />
                    </span>
                  ) : (
                    <span className="mk-prow-end">
                      <Button variant="soft" size="sm" icon={<Plus aria-hidden />} onClick={() => p.onConfigure(pr.id, true)}>Aceitar afiliados</Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card aria-label="Afiliados e vendas do programa">
        <CardHead
          title={view === "affiliates" ? "Quem divulga seus produtos" : "Vendas feitas por afiliados"}
          description={view === "affiliates" ? "Cada afiliado aparece com um código, sem dados pessoais. Pause o link de quem não está ajudando." : "Cada venda traz quanto o afiliado recebeu de comissão."}
          action={<Segmented<"affiliates" | "sales"> label="Ver afiliados ou vendas" value={view} onChange={(v) => { setView(v); setPage(1); }} items={[{ value: "affiliates", label: "Afiliados", count: p.links.length }, { value: "sales", label: "Vendas", count: p.sales.length }]} />}
        />
        {view === "affiliates" ? (
          <DataTable caption="Afiliados dos seus produtos" columns={linkCols} rows={slice(p.links)} rowKey={(l) => l.id} loading={p.loading && p.links.length === 0}
            empty={{ title: "Ninguém divulga seus produtos ainda", text: stats.inProgram === 0 ? "Abra o programa em um produto. Ele passa a aparecer em Encontrar produtos para outros vendedores." : "Seu produto já está em Encontrar produtos. Quando alguém criar um link, ele aparece aqui." }} />
        ) : (
          <DataTable caption="Vendas por afiliados" columns={saleCols} rows={slice(p.sales)} rowKey={(s) => s.id}
            empty={{ title: "Nenhuma venda por afiliado ainda", text: "Quando um cliente comprar por um link de afiliado, a venda aparece aqui com a comissão paga." }} />
        )}
        {list.length > PAGE && <Pagination page={current} pageSize={PAGE} total={list.length} noun={view === "affiliates" ? "afiliados" : "vendas"} onPageChange={setPage} />}
      </Card>
    </div>
  );
}
