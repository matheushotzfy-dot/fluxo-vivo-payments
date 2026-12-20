import type { CSSProperties } from "react";
import { Check, Link2, X } from "lucide-react";
import { Button, Card, EmptyState, ErrorState, IconButton, Money, Notice, SearchInput, Select } from "@/components/kit";
import { DELIVERY_LABELS } from "@/components/products/productPresentation";
import { COMMISSION_DEFAULT, commissionOf, type AffiliateLink, type CatalogProduct } from "./affiliateMeta";

export type ExploreSort = "commission" | "price_desc" | "price_asc" | "recent";
export interface ExploreQuery { q: string; sort: ExploreSort; kind: string }

const SORTS: Array<{ value: ExploreSort; label: string }> = [
  { value: "commission", label: "Maiores comissões" },
  { value: "price_desc", label: "Maior preço" },
  { value: "price_asc", label: "Menor preço" },
  { value: "recent", label: "Mais recentes" },
];

export interface InvitedProduct {
  state: "loading" | "ok" | "closed" | "own" | "missing";
  product?: CatalogProduct;
}

export interface ExploreTabProps {
  loading: boolean;
  error: boolean;
  hidden: boolean;
  /** Produtos de outros vendedores que aceitam afiliados (as páginas já carregadas). */
  products: CatalogProduct[];
  /** Quantos existem no servidor com o filtro atual (sem contar os seus). */
  total: number | null;
  hasMore: boolean;
  query: ExploreQuery;
  onQuery: (q: ExploreQuery) => void;
  kinds: string[];
  onMore: () => void;
  /** Links que você já tem, por produto. */
  linkByProduct: Map<string, AffiliateLink>;
  busyProductId: string | null;
  /** Produto aberto pelo link "Convite de afiliado" (`?product=`). */
  invited?: InvitedProduct | null;
  onDismissInvite?: () => void;
  onSeeProgram?: () => void;
  onAffiliate: (p: CatalogProduct) => void;
  onSeeLink: (p: CatalogProduct) => void;
  onRetry: () => void;
}

const pct = (p: CatalogProduct) => Number(p.affiliate_commission ?? 0) || COMMISSION_DEFAULT;

