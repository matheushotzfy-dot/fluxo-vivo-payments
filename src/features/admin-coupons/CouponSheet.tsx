import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Dialog, DetailList, Money, Notice } from "@/components/kit";
import { Figs, Rows, Tag, Timeline, Who, XSection, XState, int, plural, useLast } from "@/features/admin-content/parts";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { saleStatus } from "@/features/admin-products/productsModel";
import { friendlyError } from "@/lib/friendlyError";
import { HoldDialog, type HoldTarget } from "./HoldDialog";
import { dayLabel, discountLabel, expiryLabel, historyLabel, isFullDiscount, parseCouponDetail, stateInfo, usesLabel, type CouponDetail, type CouponItem } from "./couponsModel";

/** Raio-X do cupom: uso real, desconto dado, vendas e a ação de pausar ou liberar. */
export function CouponSheet({ id, seed, onClose }: { id: string | null; seed: CouponItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <SheetBody key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function SheetBody({ id, seed, open, onClose }: { id: string; seed: CouponItem | null; open: boolean; onClose: () => void }) {
  const [hold, setHold] = useState<HoldTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-coupon-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_coupon_detail" as never, { _id: id } as never);
      if (error) throw error;
      return parseCouponDetail(data);
    },
  });
  const d = q.data;
  const head = d?.coupon ?? seed;
  const sellerName = d?.seller.name ?? seed?.seller_name ?? "Seller";
  const held = !!d?.coupon.hold_at;
  const start = (h: boolean) => { if (d) setHold({ coupon: { id: d.coupon.id, code: d.coupon.code, seller_name: sellerName }, hold: h }); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={head?.code ?? "Cupom"}
      description={`${sellerName}${head?.created_at ? `, criado em ${dateLabel(head.created_at)}` : ""}`}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {d && !held && <Button variant="danger" onClick={() => start(true)}>Pausar cupom</Button>}
          {d && held && <Button variant="primary" onClick={() => start(false)}>Liberar cupom</Button>}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar o cupom.") : null} what="o cupom" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <Detail d={d} />}
      <HoldDialog target={hold} onClose={() => setHold(null)} />
    </Dialog>
  );
}

function Detail({ d }: { d: CouponDetail }) {
  const { coupon: c, seller: s, stats: x, product: p } = d;
  const st = stateInfo(c.state);
  const expiry = expiryLabel(c);
  const full = isFullDiscount(c);

  return (
    <div className="ac-x">
      {c.hold_at && (
        <Notice tone="bad" title={`Pausado pela equipe em ${dateLabel(c.hold_at)}. O seller não consegue ativar de novo.`}>
          {c.hold_reason && <span>Motivo: {c.hold_reason}</span>}
        </Notice>
      )}
      {full && !c.hold_at && <Notice tone="warn">Cupom de 100%: quem usa leva {p ? "o produto" : "qualquer produto do seller"} de graça. Confira se isso foi combinado com o seller.</Notice>}

      <div className="ac-ticket" data-off={c.state !== "active" || undefined}>
        <div className="ac-ticket-v"><strong>{discountLabel(c)}</strong><span>de desconto</span></div>
        <div className="ac-ticket-main">
          <span className="ac-ticket-code" aria-hidden>{c.code}</span>
          <div className="ac-ticket-meta">
            <span>{st.label}</span>
            <span>{expiry ?? "Sem validade"}</span>
            <span>Criado em {dayLabel(c.created_at)}</span>
          </div>
        </div>
      </div>

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Uso" aside="não conta venda simulada">
            <Figs cols={2} items={[
              { label: "Vendas pagas", value: int(x.sales), sub: plural(x.buyers, "comprador", "compradores"), tone: "ok" },
              { label: "Desconto dado", value: <Money value={x.discount} />, tone: x.discount > 0 ? "warn" : undefined },
              { label: "Vendido com o cupom", value: <Money value={x.gross} />, sub: "já com o desconto" },
              { label: "Usos reservados", value: <span className="ac-num" style={{ fontSize: 17 }}>{usesLabel(c)}</span>, sub: x.open_reservations > 0 ? `${int(x.open_reservations)} aguardando Pix` : "nenhum aguardando" },
            ]} />
            <p className="ac-hint">
              O uso é reservado quando o comprador gera o Pix e volta para o cupom se o pagamento não acontece ({int(x.lost)} {x.lost === 1 ? "voltou" : "voltaram"}).
              {x.refunds + x.chargebacks > 0 && ` ${int(x.refunds)} ${x.refunds === 1 ? "reembolso" : "reembolsos"} e ${int(x.chargebacks)} ${x.chargebacks === 1 ? "chargeback" : "chargebacks"} com este cupom.`}
              {x.simulated > 0 && ` ${int(x.simulated)} ${x.simulated === 1 ? "venda simulada" : "vendas simuladas"} fora das contas.`}
            </p>
          </XSection>

          <XSection title="Últimas vendas" aside={d.sales.length >= 50 ? "50 mais recentes" : undefined}>
            <Rows empty="Ninguém comprou com este cupom ainda."
              items={d.sales.map((t) => {
                const ss = saleStatus(t.status);
                const who = t.buyer_name ?? t.buyer_email ?? "Comprador sem identificação";
                return {
                  key: t.id, lead: <Avatar name={who} shape="soft" size="sm" />, title: who,
                  sub: t.buyer_name && t.buyer_email ? t.buyer_email : dayLabel(t.created_at),
                  end: <>{t.simulated && <Tag tone="info">Simulada</Tag>}<Tag tone={ss.tone}>{ss.label}</Tag><span style={{ textAlign: "right" }}><Money value={t.amount} />{t.discount_amount > 0 && <span className="ac-sub">−<Money value={t.discount_amount} /></span>}</span></>,
                };
              })} />
          </XSection>
        </div>

        <div className="ac-x-col">
          <XSection title="Regras do cupom">
            <div className="ac-well ac-well--tight">
              <DetailList items={[
                { label: "Vale para", value: p ? `${p.name}${p.deleted ? " (apagado)" : ""}` : "Todos os produtos do seller" },
                { label: "Ofertas adicionais", value: c.apply_to_bumps ? "O desconto vale também nelas" : "Só no produto principal" },
                { label: "Validade", value: expiry ?? "Sem validade" },
                { label: "Limite de usos", value: c.max_uses == null ? "Sem limite" : int(c.max_uses) },
              ]} />
            </div>
          </XSection>

          <XSection title="Seller">
            <Who avatar={<Avatar name={s.name} shape="soft" />} name={s.name} sub={s.email ?? "sem e-mail"} />
          </XSection>

          <XSection title="Histórico">
            <Timeline empty="Nenhuma ação da equipe registrada."
              items={d.history.map((h) => ({ id: h.id, title: historyLabel(h.action), when: `${dateLabel(h.created_at)}${h.admin_name ? `, ${h.admin_name}` : ""}`, text: h.reason }))} />
          </XSection>
        </div>
      </div>
    </div>
  );
}
