import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Dialog, Icon, IconChip, MixBar, Money, Notice, type MixPart } from "@/components/kit";
import { Cover, Figs, Rows, Tag, Timeline, Who, XSection, XState, int, plural, useLast } from "@/features/admin-content/parts";
import { dateLabel, typeLabel } from "@/features/admin-disputes/disputesModel";
import { getCheckoutLink } from "@/components/products/productPresentation";
import { friendlyError } from "@/lib/friendlyError";
import { openExternal } from "@/lib/safeUrl";
import { ModerationDialog, type ModerationTarget } from "./ModerationDialog";
import {
  CLASS_INFO, CLASS_NOTE, actionIsDanger, actionLabel, approvalRate, availableActions, historyLabel, isDeleted, paymentLabel, parseProductDetail, saleStatus, shortId, statusInfo,
  type Classification, type ProductAction, type ProductDetail, type ProductItem,
} from "./productsModel";

/** Raio-X do produto: o que o admin precisa ver para aprovar, e as ações. Lê tudo de uma vez do servidor. */
export function ProductSheet({ id, seed, onClose }: { id: string | null; seed: ProductItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <SheetBody key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function SheetBody({ id, seed, open, onClose }: { id: string; seed: ProductItem | null; open: boolean; onClose: () => void }) {
  const [mod, setMod] = useState<ModerationTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-product-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_product_detail" as never, { _id: id } as never);
      if (error) throw error;
      return parseProductDetail(data);
    },
  });
  const d = q.data;
  const p = d?.product;
  const head = p ?? seed;
  const sellerName = d?.seller.name ?? seed?.seller_name ?? "Seller";
  const actions = p ? availableActions(p) : [];
  const primary: ProductAction | undefined = actions.find((a) => a === "approve" || a === "restore");
  const others = actions.filter((a) => a !== primary);
  const start = (action: ProductAction) => { if (p) setMod({ product: { id: p.id, name: p.name, status: p.status, deleted_at: p.deleted_at, seller_name: sellerName }, action }); };
  const checkoutLink = p?.checkout_url && !isDeleted(p) && p.status === "active" ? getCheckoutLink(p.checkout_url) : "";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={head?.name ?? "Produto"}
      description={`${sellerName}${head?.created_at ? `, criado em ${dateLabel(head.created_at)}` : ""}`}
      footerLead={p ? <span className="ac-id">Código do produto {shortId(p.id)}</span> : undefined}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {checkoutLink && <Button variant="ghost" icon={<ExternalLink size={15} />} onClick={() => openExternal(checkoutLink)}>Abrir checkout</Button>}
          {others.map((a) => <Button key={a} variant={actionIsDanger(a) ? "danger-quiet" : "secondary"} onClick={() => start(a)}>{p ? actionLabel(a, p) : ""}</Button>)}
          {primary && p && <Button variant="primary" onClick={() => start(primary)}>{actionLabel(primary, p)}</Button>}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar o produto.") : null} what="o produto" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <Detail d={d} onChanged={() => void q.refetch()} />}
      <ModerationDialog target={mod} onClose={() => setMod(null)} />
    </Dialog>
  );
}

const DELIVERY: Record<string, string> = { digital: "Entrega digital", file: "Entrega por arquivo", course: "Área de membros", physical: "Produto físico", link: "Entrega por link" };
const METHOD_TONE: Record<string, MixPart["tone"]> = { pix: "teal", credit_card: "navy", card: "navy", boleto: "amber" };

