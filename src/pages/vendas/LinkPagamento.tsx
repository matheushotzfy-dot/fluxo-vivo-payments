import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Seo } from "@/components/Seo";
import { Button, Card, CnRoot, ConfirmDialog, ErrorState, FeatureCard, Icon, Money, PageHeader, Pagination, ProgressTrack, SearchInput, Segmented, Toolbar } from "@/components/kit";
import { SalesNav } from "@/components/sales/SalesNav";
import { PaymentLinkDialog } from "@/features/payment-links/PaymentLinkDialog";
import { PaymentLinkList } from "@/features/payment-links/PaymentLinkList";
import "@/features/payment-links/paymentLinks.css";
import type { PaymentLink, PaymentLinkDraft, PaymentLinkPage, PaymentLinkPermissions, PaymentLinkStatus } from "@/features/payment-links/types";

const PAGE_SIZE = 20;
const DEFAULT_PERMISSIONS: PaymentLinkPermissions = { accept_pix: false, accept_card: false, accept_boleto: false };

export default function LinkPagamento() {
  const { user } = useAuth();
  const [pageData, setPageData] = useState<PaymentLinkPage>({ items: [], filtered_total: 0, total: 0, revenue: 0, clicks: 0, uses: 0, active: 0 });
  const [permissions, setPermissions] = useState<PaymentLinkPermissions>(DEFAULT_PERMISSIONS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [confirm, setConfirm] = useState<{ link: PaymentLink; archive: boolean } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<PaymentLinkStatus>("all");
  const [page, setPage] = useState(1);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!user) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    const { data, error } = await supabase.rpc("get_my_payment_links_page", { _search: debouncedSearch || null, _status: status, _page: page, _page_size: PAGE_SIZE });
    if (requestId !== requestRef.current) return;
    if (error) setLoadError(true);
    else { setPageData(data as unknown as PaymentLinkPage); setLoadError(false); }
    setLoading(false);
  }, [debouncedSearch, page, status, user]);

  useEffect(() => { const timer = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300); return () => window.clearTimeout(timer); }, [search]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!user) return;
    void supabase.from("profiles").select("pix_enabled, credit_card_enabled, boleto_enabled").eq("user_id", user.id).maybeSingle().then(({ data, error }) => {
      if (error || !data) { toast.error("Não foi possível validar os métodos liberados"); return; }
      setPermissions({ accept_pix: data.pix_enabled, accept_card: data.credit_card_enabled, accept_boleto: data.boleto_enabled });
    });
  }, [user]);

  const uploadCover = async (file: File) => {
    if (!user) throw new Error("Sessão expirada");
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("payment-link-covers").upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new Error("Falha ao enviar a capa");
    return { path, publicUrl: supabase.storage.from("payment-link-covers").getPublicUrl(path).data.publicUrl };
  };

  const save = async (draft: PaymentLinkDraft, coverFile: File | null) => {
    if (!user) return;
    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      const uploaded = coverFile ? await uploadCover(coverFile) : null;
      uploadedPath = uploaded?.path ?? null;
      const payload = { title: draft.title.trim(), description: draft.description.trim() || null, amount: Number(draft.amount), slug: draft.slug, cover_url: uploaded?.publicUrl ?? editing?.cover_url ?? null, accept_pix: permissions.accept_pix && draft.accept_pix, accept_card: permissions.accept_card && draft.accept_card, accept_boleto: permissions.accept_boleto && draft.accept_boleto, max_uses: draft.max_uses ? Number(draft.max_uses) : null, expires_at: draft.expires_at ? new Date(draft.expires_at).toISOString() : null, pix_expiration_minutes: Number(draft.pix_expiration_minutes), instructions: draft.instructions.trim() || null, redirect_url: draft.redirect_url.trim() || null };
      const result = editing ? await supabase.from("payment_links").update(payload).eq("id", editing.id).eq("user_id", user.id).select("id").maybeSingle() : await supabase.from("payment_links").insert({ ...payload, user_id: user.id } as never).select("id").maybeSingle();
      if (result.error) throw result.error;
      toast.success(editing ? "Link atualizado" : "Link criado");
      setDialogOpen(false); setEditing(null); await load();
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("payment-link-covers").remove([uploadedPath]);
      throw new Error(error instanceof Error ? error.message : "Não foi possível salvar o link");
    } finally { setBusy(false); }
  };

  const mutateLink = async (link: PaymentLink, patch: Partial<PaymentLink>, success: string) => {
    if (!user) return false;
    const { data, error } = await supabase.from("payment_links").update(patch).eq("id", link.id).eq("user_id", user.id).select("id").maybeSingle();
    if (error || !data) { toast.error(error?.message || "A alteração não foi aplicada"); return false; }
    toast.success(success); await load();
    return true;
  };

  const remove = (link: PaymentLink) => setConfirm({ link, archive: link.current_uses > 0 });

  const confirmRemove = async () => {
    if (!user || !confirm || confirmBusy) return;
    const { link, archive } = confirm;
    setConfirmBusy(true);
    try {
      if (archive) { await mutateLink(link, { archived_at: new Date().toISOString(), is_active: false }, "Link arquivado"); return; }
      const { data, error } = await supabase.from("payment_links").delete().eq("id", link.id).eq("user_id", user.id).select("id").maybeSingle();
      if (error || !data) { toast.error(error?.message || "Não foi possível remover o link"); return; }
      toast.success("Link removido"); await load();
    } finally { setConfirmBusy(false); setConfirm(null); }
  };

  const copy = async (link: PaymentLink) => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/pl/${link.slug}`); setCopiedId(link.id); toast.success("Link copiado"); window.setTimeout(() => setCopiedId((id) => id === link.id ? null : id), 1800); }
    catch { toast.error("Não foi possível copiar o link"); }
  };

  const clicks = Number(pageData.clicks);
  const uses = Number(pageData.uses);
  const conversion = clicks > 0 ? Math.min(100, (uses / clicks) * 100) : 0;
  const pct = (v: number) => `${v.toFixed(1).replace(".", ",").replace(",0", "")}%`;
  const filters = useMemo(() => ([
    { value: "all", label: "Todos" }, { value: "active", label: "Ativos" }, { value: "paused", label: "Pausados" },
    { value: "expired", label: "Expirados" }, { value: "blocked", label: "Bloqueados" }, { value: "archived", label: "Arquivados" },
  ] as { value: PaymentLinkStatus; label: string }[]).map((f) => ({ ...f, count: !loading && f.value === status ? pageData.filtered_total : undefined })), [loading, status, pageData.filtered_total]);
  const openCreate = () => { setEditing(null); setDialogOpen(true); };
  const clearFilters = () => { setStatus("all"); setSearch(""); setPage(1); };
  const firstLoad = loading && pageData.total === 0;
  const inactive = Math.max(0, pageData.total - pageData.active);

  return (
    <CnRoot area="seller">
      <Seo title="Links de Pagamento | CoinPag" description="Crie e gerencie links de pagamento avulsos." path="/vendas/link-pagamento" noindex />
      <PaymentLinkDialog open={dialogOpen} busy={busy} permissions={permissions} editing={editing} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditing(null); }} onSubmit={save} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => { if (!o && !confirmBusy) setConfirm(null); }}
        tone={confirm?.archive ? "default" : "danger"}
        busy={confirmBusy}
        title={confirm?.archive ? "Arquivar este link?" : "Remover este link?"}
        description={confirm?.archive
          ? `"${confirm.link.title}" já recebeu pagamentos. Ele sai da lista e deixa de aceitar novos, mas o histórico continua guardado.`
          : `"${confirm?.link.title ?? ""}" deixa de existir e quem tiver o endereço não consegue mais abrir.`}
        confirmLabel={confirm?.archive ? "Arquivar link" : "Remover link"}
        onConfirm={() => { void confirmRemove(); }}
      />

      <main className="cn-page pl-page">
        <PageHeader
          className="cn-rise"
          title="Links de pagamento"
          subtitle={<>Cobre por Pix ou cartão com um endereço só seu e acompanhe <b>cada clique até o pagamento</b>.</>}
          stack
          actions={<Button variant="primary" icon={<Plus aria-hidden />} onClick={openCreate}>Criar link</Button>}
        />
        <SalesNav value="links" className="cn-rise" style={{ "--d": 1 } as CSSProperties} />

        <div className="pl-top">
          <Card className="pl-funnel-card cn-rise" style={{ "--d": 2 } as CSSProperties} aria-label="Resumo dos links">
            <header className="pl-fc-head">
              <div>
                <h2>Do clique ao pagamento</h2>
                <p>Soma de todos os seus links, desde que foram criados.</p>
              </div>
            </header>
            <div className="pl-stages">
              <div className="pl-stage" data-step="1">
                <span className="pl-stage-l"><Icon name="arrow-up-right" size={15} />Cliques</span>
                <b className="pl-stage-n">{firstLoad ? <span className="cn-skel" style={{ width: 70, height: 30 }} /> : clicks.toLocaleString("pt-BR")}</b>
                <small>visitas aos links</small>
              </div>
              <div className="pl-stage" data-step="2">
                <span className="pl-stage-l"><Icon name="check" size={15} />Pagamentos</span>
                <b className="pl-stage-n">{firstLoad ? <span className="cn-skel" style={{ width: 54, height: 30 }} /> : uses.toLocaleString("pt-BR")}</b>
                <small>{clicks > 0 ? `${pct(conversion)} dos cliques pagaram` : "sem clique ainda"}</small>
              </div>
              <div className="pl-stage" data-step="3" data-main>
                <span className="pl-stage-l"><Icon name="chart" size={15} />Receita</span>
                <span className="pl-stage-n">{firstLoad ? <span className="cn-skel" style={{ width: 120, height: 30 }} /> : <Money size="xl" value={Number(pageData.revenue)} />}</span>
                <small>aprovada nos seus links</small>
              </div>
            </div>
            <div className="pl-funnel-viz" aria-hidden>
              <i className="pl-fv-clicks" />
              <i className="pl-fv-paid" style={{ width: `${clicks > 0 ? Math.max(uses > 0 ? 4 : 0, conversion) : 0}%` }} />
            </div>
          </Card>

          <FeatureCard
            className="pl-live cn-rise"
            title="Links no ar"
            description={pageData.total === 0 ? "Cobre sem precisar de loja." : "Quantos dos seus links aceitam pagamento agora."}
            figure={firstLoad ? "–" : pageData.active.toLocaleString("pt-BR")}
            figureNote={pageData.total > 0
              ? <><b>de {pageData.total.toLocaleString("pt-BR")} {pageData.total === 1 ? "link" : "links"}</b>{inactive === 0 ? "todos prontos para receber" : inactive === 1 ? "1 pausado, vencido ou esgotado" : `${inactive.toLocaleString("pt-BR")} pausados, vencidos ou esgotados`}</>
              : <><b>nenhum ainda</b>crie o primeiro em menos de um minuto</>}
            action={<Button variant="soft" size="sm" icon={<Plus aria-hidden />} onClick={openCreate}>Novo link</Button>}
          >
            {pageData.total > 0 && pageData.total <= 24 ? (
              <div className="pl-live-dots" role="img" aria-label={`${pageData.active} de ${pageData.total} links no ar`}>
                {Array.from({ length: pageData.total }, (_, i) => <i key={i} data-on={i < pageData.active || undefined} />)}
              </div>
            ) : (
              <ProgressTrack thin value={pageData.total > 0 ? (pageData.active / pageData.total) * 100 : 0} label="Parte dos links que está no ar" />
            )}
          </FeatureCard>
        </div>

        <Card className="pl-board cn-rise" style={{ "--d": 4 } as CSSProperties} aria-label="Meus links">
          <Toolbar className="pl-toolbar" end={<SearchInput label="Buscar links" placeholder="Título ou endereço do link" value={search} onChange={(e) => setSearch(e.target.value)} />}>
            <Segmented key={`${status}:${filters.find((f) => f.value === status)?.count ?? "-"}`} label="Filtrar links por situação" value={status} items={filters} onChange={(v) => { setStatus(v); setPage(1); }} />
          </Toolbar>
          {loadError && pageData.items.length === 0 ? (
            <ErrorState title="Não foi possível carregar seus links" onRetry={() => { void load(); }} retrying={loading} />
          ) : (
            <PaymentLinkList
              links={pageData.items}
              loading={loading}
              hasAny={pageData.total > 0}
              copiedId={copiedId}
              onCopy={copy}
              onEdit={(link) => { setEditing(link); setDialogOpen(true); }}
              onToggle={(link) => { void mutateLink(link, { is_active: !link.is_active }, link.is_active ? "Link pausado" : "Link ativado"); }}
              onRemove={remove}
              onCreate={openCreate}
              onClearFilters={clearFilters}
            />
          )}
          {pageData.filtered_total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={pageData.filtered_total} noun="links" onPageChange={setPage} busy={loading} />}
        </Card>
      </main>
    </CnRoot>
  );
}
