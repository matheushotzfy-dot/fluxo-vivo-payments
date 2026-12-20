/**
 * Cupons: códigos de desconto do vendedor.
 * O checkout valida tudo no servidor (validate_coupon); aqui só criamos, editamos e acompanhamos.
 */
import { useMemo, useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus, Repeat2, Ticket } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useCoupons, useProducts } from "@/hooks/useQueryData";
import { Seo } from "@/components/Seo";
import { getCheckoutLink } from "@/components/products/productPresentation";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { Button, Card, CnRoot, ConfirmDialog, ErrorState, Icon, MetricStrip, Money, PageHeader, formatBRL, SearchInput, Segmented } from "@/components/kit";
import { fetchAllPages } from "@/components/marketing/paged";
import "@/components/marketing/marketing.css";
import { CouponDialog, type CouponFormValues, type CouponSaveResult } from "@/components/marketing/CouponDialog";
import { CouponsLedger } from "@/components/marketing/CouponsLedger";
import { couponErrorMessage, couponState, endOfDayIso, toDateInput, type Coupon } from "@/components/marketing/couponMeta";

type Filter = "all" | "active" | "paused" | "closed";
const PAID = ["approved", "paid", "completed"];
type DialogState = { mode: "create" | "edit" | "duplicate"; coupon: Coupon | null } | null;

async function copyText(text: string, ok: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(ok);
  } catch {
    toast.error("Não foi possível copiar. Selecione e copie manualmente.");
  }
}