export function ExploreTab(p: ExploreTabProps) {
  const { query } = p;
  const filtering = query.q.trim() !== "" || query.kind !== "all";
  const firstLoad = p.loading && p.products.length === 0;

  return (
    <div className="mk-stack">
      {p.invited && <InviteSpot {...p} invited={p.invited} />}

      <div className="mk-bar">
        <div role="group" aria-label="Filtrar por tipo de produto" className="cn-chips mk-kinds">
          <button type="button" className="cn-chip" aria-pressed={query.kind === "all"} onClick={() => p.onQuery({ ...query, kind: "all" })}>Todos{query.kind === "all" && p.total !== null && <span className="cn-count">{p.total}</span>}</button>
          {p.kinds.map((k) => (
            <button key={k} type="button" className="cn-chip" aria-pressed={query.kind === k} onClick={() => p.onQuery({ ...query, kind: k })}>
              {DELIVERY_LABELS[k] ?? k}{query.kind === k && p.total !== null && <span className="cn-count">{p.total}</span>}
            </button>
          ))}
        </div>
        <div className="mk-bar-end">
          <SearchInput label="Buscar produto" value={query.q} onChange={(e) => p.onQuery({ ...query, q: e.target.value })} placeholder="Produto ou produtor" className="mk-search" />
          <Select aria-label="Ordenar produtos" className="mk-sort" value={query.sort} onValueChange={(v) => p.onQuery({ ...query, sort: v as ExploreSort })} options={SORTS} />
        </div>
      </div>

      {p.error && p.products.length === 0 ? (
        <Card><ErrorState title="Não foi possível carregar os produtos" onRetry={p.onRetry} /></Card>
      ) : firstLoad ? (
        <ul className="mk-shop" aria-busy="true">{Array.from({ length: 6 }, (_, i) => <li key={i} className="mk-shop-skel cn-skel" />)}</ul>
      ) : p.products.length === 0 ? (
        <Card>
          <EmptyState
            center
            title={filtering ? "Nenhum produto encontrado" : "Ainda não há produtos para divulgar"}
            text={filtering ? "Tente outro nome ou limpe o filtro." : "Quando outros vendedores abrirem o programa de afiliados, os produtos aparecem aqui."}
            actions={filtering ? <Button onClick={() => p.onQuery({ ...query, q: "", kind: "all" })}>Limpar filtros</Button> : undefined}
          />
        </Card>
      ) : (
        <>
          <ul className="mk-shop" aria-label="Produtos para divulgar">
            {p.products.map((x, i) => <ShopCard key={x.id} x={x} i={i} {...p} />)}
          </ul>
          {p.error && <Notice tone="bad" actions={<Button size="sm" onClick={p.onMore}>Tentar de novo</Button>}>Não deu para carregar mais produtos.</Notice>}
          {p.hasMore && !p.error && (
            <div className="mk-more">
              <Button busy={p.loading} onClick={p.onMore}>{p.loading ? "Carregando…" : "Carregar mais produtos"}</Button>
              {p.total !== null && <span>Mostrando {p.products.length} de {p.total}</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Cover({ x }: { x: CatalogProduct }) {
  return x.image_url
    ? <img src={x.image_url} alt="" loading="lazy" />
    : <span aria-hidden className="mk-shop-ini">{x.name.slice(0, 2).toUpperCase()}</span>;
}

function Cta({ x, linkByProduct, busyProductId, onAffiliate, onSeeLink, light }: Pick<ExploreTabProps, "linkByProduct" | "busyProductId" | "onAffiliate" | "onSeeLink"> & { x: CatalogProduct; light?: boolean }) {
  const link = linkByProduct.get(x.id);
  if (link) return <Button variant={light ? "glass" : "soft"} block icon={<Check aria-hidden />} onClick={() => onSeeLink(x)}>Copiar meu link</Button>;
  return (
    <Button variant={light ? "white" : "primary"} block bubble={light} busy={busyProductId === x.id} icon={<Link2 aria-hidden />} onClick={() => onAffiliate(x)}>
      {busyProductId === x.id ? "Criando link…" : "Quero divulgar"}
    </Button>
  );
}

function ShopCard({ x, i, hidden, ...p }: { x: CatalogProduct; i: number } & ExploreTabProps) {
  const c = pct(x);
  return (
    <li className="mk-shop-card cn-rise" style={{ "--d": Math.min(i, 8) } as CSSProperties}>
      <div className="mk-shop-cover">
        <Cover x={x} />
        <span className="mk-shop-pct"><b>{c}<sub>%</sub></b><span>de comissão</span></span>
      </div>
      <div className="mk-shop-body">
        <h3>{x.name}</h3>
        <p className="mk-shop-by">{x.display_name ? `Por ${x.display_name}` : "Produtor verificado"}{x.delivery_type && <em>{DELIVERY_LABELS[x.delivery_type] ?? x.delivery_type}</em>}</p>
        <dl className="mk-shop-nums">
          <div><dt>Preço</dt><dd><Money value={Number(x.price)} size="md" /></dd></div>
          <div data-gain><dt>Você ganha até</dt><dd><Money value={commissionOf(Number(x.price), c)} size="md" hidden={hidden} /></dd></div>
        </dl>
        <p className="mk-shop-note">Por venda, antes das taxas.</p>
        <div className="mk-shop-cta"><Cta x={x} {...p} /></div>
      </div>
    </li>
  );
}

/** Destaque do link "Convite de afiliado" que o produtor compartilha. */
function InviteSpot({ invited, onDismissInvite, onSeeProgram, hidden, ...p }: ExploreTabProps & { invited: InvitedProduct }) {
  const close = onDismissInvite && <IconButton label="Fechar o convite" size="sm" variant="glass" className="mk-inv-x" onClick={onDismissInvite}><X aria-hidden /></IconButton>;
  if (invited.state === "loading") return <div className="mk-inv mk-inv--skel cn-skel" aria-busy="true" />;
  if (invited.state === "own") {
    return <Notice tone="info" title="Este convite é de um produto seu" actions={onSeeProgram && <Button size="sm" onClick={onSeeProgram}>Ver meu programa</Button>}>Quem abrir o link do convite vê o produto aqui e pega o próprio link de afiliado. Você não pode divulgar o seu próprio produto.</Notice>;
  }
  if (invited.state !== "ok" || !invited.product) {
    return <Notice tone="warn" title="Este produto não aceita afiliados agora" actions={onDismissInvite && <Button size="sm" onClick={onDismissInvite}>Ver outros produtos</Button>}>O produtor encerrou o programa, pausou o produto ou o link do convite está incompleto. Veja abaixo outros produtos que pagam comissão.</Notice>;
  }
  const x = invited.product;
  const c = pct(x);
  return (
    <section className="mk-inv" aria-label="Convite de afiliado">
      {close}
      <div className="mk-inv-cover"><Cover x={x} /></div>
      <div className="mk-inv-main">
        <span className="cn-glasschip"><i />Convite de afiliado</span>
        <h2>{x.name}</h2>
        <p>{x.display_name ? `${x.display_name} convidou você para divulgar este produto.` : "O produtor convidou você para divulgar este produto."} Cada venda pelo seu link paga a comissão no seu saldo.</p>
      </div>
      <div className="mk-inv-side">
        <div className="mk-inv-pct"><b>{c}<sub>%</sub></b><span>de comissão</span></div>
        <p className="mk-inv-gain">Até <Money value={commissionOf(Number(x.price), c)} size="md" hidden={hidden} /> por venda de <Money value={Number(x.price)} /></p>
        <Cta x={x} light {...p} />
      </div>
    </section>
  );
}
