import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Dialog, Money, Notice, formatBRL } from "@/components/kit";
import { Cover, Figs, Rows, Tag, Timeline, Who, XSection, XState, int, plural, useLast } from "@/features/admin-content/parts";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { friendlyError } from "@/lib/friendlyError";
import { HoldDialog, type HoldTarget } from "./HoldDialog";
import { affiliateState, conversionLabel, dayLabel, historyLabel, linkState, parseAffiliateDetail, pctLabel, saleStatus, type AffiliateDetail, type AffiliateItem, type LinkRow } from "./affiliatesModel";

/** Raio-X do afiliado: links, vendas, comissão e a ação de pausar tudo ou um link só. */
export function AffiliateSheet({ id, seed, onClose }: { id: string | null; seed: AffiliateItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <SheetBody key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function SheetBody({ id, seed, open, onClose }: { id: string; seed: AffiliateItem | null; open: boolean; onClose: () => void }) {
  const [hold, setHold] = useState<HoldTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-affiliate-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_affiliate_detail" as never, { _user_id: id } as never);
      if (error) throw error;
      return parseAffiliateDetail(data);
    },
  });
  const d = q.data;
  const name = d?.affiliate.name ?? seed?.name ?? "Afiliado";
  const anyHeld = (d?.stats.links_held ?? 0) > 0;
  const canHold = !!d && d.links.some((l) => !l.hold_at);
  const holdAll = (h: boolean) => setHold({ affiliate: { id, name }, link: null, hold: h });
  const holdLink = (l: LinkRow, h: boolean) => setHold({ affiliate: { id, name }, link: { id: l.id, label: l.product_name ?? "Produto" }, hold: h });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={name} description={d?.affiliate.email ?? seed?.email ?? "Afiliado"}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {canHold && <Button variant="danger" onClick={() => holdAll(true)}>Pausar afiliado</Button>}
          {anyHeld && <Button variant="primary" onClick={() => holdAll(false)}>Liberar afiliado</Button>}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar o afiliado.") : null} what="o afiliado" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <Detail d={d} onHoldLink={holdLink} />}
      <HoldDialog target={hold} onClose={() => setHold(null)} />
    </Dialog>
  );
}

/** Link que o checkout ignora hoje, mesmo estando "ativo" para o afiliado. */
const ineffective = (l: LinkRow) => l.is_active && !l.hold_at && (l.product_deleted || l.product_status !== "active" || !l.product_open);