export default function Cupons() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { hidden } = usePrivacyMode();
  const { data: products = [] } = useProducts();
  const { data: coupons = [], isLoading, isError, refetch } = useCoupons();

  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const now = Date.now();
  const sellable = useMemo(() => products.filter((p) => p.status !== "draft").map((p) => ({ id: p.id, name: p.name, price: Number(p.price), status: p.status })), [products]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const takenCodes = useMemo(() => coupons.map((c) => c.code.toUpperCase()), [coupons]);

  const productName = (id: string | null) => (id ? productById.get(id)?.name ?? "Produto removido" : "Todos os produtos");
  const productLink = (id: string | null) => {
    const p = id ? productById.get(id) : undefined;
    return p?.checkout_url ? getCheckoutLink(p.checkout_url) : "";
  };

  // Quanto cada cupom vendeu: vendas pagas (não simuladas) com o cupom, somadas em páginas.
  const salesQ = useQuery({
    queryKey: ["coupon-sales", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { rows, capped } = await fetchAllPages<{ coupon_id: string | null; amount: number }>((from, to) =>
        supabase.from("transactions").select("coupon_id, amount").eq("user_id", user!.id).not("coupon_id", "is", null)
          .in("status", PAID).eq("is_simulated", false).order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to));
      // Objeto simples (não Map): o cache das consultas pode ser guardado como JSON.
      const by: Record<string, number> = {};
      let total = 0;
      for (const r of rows) {
        if (!r.coupon_id) continue;
        const v = Number(r.amount) || 0;
        total += v;
        by[r.coupon_id] = (by[r.coupon_id] ?? 0) + v;
      }
      return { total, count: rows.length, by, capped };
    },
  });

  const stats = useMemo(() => {
    const usable = coupons.filter((c) => couponState(c, now) === "active");
    const uses = coupons.reduce((s, c) => s + Number(c.current_uses || 0), 0);
    const discount = coupons.reduce((s, c) => s + Number(c.total_discount_amount || 0), 0);
    const ranked = [...coupons].filter((c) => c.current_uses > 0).sort((a, b) => b.current_uses - a.current_uses);
    const soon = usable.filter((c) => c.expires_at && new Date(c.expires_at).getTime() - now <= 7 * 864e5);
    return { usable: usable.length, uses, discount, usedCoupons: ranked.length, top: ranked.slice(0, 3), soon };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons]);

  const counts = useMemo(() => ({
    all: coupons.length,
    active: coupons.filter((c) => couponState(c, now) === "active").length,
    paused: coupons.filter((c) => ["paused", "held"].includes(couponState(c, now))).length,
    closed: coupons.filter((c) => ["expired", "exhausted"].includes(couponState(c, now))).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [coupons]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons.filter((c) => {
      const st = couponState(c, now);
      if (filter === "active" && st !== "active") return false;
      if (filter === "paused" && st !== "paused" && st !== "held") return false;
      if (filter === "closed" && st !== "expired" && st !== "exhausted") return false;
      if (!q) return true;
      return c.code.toLowerCase().includes(q) || productName(c.product_id).toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons, filter, search, productById]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["coupons"], exact: false });

  const save = async (v: CouponFormValues): Promise<CouponSaveResult> => {
    if (!user || !dialog) return { ok: false, message: "Sua sessão expirou. Entre de novo para continuar." };
    const editing = dialog.mode === "edit" && dialog.coupon;
    const fields = {
      discount_type: v.type,
      discount_value: v.value,
      product_id: v.productId,
      max_uses: v.maxUses,
      apply_to_bumps: v.applyToBumps,
    };

    if (editing) {
      const original = dialog.coupon!;
      // Só mexe na validade quando o dia mudou, para não trocar o horário de um cupom que já existe.
      const keepsExpiry = toDateInput(original.expires_at) === v.expires;
      const patch = { ...fields, ...(keepsExpiry ? {} : { expires_at: v.expires ? endOfDayIso(v.expires) : null }) };
      const { error } = await supabase.from("coupons").update(patch).eq("id", original.id).eq("user_id", user.id);
      if (error) return { ok: false, message: couponErrorMessage(error, "Não foi possível salvar o cupom. Tente de novo.") };
      toast.success(`Cupom ${original.code} atualizado.`);
    } else {
      const { error } = await supabase.from("coupons").insert({
        ...fields, user_id: user.id, code: v.code, expires_at: v.expires ? endOfDayIso(v.expires) : null,
      });
      if (error) {
        const message = couponErrorMessage(error, "Não foi possível criar o cupom. Tente de novo.");
        return { ok: false, field: message.startsWith("Você já tem") ? "code" : undefined, message };
      }
      toast.success(`Cupom ${v.code} criado.`);
    }
    setDialog(null);
    void refresh();
    return { ok: true };
  };

  const toggle = async (c: Coupon) => {
    if (!user || busyId) return;
    if (c.admin_hold_at) { toast.error(couponErrorMessage({ message: "A equipe pausou este cupom" }, "")); return; }
    setBusyId(c.id);
    const next = !c.is_active;
    const { error } = await supabase.from("coupons").update({ is_active: next }).eq("id", c.id).eq("user_id", user.id);
    setBusyId(null);
    if (error) { toast.error(couponErrorMessage(error, "Não foi possível alterar o cupom. Tente de novo.")); return; }
    toast.success(next ? `Cupom ${c.code} reativado.` : `Cupom ${c.code} pausado.`);
    void refresh();
  };

  const confirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from("coupons").delete().eq("id", deleteTarget.id).eq("user_id", user.id);
    setDeleting(false);
    if (error) { toast.error(couponErrorMessage(error, "Não foi possível excluir o cupom. Tente de novo.")); return; }
    toast.success(`Cupom ${deleteTarget.code} excluído.`);
    setDeleteTarget(null);
    void refresh();
  };

  const clearFilters = () => { setFilter("all"); setSearch(""); };
  const sold = salesQ.data;
  const topMax = Math.max(1, ...stats.top.map((c) => c.current_uses));
  const perReal = sold && stats.discount > 0 ? sold.total / stats.discount : null;

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="Cupons | CoinPag" description="Códigos de desconto para o seu checkout." path="/vendas/cupons" noindex />
      <main className="cn-page mk-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Cupons"
          subtitle={<>Um código de desconto para campanhas e parcerias. O cliente digita no checkout e você vê <b>quanto cada cupom rendeu</b>.</>}
          actions={!isError && <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setDialog({ mode: "create", coupon: null })}>Novo cupom</Button>}
        />
        <SectionTabs section="growth" className="mk-nav cn-rise" />

        {isError ? (
          <Card><ErrorState title="Não foi possível carregar os cupons" text="Confira sua conexão e tente de novo. Seus cupons continuam salvos." onRetry={() => void refetch()} /></Card>
        ) : (
          <>
            <div className="cn-grid">
              <section className="mk-hero cn-col-7 cn-rise" style={{ "--d": 1 } as CSSProperties} aria-label="O que os cupons venderam">
                <div className="mk-hero-main">
                  <span className="cn-glasschip"><i />Vendido com cupom</span>
                  <div className="mk-hero-amount">
                    {isLoading || salesQ.isLoading ? <span className="mk-hero-skel" /> : sold ? <Money size="xl" value={sold.total} /> : <span className="mk-hero-dash">—</span>}
                  </div>
                  <p className="mk-hero-sub">
                    {salesQ.isError ? (
                      <>Não deu para somar as vendas agora. <button type="button" className="mk-hero-link" onClick={() => void salesQ.refetch()}>Tentar de novo</button></>
                    ) : sold ? (
                      <>
                        <span>em <b>{sold.count.toLocaleString("pt-BR")}</b> {sold.count === 1 ? "venda paga" : "vendas pagas"} que usaram um código</span>
                      </>
                    ) : <span>Conta as vendas pagas que usaram um cupom.</span>}
                  </p>
                  {sold?.capped && <p className="mk-hero-note">Soma parcial: há mais vendas com cupom do que conseguimos somar aqui.</p>}
                  {perReal !== null && perReal > 0 && (
                    <div className="mk-hero-foot">
                      <span className="mk-hero-up"><Icon name="arrow-up" size={14} />Cada R$ 1 de desconto trouxe {formatBRL(perReal)}</span>
                    </div>
                  )}
                </div>
                <div className="mk-hero-rank cn-glass" aria-label="Cupons mais usados">
                  <p className="mk-hero-rank-h"><span>Mais usados</span><b>{stats.uses.toLocaleString("pt-BR")} {stats.uses === 1 ? "resgate" : "resgates"}</b></p>
                  {stats.top.length === 0 ? (
                    <p className="mk-hero-rank-empty">{coupons.length === 0 ? "Crie um cupom e divulgue o código." : "Aparece aqui com o primeiro resgate."}</p>
                  ) : (
                    <ol>
                      {stats.top.map((c, i) => (
                        <li key={c.id}>
                          <span className="mk-hero-rank-n">{i + 1}</span>
                          <span className="mk-hero-rank-c">
                            <span><b>{c.code}</b><em>{c.current_uses.toLocaleString("pt-BR")}</em></span>
                            <i style={{ width: `${Math.max(8, (c.current_uses / topMax) * 100)}%` }} />
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </section>

              <div className="cn-col-5 cn-rise" style={{ "--d": 2 } as CSSProperties}>
                <MetricStrip
                  label="Resumo dos cupons"
                  className="mk-tiles"
                  items={[
                    { label: "Desconto dado", icon: <Icon name="tag" />, tone: "blue", loading: isLoading, value: <Money size="lg" value={stats.discount} />, foot: stats.discount > 0 ? "abatido de vendas pagas" : "nenhuma venda usou cupom" },
                    { label: "Resgates", icon: <Repeat2 aria-hidden />, tone: "sky", loading: isLoading, value: stats.uses.toLocaleString("pt-BR"), foot: stats.uses === 0 ? "ninguém usou ainda" : `em ${stats.usedCoupons} ${stats.usedCoupons === 1 ? "cupom" : "cupons"}` },
                    { label: "Cupons ativos", icon: <Ticket aria-hidden />, tone: "teal", loading: isLoading, value: String(stats.usable), foot: coupons.length === 0 ? "nenhum criado" : `de ${coupons.length} ${coupons.length === 1 ? "criado" : "criados"}` },
                    { label: "Vencem em 7 dias", icon: <CalendarClock aria-hidden />, tone: "amber", loading: isLoading, value: String(stats.soon.length), foot: stats.soon.length === 0 ? "nada perto de vencer" : stats.soon.slice(0, 2).map((c) => c.code).join(", ") },
                  ]}
                />
              </div>
            </div>

            <div className="mk-bar cn-rise" style={{ "--d": 3 } as CSSProperties}>
              <Segmented<Filter>
                label="Filtrar cupons por situação"
                value={filter}
                onChange={setFilter}
                items={[
                  { value: "all", label: "Todos", count: counts.all },
                  { value: "active", label: "Ativos", count: counts.active },
                  { value: "paused", label: "Pausados", count: counts.paused },
                  { value: "closed", label: "Encerrados", count: counts.closed },
                ]}
              />
              <SearchInput label="Buscar cupom" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Código ou produto" className="mk-search" />
            </div>

            <CouponsLedger
              coupons={shown}
              productName={productName}
              productLink={productLink}
              soldBy={sold?.by ?? null}
              loading={isLoading}
              filtering={coupons.length > 0}
              busyId={busyId}
              onCreate={() => setDialog({ mode: "create", coupon: null })}
              onEdit={(c) => setDialog({ mode: "edit", coupon: c })}
              onDuplicate={(c) => setDialog({ mode: "duplicate", coupon: c })}
              onToggle={(c) => void toggle(c)}
              onDelete={setDeleteTarget}
              onCopyCode={(c) => void copyText(c.code, `Código ${c.code} copiado.`)}
              onCopyLink={(c) => void copyText(`${productLink(c.product_id)}?cupom=${encodeURIComponent(c.code)}`, "Link com o desconto copiado.")}
              onClearFilters={clearFilters}
            />
          </>
        )}
      </main>

      <CouponDialog
        open={!!dialog}
        onOpenChange={(o) => { if (!o) setDialog(null); }}
        mode={dialog?.mode ?? "create"}
        coupon={dialog?.coupon}
        products={sellable}
        takenCodes={takenCodes}
        onSave={save}
      />

      <ConfirmDialog
        open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }} busy={deleting} tone="danger"
        title="Excluir este cupom?" confirmLabel="Excluir cupom" cancelLabel="Manter cupom"
        description={
          <>
            O código <b className="cn-code">{deleteTarget?.code}</b> deixa de funcionar no checkout.
            {deleteTarget && deleteTarget.current_uses > 0 ? ` As vendas que já usaram o cupom continuam como estão, mas o histórico de ${deleteTarget.current_uses} ${deleteTarget.current_uses === 1 ? "resgate" : "resgates"} some daqui.` : ""}
            {" "}Se só quer parar de oferecer, pause o cupom em vez de excluir.
          </>
        }
        onConfirm={() => void confirmDelete()}
      />
    </CnRoot>
  );
}

