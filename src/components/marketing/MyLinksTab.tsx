import { useMemo, useState } from "react";
import { Copy, MousePointerClick, Search } from "lucide-react";
import {
  Button, Card, CardHead, DataTable, EmptyState, Icon, MetricStrip, Money, Notice, Pagination, StatusTag, Switch, type Column,
} from "@/components/kit";
import { SALE_STATUS, affiliateUrl, isHeldLink, isPaidSale, shortUrl, sinceLabel, type AffiliateLink, type AffiliateSale } from "./affiliateMeta";
import { Thumb, toTone } from "./Thumb";

const PAGE = 8;

export interface LinkProduct { name: string; image_url: string | null; checkout_url: string | null }

export interface MyLinksTabProps {
  loading: boolean;
  hidden: boolean;
  links: AffiliateLink[];
  sales: AffiliateSale[];
  capped?: boolean;
  product: (id: string) => LinkProduct | undefined;
  /** O produto ainda aceita afiliados (está na vitrine). */
  inProgram: (id: string) => boolean;
  busyLinkId: string | null;
  onToggle: (l: AffiliateLink) => void;
  onCopy: (url: string) => void;
  onExplore: () => void;
}

const pctText = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export function MyLinksTab(p: MyLinksTabProps) {
  const [page, setPage] = useState(1);
  const paid = useMemo(() => p.sales.filter(isPaidSale), [p.sales]);
  const earned = paid.reduce((s, x) => s + Number(x.commission_amount), 0);
  const refunded = p.sales.filter((s) => s.status === "refunded").length;
  const clicks = p.links.reduce((s, l) => s + Number(l.clicks || 0), 0);
  const activeLinks = p.links.filter((l) => l.is_active).length;
  const money = (v: number, size: "sm" | "md" | "lg" = "sm") => <Money value={v} size={size} hidden={p.hidden} />;
  const pages = Math.max(1, Math.ceil(p.sales.length / PAGE));
  const current = Math.min(page, pages);

  const byLink = useMemo(() => {
    const m = new Map<string, { sales: number; earned: number }>();
    for (const s of paid) {
      const cur = m.get(s.affiliate_link_id) ?? { sales: 0, earned: 0 };
      cur.sales += 1; cur.earned += Number(s.commission_amount);
      m.set(s.affiliate_link_id, cur);
    }
    return m;
  }, [paid]);

  const cols: Column<AffiliateSale>[] = [
    { key: "product", header: "Produto", primary: true, cell: (s) => <span className="mk-who"><span className="min-w-0"><b>{p.product(s.product_id)?.name ?? "Produto indisponível"}</b><small>{sinceLabel(s.created_at)}</small></span></span> },
    { key: "pct", header: "Comissão", align: "end", width: "100px", cell: (s) => <span className="cn-num">{Number(s.commission_pct)}%</span> },
    { key: "sale", header: "Venda", align: "end", width: "130px", cell: (s) => money(Number(s.sale_amount)) },
    { key: "got", header: "Você recebeu", align: "end", width: "140px", mobileEnd: true, cell: (s) => money(Number(s.commission_amount)) },
    { key: "st", header: "Situação", align: "end", width: "130px", cell: (s) => { const st = SALE_STATUS[s.status] ?? { label: s.status, tone: "idle" as const }; return <StatusTag tone={toTone(st.tone)} size="sm">{st.label}</StatusTag>; } },
  ];

  return (
    <div className="mk-stack">
      <MetricStrip
        label="Resumo das suas afiliações"
        columns={4}
        items={[
          { label: "Comissões recebidas", icon: <Icon name="wallet" />, tone: "teal", loading: p.loading, value: money(earned, "lg"), foot: earned > 0 ? "já creditadas no seu saldo" : "nenhuma comissão ainda" },
          { label: "Vendas indicadas", icon: <Icon name="bag" />, tone: "blue", loading: p.loading, value: String(paid.length), foot: refunded > 0 ? `${refunded} ${refunded === 1 ? "reembolsada" : "reembolsadas"}` : "pagas e confirmadas" },
          { label: "Cliques nos links", icon: <MousePointerClick aria-hidden />, tone: "sky", loading: p.loading, value: clicks.toLocaleString("pt-BR"), foot: clicks > 0 && paid.length > 0 ? `${pctText((paid.length / clicks) * 100)} viraram venda` : "contados uma vez por visita" },
          { label: "Links ativos", icon: <Icon name="arrow-up-right" />, tone: "amber", loading: p.loading, value: String(activeLinks), foot: `de ${p.links.length} ${p.links.length === 1 ? "link criado" : "links criados"}` },
        ]}
      />
      {p.capped && <Notice tone="warn">Há mais vendas pelos seus links do que conseguimos somar aqui. Os números acima são parciais.</Notice>}

      {p.loading && p.links.length === 0 ? (
        <ul className="mk-links">{Array.from({ length: 3 }, (_, i) => <li key={i} className="mk-link-skel cn-skel" />)}</ul>
      ) : p.links.length === 0 ? (
        <Card>
          <EmptyState
            center
            title="Escolha um produto para divulgar"
            text="Você ganha uma comissão a cada venda feita pelo seu link. Veja os produtos que aceitam afiliados e gere o seu em um clique."
            actions={<Button variant="primary" icon={<Search aria-hidden />} onClick={p.onExplore}>Encontrar produtos</Button>}
          />
        </Card>
      ) : (
        <ul className="mk-links" aria-label="Seus links de afiliado">
          {p.links.map((l) => {
            const pr = p.product(l.product_id);
            const url = affiliateUrl(pr?.checkout_url, l.slug);
            const d = byLink.get(l.id) ?? { sales: 0, earned: 0 };
            const open = p.inProgram(l.product_id);
            const held = isHeldLink(l);
            const tag = held ? { tone: "bad" as const, text: "Pausado pela equipe" } : !open ? { tone: "neutral" as const, text: "Programa encerrado" }
              : l.is_active ? { tone: "ok" as const, text: "Link ativo" } : { tone: "neutral" as const, text: l.paused_by_owner ? "Pausado pelo produtor" : "Link pausado" };
            return (
              <li key={l.id} className="mk-link" data-off={!l.is_active || !open || undefined} data-busy={p.busyLinkId === l.id || undefined}>
                <div className="mk-link-top">
                  <Thumb src={pr?.image_url} name={pr?.name ?? "Produto"} size="lg" />
                  <div className="mk-link-name">
                    <h3>{pr?.name ?? "Produto indisponível"}</h3>
                    <p>Comissão de <b>{Number(l.commission_pct)}%</b> desde {sinceLabel(l.created_at)}</p>
                  </div>
                  <Switch checked={l.is_active && open} onCheckedChange={() => p.onToggle(l)} disabled={p.busyLinkId === l.id || !open || held || (!l.is_active && l.paused_by_owner)}
                    aria-label={held ? "A equipe pausou este link e só o suporte pode liberar" : !open ? "Este produto não aceita mais afiliados" : !l.is_active && l.paused_by_owner ? "O produtor pausou este link e só ele pode reativar" : l.is_active ? "Pausar este link" : "Reativar este link"} />
                </div>

                <div className="mk-link-url">
                  <span title={url || undefined}>{url ? shortUrl(url) : "Este produto não tem página de pagamento"}</span>
                  <Button size="sm" variant="soft" icon={<Copy aria-hidden />} disabled={!url} onClick={() => p.onCopy(url)} aria-label={`Copiar o link de ${pr?.name ?? "afiliado"}`}>Copiar</Button>
                </div>

                <dl className="mk-link-nums">
                  <div><dt>Cliques</dt><dd className="cn-num">{Number(l.clicks || 0).toLocaleString("pt-BR")}</dd></div>
                  <div><dt>Vendas</dt><dd className="cn-num">{d.sales}</dd></div>
                  <div><dt>Você ganhou</dt><dd>{money(d.earned, "md")}</dd></div>
                </dl>

                <div className="mk-link-foot">
                  <StatusTag tone={tag.tone} size="sm">{tag.text}</StatusTag>
                  {held && <p className="mk-bad">A equipe pausou este link{l.admin_hold_reason ? `: ${l.admin_hold_reason}` : ""}. Fale com o suporte para liberar.</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {p.sales.length > 0 && (
        <Card aria-label="Histórico de comissões">
          <CardHead title="Histórico de comissões" description="Cada venda feita pelos seus links e o que você recebeu por ela." />
          <DataTable caption="Comissões" columns={cols} rows={p.sales.slice((current - 1) * PAGE, current * PAGE)} rowKey={(s) => s.id} empty={{ title: "Nenhuma comissão ainda" }} />
          {p.sales.length > PAGE && <Pagination page={current} pageSize={PAGE} total={p.sales.length} noun="comissões" onPageChange={setPage} />}
        </Card>
      )}
    </div>
  );
}