function Detail({ d, onChanged }: { d: ProductDetail; onChanged: () => void }) {
  const { product: p, seller: s, stats: x } = d;
  const rate = approvalRate(x.sales, x.attempts);
  const deleted = isDeleted(p);
  const st = statusInfo(p);
  const showReason = p.rejection_reason && (deleted || p.status !== "active");
  const flags = [
    { on: p.pix, label: "Pix" }, { on: p.card, label: "Cartão" }, { on: p.boleto, label: "Boleto" },
    { on: p.timer !== null, label: p.timer !== null ? `Cronômetro de ${p.timer} min` : "Cronômetro" },
    { on: p.guarantee, label: "Garantia" }, { on: p.address_required, label: "Pede endereço" },
    { on: p.affiliate_enabled, label: `Afiliados (${p.affiliate_commission}%)` }, { on: p.co_production_enabled, label: "Coprodução" },
    { on: p.upsell_enabled, label: "Upsell" }, { on: p.downsell_enabled, label: "Downsell" },
  ];
  const off = flags.filter((f) => !f.on);

  return (
    <div className="ac-x">
      {p.status === "pending_review" && !deleted && <Notice tone="warn">Esperando a sua análise. Enquanto isso o checkout não vende este produto.</Notice>}
      {showReason && <Notice tone={deleted ? "bad" : "info"}><b>Último motivo registrado:</b> {p.rejection_reason}</Notice>}

      <div className="ac-x-hero">
        <Cover url={p.image_url} name={p.name} dim={deleted} />
        <div className="ac-x-hero-main">
          <span className="ac-tags">
            <Tag tone={st.tone}>{st.label}</Tag>
            <Tag tone={CLASS_INFO[p.classification].tone}>{CLASS_INFO[p.classification].label}</Tag>
            <span className="cn-tag">{DELIVERY[p.delivery_type ?? "digital"] ?? `Entrega: ${p.delivery_type}`}</span>
          </span>
          <div className="ac-x-figure"><Money size="xl" value={p.price} /><small>preço no checkout</small></div>
          <Who avatar={<Avatar name={s.name} shape="soft" />} name={s.name} sub={[s.email, s.phone].filter(Boolean).join(", ") || "sem contato"}
            endLabel="Documento" endValue={s.document_masked ?? "—"} />
        </div>
      </div>

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Vendas" aside="vendas reais, sem simulações">
            <Figs items={[
              { label: "Vendas pagas", value: int(x.sales), sub: x.attempts === 0 ? "nenhuma tentativa" : `${int(x.attempts)} tentativas${rate !== null ? `, ${String(rate).replace(".", ",")}% pagas` : ""}`, tone: "ok" },
              { label: "Faturado", value: <Money value={x.gross} />, sub: <>líquido <Money value={x.net} /></> },
              { label: "Taxas pagas", value: <Money value={x.fees} /> },
              { label: "Reembolsado", value: <Money value={x.refunded} />, sub: x.refunds > 0 ? plural(x.refunds, "venda", "vendas") : "nenhum", tone: x.refunds > 0 ? "warn" : undefined },
              { label: "Chargebacks", value: int(x.chargebacks), sub: x.chargebacks > 0 ? <Money value={x.chargeback_amount} /> : "nenhum", tone: x.chargebacks > 0 ? "bad" : undefined },
              { label: "Aguardando", value: int(x.pending), sub: x.failed > 0 ? `${int(x.failed)} recusadas ou expiradas` : "pagamento pendente" },
            ]} />
          </XSection>

          {d.methods.length > 0 && (
            <XSection title="Como pagam">
              <div className="ac-well">
                <MixBar label="Vendas por forma de pagamento" parts={d.methods.map((m) => ({ key: paymentLabel(m.method), value: m.gross, tone: METHOD_TONE[m.method] }))} />
                <ul className="ac-rows" style={{ marginTop: 8 }}>
                  {d.methods.map((m) => (
                    <li key={m.method}>
                      <div className="ac-rows-main"><IconChip size="sm" tone={m.method === "pix" ? "teal" : m.method === "boleto" ? "amber" : "blue"}><Icon name={m.method === "pix" ? "pix" : m.method === "boleto" ? "boleto" : "card"} /></IconChip>
                        <div><b>{paymentLabel(m.method)}</b><small>{plural(m.count, "venda", "vendas")}</small></div></div>
                      <div className="ac-rows-end"><Money value={m.gross} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            </XSection>
          )}

          <XSection title="Vendas recentes" aside={d.recent_sales.length > 0 ? `as ${d.recent_sales.length} mais novas` : undefined}>
            <Rows empty="Este produto ainda não teve nenhuma tentativa de compra."
              items={d.recent_sales.map((t) => {
                const ss = saleStatus(t.status);
                return { key: t.id, lead: <Avatar name={t.buyer || "Comprador"} shape="soft" size="sm" />, title: t.buyer || "Comprador", sub: `${paymentLabel(t.payment_method)}, ${dateLabel(t.created_at)}`, end: <><Money value={t.amount} /><Tag tone={ss.tone}>{ss.label}</Tag></> };
              })} />
          </XSection>

          {d.disputes.total > 0 && (
            <XSection title="Disputas" aside={<>{int(d.disputes.total)} no total, <Money value={d.disputes.amount} /> contestados{d.disputes.open > 0 ? `, ${d.disputes.open} em aberto` : ""}</>}>
              <Rows items={d.disputes.items.map((x2) => ({ key: x2.id, lead: <IconChip size="sm" tone="coral"><Icon name="shield" /></IconChip>, title: typeLabel(x2.type), sub: dateLabel(x2.created_at), end: <Money value={x2.amount} /> }))} />
            </XSection>
          )}

          <XSection title="Descrição que o comprador lê">
            <div className="ac-well">{p.description.trim() ? <p className="ac-text ac-text--scroll">{p.description}</p> : <p className="ac-empty-line">O seller não escreveu descrição.</p>}</div>
          </XSection>
        </div>

        <div className="ac-x-col">
          <XSection title="Classificação" aside={`${int(s.products_total)} ${s.products_total === 1 ? "produto" : "produtos"} na conta`}>
            <div className="ac-well"><ClassPicker productId={p.id} value={p.classification} onChanged={onChanged} /></div>
          </XSection>

          <XSection title="Checkout">
            <div className="ac-well">
              <ul className="ac-flags">{flags.map((f) => <li key={f.label} className="ac-flag" data-off={!f.on || undefined}>{f.label}</li>)}</ul>
              {off.length > 0 && <p className="ac-hint">Desligado: {off.map((f) => f.label).join(", ")}.</p>}
              {(p.upsell_enabled || p.downsell_enabled) && <p className="ac-hint">Upsell e downsell ficam salvos, mas o checkout público ainda não os mostra.</p>}
            </div>
          </XSection>

          <XSection title="Ligado ao produto">
            <Rows items={[
              { key: "bumps", lead: <IconChip size="sm" tone="sky"><Icon name="bag" /></IconChip>, title: "Order bumps", sub: d.bumps.length === 0 ? "Nenhum" : d.bumps.map((b) => `${b.name}${b.is_active ? "" : " (desligado)"}`).join("; "), end: d.bumps.length > 0 ? <span className="ac-num">{d.bumps.length}</span> : undefined },
              { key: "aff", lead: <IconChip size="sm" tone="amber"><Icon name="megaphone" /></IconChip>, title: "Afiliados", sub: d.affiliate.sales === 0 ? "Nenhuma venda" : `${plural(d.affiliate.sales, "venda", "vendas")}, comissão`, end: d.affiliate.sales > 0 ? <Money value={d.affiliate.commission} /> : undefined },
              { key: "course", lead: <IconChip size="sm" tone="navy"><Icon name="box" /></IconChip>, title: "Área de membros", sub: d.courses.length === 0 ? "Sem curso" : d.courses.map((c) => `${c.title}${c.is_published ? "" : " (rascunho)"}`).join("; ") },
            ]} />
          </XSection>

          <XSection title="Histórico">
            <Timeline empty="Nenhuma ação da equipe registrada."
              items={d.history.map((h) => ({ id: h.id, title: historyLabel(h), when: `${dateLabel(h.created_at)}${h.admin_name ? `, ${h.admin_name}` : ""}`, text: h.reason }))} />
          </XSection>
        </div>
      </div>
    </div>
  );
}

/** White, Gray, Black: marcação interna de risco. Grava na hora (sem senha) e fica no histórico. */
function ClassPicker({ productId, value, onChanged }: { productId: string; value: Classification; onChanged?: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: async (next: Classification) => {
      const { error } = await supabase.rpc("admin_set_product_classification" as never, { _id: productId, _class: next, _note: null } as never);
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      toast.success(`Classificado como ${CLASS_INFO[next].label}.`);
      void qc.invalidateQueries({ queryKey: ["admin-products"] });
      void qc.invalidateQueries({ queryKey: ["admin-product-detail", productId] });
      onChanged?.();
    },
    onError: (e) => toast.error(friendlyError(e, "Não foi possível mudar a classificação. Nada mudou.")),
  });
  return (
    <>
      <div role="radiogroup" aria-label="Classificação do produto" className="ac-radio">
        {(Object.keys(CLASS_INFO) as Classification[]).map((c) => {
          const on = value === c;
          return (
            <button key={c} type="button" role="radio" aria-checked={on} data-c={c} disabled={m.isPending} title={CLASS_INFO[c].hint} onClick={() => { if (!on) m.mutate(c); }}>
              <i aria-hidden />{CLASS_INFO[c].label}
            </button>
          );
        })}
      </div>
      <p className="ac-hint">{CLASS_NOTE}</p>
    </>
  );
}