function Detail({ d, onHoldLink }: { d: AffiliateDetail; onHoldLink: (l: LinkRow, hold: boolean) => void }) {
  const x = d.stats;
  const st = affiliateState(x);
  const heldLinks = d.links.filter((l) => l.hold_at);
  const reason = heldLinks.find((l) => l.hold_reason)?.hold_reason ?? null;
  const since = heldLinks.map((l) => l.hold_at).filter((v): v is string => !!v).sort()[0] ?? null;

  return (
    <div className="ac-x">
      {heldLinks.length > 0 && (
        <Notice tone="bad" title={`${heldLinks.length === d.links.length ? "Todos os links estão pausados" : `${int(heldLinks.length)} ${heldLinks.length === 1 ? "link pausado" : "links pausados"} pela equipe`}${since ? ` desde ${dateLabel(since)}` : ""}. O afiliado não reativa e não cria link novo.`}>
          {reason && <span>Motivo: {reason}</span>}
        </Notice>
      )}

      <Who avatar={<Avatar name={d.affiliate.name} shape="soft" size="lg" />} name={d.affiliate.name} sub={d.affiliate.email ?? "Sem e-mail"}
        plain endLabel="Situação" endValue={<Tag tone={st.tone}>{st.label}</Tag>} />

      <XSection title="Resultado" aside="vendas pagas, sem simuladas">
        <Figs cols={4} items={[
          { label: "Vendas pagas", value: int(x.sales), sub: conversionLabel(x.sales, x.clicks), tone: "ok" },
          { label: "Vendido", value: <Money value={x.revenue} />, sub: "valor bruto" },
          { label: "Comissão", value: <Money value={x.commission} />, sub: x.reversed > 0 ? `${formatBRL(x.reversed)} estornados` : "já descontado o estorno" },
          { label: "Cliques", value: int(x.clicks), sub: `${int(x.links_active)} de ${int(x.links)} ${x.links === 1 ? "link no ar" : "links no ar"}` },
        ]} />
        <p className="ac-hint">
          A comissão cai no saldo do afiliado assim que a venda é paga. Reembolso total ou chargeback estornam; reembolso parcial ainda não reduz a comissão.
          {x.refunded > 0 && ` ${int(x.refunded)} ${x.refunded === 1 ? "venda foi estornada" : "vendas foram estornadas"}.`}
        </p>
      </XSection>

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Links" aside={d.links.length === 0 ? undefined : plural(d.links.length, "link", "links")}>
            {d.links.length === 0 ? <div className="ac-well"><p className="ac-empty-line">Este afiliado ainda não criou nenhum link.</p></div> : (
              <div className="ac-well ac-well--tight">
                <ul className="ac-rows">
                  {d.links.map((l) => {
                    const ls = linkState(l);
                    const label = l.product_name ?? "Produto sem nome";
                    return (
                      <li key={l.id} style={{ alignItems: "flex-start" }}>
                        <div className="ac-rows-main" style={{ alignItems: "flex-start" }}>
                          <Cover name={label} dim={!!l.hold_at || l.product_deleted} className="ac-link-cover" />
                          <div>
                            <b>{label}{l.product_deleted ? " (apagado)" : ""}</b>
                            <small>{l.seller_name}, comissão {pctLabel(l.commission_pct)}, {plural(l.clicks, "clique", "cliques")}, {plural(l.sales, "venda", "vendas")} (<Money value={l.commission} />)</small>
                            {ineffective(l) && <small className="ac-warn">O afiliado vê o link no ar, mas o checkout não paga comissão por ele.</small>}
                            {l.hold_reason && <small>Motivo: {l.hold_reason}</small>}
                            <span style={{ display: "inline-block", marginTop: 6 }}><Tag tone={ls.tone}>{ls.label}</Tag></span>
                          </div>
                        </div>
                        <div className="ac-rows-end">
                          <Button size="sm" variant={l.hold_at ? "soft" : "danger-quiet"} onClick={() => onHoldLink(l, !l.hold_at)} aria-label={`${l.hold_at ? "Liberar" : "Pausar"} o link de ${l.product_name ?? "produto"}`}>
                            {l.hold_at ? "Liberar" : "Pausar"}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </XSection>

          <XSection title="Últimas vendas" aside={d.sales.length >= 50 ? "50 mais recentes" : undefined}>
            <Rows empty="Nenhuma venda por este afiliado ainda."
              items={d.sales.map((t) => {
                const ss = saleStatus(t.status);
                return {
                  key: t.id, title: t.product_name ?? "Produto sem nome", sub: `${t.seller_name}, ${dayLabel(t.created_at)}`,
                  end: <><Tag tone={ss.tone}>{ss.label}</Tag><span style={{ textAlign: "right" }}><Money value={t.sale_amount} /><span className="ac-sub">comissão <Money value={t.commission_amount} /></span></span></>,
                };
              })} />
          </XSection>
        </div>

        <div className="ac-x-col">
          <XSection title="Histórico">
            <Timeline empty="Nenhuma ação da equipe registrada."
              items={d.history.map((h) => ({ id: h.id, title: historyLabel(h.action, h.links), when: `${dateLabel(h.created_at)}${h.admin_name ? `, ${h.admin_name}` : ""}`, text: h.reason }))} />
          </XSection>
        </div>
      </div>
    </div>
  );
}
