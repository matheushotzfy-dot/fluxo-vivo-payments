/**
 * Coproduções: o dono convida outro produtor para dividir o valor líquido das vendas de um produto;
 * o convidado aceita ou recusa. A divisão em si roda no servidor (apply_transaction_splits) e só vale
 * para convites aceitos com a conta do parceiro vinculada (co_producer_user_id).
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Handshake, Hourglass, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useProducts } from "@/hooks/useQueryData";
import { Seo } from "@/components/Seo";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import {
  Button, Card, CnRoot, ConfirmDialog, EmptyState, ErrorState, Icon, MetricStrip, Money, Notice, PageHeader, SearchInput, Segmented, Skeleton, Toolbar, formatBRL,
} from "@/components/kit";
import { Thumb } from "@/components/marketing/Thumb";
import { fetchAllPages } from "@/components/marketing/paged";
import "@/components/marketing/marketing.css";
import { CoLedger, type CoRow } from "@/components/marketing/CoLedger";
import { InviteDialog, type InviteSaveResult, type InviteTarget, type InviteValues } from "@/components/marketing/InviteDialog";
import { copyText } from "@/components/seller-ui/copy";
import {
  coErrorMessage, coState, directionOf, holdsProduct, partnerCode, yourPct, type CoDirection, type CoProduction, type CoState,
} from "@/components/marketing/coproMeta";

type DirFilter = "all" | CoDirection;
type Confirm = { kind: "cancel" | "end" | "reject" | "leave"; row: CoRow } | null;

interface PartnerProduct { id: string; name: string; price: number; image_url: string | null; display_name: string | null }

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export default function Coproducoes() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { hidden } = usePrivacyMode();
  const { data: products = [], isLoading: loadingProducts } = useProducts();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [list, setList] = useState<CoProduction[]>([]);
  const [others, setOthers] = useState<Map<string, PartnerProduct>>(new Map());
  const [received, setReceived] = useState<number | null>(null);
  const [passed, setPassed] = useState<number | null>(null);
  const [ledgerCapped, setLedgerCapped] = useState(false);

  const [dir, setDir] = useState<DirFilter>("all");
  const [q, setQ] = useState("");
  const [invite, setInvite] = useState<InviteTarget | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const email = (user?.email ?? "").toLowerCase();

  const load = useCallback(async () => {
    if (!user) return;
    setLoadError(false);
    try {
      const mail = (user.email ?? "").toLowerCase();
      const [byOwner, byUser, byMail, ledger] = await Promise.all([
        supabase.from("co_productions").select("*").eq("owner_user_id", user.id),
        supabase.from("co_productions").select("*").eq("co_producer_user_id", user.id),
        mail ? supabase.from("co_productions").select("*").ilike("co_producer_email", escapeLike(mail)) : Promise.resolve({ data: [], error: null }),
        // A soma do extrato vem em páginas: o servidor corta cada resposta em 1000 linhas.
        fetchAllPages<{ entry_type: string; amount: number }>((from, to) =>
          supabase.from("financial_ledger").select("entry_type, amount").eq("user_id", user.id).in("entry_type", ["split_credit", "split_debit"])
            .order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to) as never)
          .then((r) => ({ ...r, error: null as unknown }), (error: unknown) => ({ rows: [] as Array<{ entry_type: string; amount: number }>, capped: false, error })),
      ]);
      if (byOwner.error || byUser.error || byMail.error) throw new Error("load");

      // O servidor já filtra por RLS; conferimos de novo aqui porque um admin enxerga tudo.
      const merged = new Map<string, CoProduction>();
      for (const row of [...(byOwner.data ?? []), ...(byUser.data ?? []), ...(byMail.data ?? [])] as unknown as CoProduction[]) {
        if (row.owner_user_id === user.id || row.co_producer_user_id === user.id || (row.co_producer_email ?? "").toLowerCase() === mail) merged.set(row.id, row);
      }
      const rows = [...merged.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
      setList(rows);

      if (ledger.error) { setReceived(null); setPassed(null); setLedgerCapped(false); }
      else {
        const sum = (t: string) => ledger.rows.filter((e) => e.entry_type === t).reduce((acc, e) => acc + Number(e.amount), 0);
        setReceived(sum("split_credit")); setPassed(sum("split_debit")); setLedgerCapped(ledger.capped);
      }

      // Produtos de outros produtores só aparecem pela vitrine pública (ativos).
      const foreign = [...new Set(rows.filter((r) => r.owner_user_id !== user.id).map((r) => r.product_id))];
      if (foreign.length > 0) {
        const { data } = await supabase.from("products_public").select("id, name, price, image_url, display_name").in("id", foreign);
        setOthers(new Map(((data ?? []) as unknown as PartnerProduct[]).map((x) => [x.id, x])));
      } else setOthers(new Map());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const ownById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const rows: CoRow[] = useMemo(() => {
    if (!user) return [];
    return list.map((cp) => {
      const d = directionOf(cp, user.id);
      const own = ownById.get(cp.product_id);
      const other = others.get(cp.product_id);
      return {
        cp, dir: d,
        productName: own?.name ?? other?.name ?? "Produto indisponível",
        productImage: own?.image_url ?? other?.image_url ?? null,
        productPrice: Number(own?.price ?? other?.price ?? 0),
        partner: d === "sent" ? cp.co_producer_email : other?.display_name || `Produtor ${partnerCode(cp.owner_user_id)}`,
        mine: yourPct(cp, d),
      };
    });
  }, [list, user, ownById, others]);

  const counts = useMemo(() => ({
    sent: rows.filter((r) => r.dir === "sent").length,
    received: rows.filter((r) => r.dir === "received").length,
    active: rows.filter((r) => coState(r.cp) === "active").length,
    pending: rows.filter((r) => r.cp.status === "pending").length,
    pendingSent: rows.filter((r) => r.dir === "sent" && r.cp.status === "pending").length,
    unlinked: rows.filter((r) => coState(r.cp) === "unlinked").length,
  }), [rows]);

  // Convites que esperam a SUA resposta: ficam no topo, com Aceitar e Recusar à vista, e saem da lista de baixo.
  const isInbox = (r: CoRow) => r.dir === "received" && r.cp.status === "pending";
  const inbox = useMemo(() => rows.filter(isInbox), [rows]);
  const listed = useMemo(() => rows.filter((r) => !isInbox(r)), [rows]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return listed.filter((r) => (dir === "all" || r.dir === dir) && (!term || r.partner.toLowerCase().includes(term) || r.productName.toLowerCase().includes(term)));
  }, [listed, dir, q]);

  const eligible = useMemo(() => {
    const busyProducts = new Set(list.filter((c) => c.owner_user_id === user?.id && holdsProduct(c)).map((c) => c.product_id));
    return products.filter((p) => p.status !== "draft" && !busyProducts.has(p.id)).map((p) => ({ id: p.id, name: p.name, price: Number(p.price), image_url: p.image_url }));
  }, [products, list, user]);

  /* ── Efeitos colaterais comuns ── */
  const refresh = async () => {
    void qc.invalidateQueries({ queryKey: ["products"], exact: false });
    await load();
  };

  /** Mantém os campos legados do produto em dia com o que existe de verdade em co_productions. */
  const syncProductFlags = async (productId: string) => {
    if (!user) return;
    const { data } = await supabase.from("co_productions").select("co_producer_email, split_percentage").eq("product_id", productId).eq("owner_user_id", user.id).in("status", ["pending", "accepted"]).order("created_at", { ascending: false }).limit(1);
    const h = ((data ?? []) as Array<{ co_producer_email: string; split_percentage: number }>)[0];
    await supabase.from("products").update(h ? { co_production_enabled: true, co_producer_email: h.co_producer_email, co_production_split: h.split_percentage } : { co_production_enabled: false, co_producer_email: null }).eq("id", productId).eq("user_id", user.id);
  };

  /* ── Convite: criar e alterar ── */
  const saveInvite = async (v: InviteValues): Promise<InviteSaveResult> => {
    if (!user || !invite) return { ok: false, message: "Sua sessão expirou. Entre de novo para continuar." };

    if (invite.mode === "edit") {
      const row = list.find((c) => c.product_id === invite.productId && c.owner_user_id === user.id && c.status === "pending");
      if (!row) return { ok: false, message: "Este convite já foi respondido. Atualize a página para ver a situação." };
      const { error } = await supabase.from("co_productions").update({ split_percentage: v.split }).eq("id", row.id).eq("owner_user_id", user.id).eq("status", "pending");
      if (error) return { ok: false, message: coErrorMessage(error, "Não foi possível alterar a divisão. Tente de novo.") };
      await syncProductFlags(row.product_id);
      await refresh();
      setInvite(null);
      toast.success("Divisão atualizada.");
      return { ok: true };
    }

    const own = ownById.get(v.productId);
    if (!own) return { ok: false, message: "Escolha um dos seus produtos." };
    const { data: dup, error: dupErr } = await supabase.from("co_productions").select("id").eq("product_id", v.productId).in("status", ["pending", "accepted"]);
    if (dupErr) return { ok: false, message: coErrorMessage(dupErr, "Não foi possível conferir o produto. Tente de novo.") };
    if ((dup ?? []).length > 0) return { ok: false, message: "Este produto já tem uma coprodução em andamento." };

    const { error } = await supabase.from("co_productions").insert({ product_id: v.productId, owner_user_id: user.id, co_producer_email: v.email, split_percentage: v.split });
    if (error) return { ok: false, message: coErrorMessage(error, "Não foi possível criar o convite. Tente de novo.") };
    await syncProductFlags(v.productId);
    await refresh();
    setInvite(null);
    toast.success("Convite criado. O parceiro vê em Coproduções ao entrar com esse e-mail.");
    return { ok: true };
  };

  /* ── Respostas do convidado ── */
  const accept = async (r: CoRow) => {
    if (!user || busyId) return;
    setBusyId(r.cp.id);
    const { error } = await supabase.from("co_productions").update({ status: "accepted", co_producer_user_id: user.id, accepted_at: new Date().toISOString() }).eq("id", r.cp.id);
    if (error) { setBusyId(null); toast.error(coErrorMessage(error, "Não foi possível aceitar o convite. Tente de novo.")); return; }
    const { data: back } = await supabase.from("co_productions").select("co_producer_user_id").eq("id", r.cp.id).maybeSingle();
    await load();
    setBusyId(null);
    if ((back as { co_producer_user_id: string | null } | null)?.co_producer_user_id) toast.success("Parceria aceita. Sua parte cai no saldo a cada venda aprovada.");
    else toast.warning("Parceria aceita, mas o servidor ainda não vinculou a sua conta. A divisão só começa depois do vínculo.");
  };

  /* ── Ações com confirmação ── */
  const runConfirm = async () => {
    if (!confirm || !user) return;
    const { kind, row } = confirm;
    setConfirmBusy(true);
    let error: { message?: string } | null = null;
    if (kind === "cancel" || kind === "end") {
      ({ error } = await supabase.from("co_productions").delete().eq("id", row.cp.id).eq("owner_user_id", user.id));
      if (!error) await syncProductFlags(row.cp.product_id);
    } else {
      ({ error } = await supabase.from("co_productions").update({ status: "rejected" }).eq("id", row.cp.id));
    }
    setConfirmBusy(false);
    if (error) { toast.error(coErrorMessage(error, "Não foi possível concluir. Tente de novo.")); return; }
    setConfirm(null);
    await refresh();
    toast.success(kind === "cancel" ? "Convite cancelado." : kind === "end" ? "Parceria encerrada." : kind === "reject" ? "Convite recusado." : "Você saiu da parceria.");
  };

  const reinvite = async (r: CoRow) => {
    if (!user || busyId) return;
    if (list.some((c) => c.id !== r.cp.id && c.product_id === r.cp.product_id && c.owner_user_id === user.id && holdsProduct(c))) { toast.error("Este produto já tem outra coprodução em andamento."); return; }
    setBusyId(r.cp.id);
    const { error } = await supabase.from("co_productions").update({ status: "pending", accepted_at: null }).eq("id", r.cp.id).eq("owner_user_id", user.id);
    if (!error) await syncProductFlags(r.cp.product_id);
    setBusyId(null);
    if (error) { toast.error(coErrorMessage(error, "Não foi possível convidar de novo. Tente de novo.")); return; }
    await refresh();
    toast.success("Convite enviado de novo.");
  };

  const copyEmail = (r: CoRow) => { void copyText(r.cp.co_producer_email, "E-mail copiado."); };

  const confirmCopy = confirm && {
    cancel: { title: confirm.row.cp.status === "rejected" ? "Remover da lista?" : "Cancelar este convite?", text: confirm.row.cp.status === "rejected" ? `A coprodução recusada por ${confirm.row.partner} sai da sua lista. Você pode convidar de novo depois.` : `${confirm.row.partner} deixa de ver o convite. Você pode convidar de novo depois.`, action: confirm.row.cp.status === "rejected" ? "Remover" : "Cancelar convite", back: "Voltar" },
    end: { title: "Encerrar a parceria?", text: `As próximas vendas de ${confirm.row.productName} deixam de ser divididas com ${confirm.row.partner}. O que já foi dividido continua com ele.`, action: "Encerrar parceria", back: "Voltar" },
    reject: { title: "Recusar este convite?", text: `O convite de ${confirm.row.partner} para ${confirm.row.productName} aparece como recusado para o produtor. Ele pode convidar você de novo.`, action: "Recusar convite", back: "Voltar" },
    leave: { title: "Sair da parceria?", text: `Você deixa de receber a divisão das próximas vendas de ${confirm.row.productName}. O que já caiu no seu saldo continua seu.`, action: "Sair da parceria", back: "Ficar" },
  }[confirm.kind];

  const nothing = rows.length === 0;
  const onlyInbox = !nothing && listed.length === 0;
  const money = (v: number | null) => (v === null ? "—" : <Money size="lg" value={v} />);

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="Coproduções | CoinPag" description="Divida as vendas de um produto com outro produtor." path="/vendas/coproducoes" noindex />
      <main className="cn-page mk-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Coproduções"
          subtitle={<>Divida o valor das vendas de um produto com outro produtor. A parte dele cai no saldo <b>no momento em que o pagamento é aprovado</b>.</>}
          actions={<Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setInvite({ mode: "create" })}>Nova coprodução</Button>}
        />
        <SectionTabs section="growth" className="mk-nav cn-rise" />

        {inbox.length > 0 && (
          <section aria-labelledby="co-inbox-title" className="mk-inbox cn-rise" style={{ "--d": 1 } as CSSProperties}>
            <header className="mk-inbox-h">
              <span className="cn-glasschip"><i />Esperando a sua resposta</span>
              <h2 id="co-inbox-title">{inbox.length === 1 ? "Você recebeu um convite" : `Você recebeu ${inbox.length} convites`}</h2>
            </header>
            <ul className="mk-inbox-list">
              {inbox.map((r) => (
                <li key={r.cp.id} className="mk-inbox-item">
                  <Thumb src={r.productImage} name={r.productName} size="lg" />
                  <div className="mk-inbox-txt">
                    <p><b>{r.partner}</b> convidou você para <b>{r.productName}</b>.</p>
                    <p className="mk-inbox-to">Convite enviado para <b>{r.cp.co_producer_email}</b> em {dayLabel(r.cp.created_at)}</p>
                  </div>
                  <div className="mk-inbox-share">
                    <b>{r.mine}<sub>%</sub></b>
                    <span>de cada venda{r.productPrice > 0 && <>, até <em>{formatBRL(Math.round(r.productPrice * r.mine) / 100)}</em> por venda de {formatBRL(r.productPrice)}</>}</span>
                  </div>
                  <div className="mk-inbox-act">
                    <Button variant="glass" disabled={busyId === r.cp.id} onClick={() => setConfirm({ kind: "reject", row: r })}>Recusar</Button>
                    <Button variant="white" bubble icon={<Check aria-hidden />} busy={busyId === r.cp.id} onClick={() => void accept(r)}>Aceitar</Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="cn-rise" style={{ "--d": 2 } as CSSProperties}>
          <MetricStrip
            label="Resumo das coproduções"
            columns={4}
            items={[
              { label: "Recebido como coprodutor", icon: <Icon name="wallet" />, tone: "teal", loading, value: money(received), foot: "sua parte em produtos de outros" },
              { label: "Repassado a parceiros", icon: <Icon name="withdraw" />, tone: "blue", loading, value: money(passed === null ? null : Math.abs(passed)), foot: "descontado do seu saldo" },
              { label: "Parcerias ativas", icon: <Handshake aria-hidden />, tone: "sky", loading, value: String(counts.active), foot: counts.unlinked > 0 ? `${counts.unlinked} aceita${counts.unlinked > 1 ? "s" : ""} sem vínculo` : "dividindo as vendas" },
              { label: "Aguardando resposta", icon: <Hourglass aria-hidden />, tone: "amber", loading, value: String(counts.pending), foot: counts.pending === 0 ? "nenhum convite em aberto" : `${counts.pendingSent} seu${counts.pendingSent === 1 ? "" : "s"}, ${counts.pending - counts.pendingSent} para você` },
            ]}
          />
        </div>

        {ledgerCapped && <Notice tone="warn">Há mais lançamentos de divisão do que conseguimos somar aqui. Os valores recebidos e repassados são parciais.</Notice>}
        {counts.unlinked > 0 && (
          <Notice tone="warn" title={counts.unlinked === 1 ? "Uma parceria foi aceita, mas ainda não divide as vendas" : `${counts.unlinked} parcerias foram aceitas, mas ainda não dividem as vendas`}>
            Falta ligar a conta do parceiro. Peça para ele sair e entrar de novo; se continuar assim, fale com o suporte.
          </Notice>
        )}

        {loadError ? (
          <Card><ErrorState title="Não foi possível carregar as coproduções" text="Confira sua conexão e tente de novo. Suas parcerias continuam salvas." onRetry={() => { setLoading(true); void load(); }} /></Card>
        ) : (loading || loadingProducts) && rows.length === 0 ? (
          <Card className="mk-co-skel" aria-busy="true"><Skeleton height={56} /><Skeleton height={72} /><Skeleton height={72} /></Card>
        ) : onlyInbox ? null : nothing ? (
          <Card>
            <EmptyState
              center
              title="Divida as vendas com outro produtor"
              text="Convide um parceiro para um produto e a parte dele cai no saldo em cada venda aprovada. Você escolhe a porcentagem."
              actions={eligible.length > 0
                ? <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setInvite({ mode: "create" })}>Nova coprodução</Button>
                : <Button asChild variant="primary"><Link to="/vendas/produtos">Ir para produtos</Link></Button>}
            />
          </Card>
        ) : (
          <Card className="cn-rise" style={{ "--d": 3 } as CSSProperties} aria-label="Parcerias">
            <Toolbar
              className="mk-co-bar"
              end={listed.length > 6 ? <SearchInput label="Buscar coprodução" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Parceiro ou produto" className="mk-co-search" /> : undefined}
            >
              <Segmented<DirFilter> label="Filtrar por quem convidou" value={dir} onChange={setDir} items={[{ value: "all", label: "Todas", count: listed.length }, { value: "sent", label: "Convidei", count: counts.sent }, { value: "received", label: "Fui convidado", count: listed.length - counts.sent }]} />
            </Toolbar>
            {shown.length === 0 ? (
              <EmptyState title="Nenhuma coprodução encontrada" text="Tente outro nome ou limpe os filtros." actions={<Button onClick={() => { setQ(""); setDir("all"); }}>Limpar filtros</Button>} />
            ) : (
              <CoLedger
                rows={shown} busyId={busyId}
                onAccept={(r) => void accept(r)}
                onReject={(r) => setConfirm({ kind: "reject", row: r })}
                onEdit={(r) => setInvite({ mode: "edit", productId: r.cp.product_id, email: r.cp.co_producer_email, split: Number(r.cp.split_percentage) })}
                onCancel={(r) => setConfirm({ kind: r.cp.status === "accepted" ? "end" : "cancel", row: r })}
                onReinvite={(r) => void reinvite(r)}
                onLeave={(r) => setConfirm({ kind: "leave", row: r })}
                onCopyEmail={copyEmail}
              />
            )}
          </Card>
        )}
      </main>

      <InviteDialog
        target={invite}
        products={invite?.mode === "edit" ? products.filter((p) => p.id === invite.productId).map((p) => ({ id: p.id, name: p.name, price: Number(p.price), image_url: p.image_url })) : eligible}
        ownEmail={email}
        onOpenChange={(o) => { if (!o) setInvite(null); }}
        onSave={saveInvite}
      />

      <ConfirmDialog
        open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null); }} busy={confirmBusy}
        tone={confirm?.kind === "reject" ? "default" : "danger"}
        title={confirmCopy?.title ?? ""} description={confirmCopy?.text ?? ""} confirmLabel={confirmCopy?.action ?? "Confirmar"} cancelLabel={confirmCopy?.back}
        onConfirm={() => void runConfirm()}
      />
    </CnRoot>
  );
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).replace(/\./g, "");
