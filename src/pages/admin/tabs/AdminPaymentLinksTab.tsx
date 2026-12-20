import { useEffect, useMemo, useState } from "react";
import { countLabel } from "@/components/admin/AdminChoice";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, RefreshCw, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CardHead, DataTable, IconButton, IconChip, Money, Pagination, RowList, SearchInput, Segmented, StatTile, Toolbar } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useConfirm, useReason } from "@/components/seller-ui/confirm";
import { friendlyError } from "@/lib/friendlyError";
import { logAdminAction } from "@/lib/auditLog";
import { FinRoot, FootNote, HeroBars, NavyHero, Rise, int, plural } from "@/features/admin-finance/finKit";
import { linkColumns, type LinkContext } from "@/features/admin-payment-links/LinkRows";
import { LinkSheet } from "@/features/admin-payment-links/LinkSheet";
import {
  ACTION_DONE, ACTION_STATUS, MIN_BLOCK_REASON, PAGE_SIZE, parseLinksPage,
  type LinkFilter, type LinkRow, type LinksPage, type ModerationAction,
} from "@/features/admin-payment-links/linksModel";

async function fetchLinks(search: string, status: LinkFilter, page: number): Promise<LinksPage> {
  const { data, error } = await supabase.rpc("get_admin_payment_links_page" as never, {
    _search: search || null, _status: status, _billing_type: "all", _page: page, _page_size: PAGE_SIZE,
  } as never);
  if (error) throw error;
  return parseLinksPage(data);
}

/**
 * Links de pagamento: destaque marinho com quanto os links renderam e como estão distribuídos; ao lado, o que
 * pede moderação (em revisão e bloqueados, cada um vira filtro) e a regra da moderação; embaixo a lista paginada
 * no servidor. Cada link abre a ficha com o histórico.
 */
export default function AdminPaymentLinksTab() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState<LinkFilter>("all");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const confirm = useConfirm();
  const reason = useReason();

  useEffect(() => {
    const t = window.setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const q = useQuery({
    queryKey: ["admin-payment-links", debounced, status, page],
    queryFn: () => fetchLinks(debounced, status, page),
    placeholderData: keepPreviousData,
  });
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const summary = q.data?.summary;
  const total = q.data?.total ?? 0;
  const open = useMemo(() => items.find((l) => l.id === openId) ?? null, [items, openId]);

  const change = useMutation({
    mutationFn: async (v: { link: LinkRow; action: ModerationAction; reason?: string }) => {
      const { error } = await supabase.rpc("admin_set_payment_link_status" as never, { _payment_link_id: v.link.id, _status: ACTION_STATUS[v.action], _reason: v.reason ?? null } as never);
      if (error) throw error;
      await logAdminAction("payment_link_admin_status", "payment_link", v.link.id, { status: ACTION_STATUS[v.action], reason: v.reason ?? null }).catch(() => undefined);
    },
    onSuccess: (_d, v) => { toast.success(ACTION_DONE[v.action]); void qc.invalidateQueries({ queryKey: ["admin-payment-links"] }); void qc.invalidateQueries({ queryKey: ["admin-link-events"] }); },
    onError: (e) => toast.error("Não foi possível atualizar o link. Nada mudou.", { description: friendlyError(e, "Tente de novo em instantes.") }),
  });

  const onAction = async (link: LinkRow, action: ModerationAction) => {
    if (action === "block") {
      const text = await reason.ask({
        title: "Bloquear este link?", description: `Ninguém consegue pagar por "${link.title}" enquanto estiver bloqueado. O vendedor vê o motivo.`,
        label: "Motivo do bloqueio", minLength: MIN_BLOCK_REASON, confirmLabel: "Bloquear link", tone: "danger",
      });
      if (text === null) return;
      change.mutate({ link, action, reason: text.slice(0, 500) });
      return;
    }
    if (action === "unblock") {
      const ok = await confirm.ask({ title: "Desbloquear este link?", description: `"${link.title}" volta a aceitar pagamentos e o motivo do bloqueio deixa de aparecer para o vendedor.`, confirmLabel: "Desbloquear", tone: "warning" });
      if (!ok) return;
    }
    change.mutate({ link, action });
  };

  const ctx: LinkContext = { busy: change.isPending, onEvents: (l) => setOpenId(l.id), onAction: (l, a) => void onAction(l, a) };
  const columns = linkColumns(ctx);
  const filtersActive = status !== "all" || !!debounced;
  const clear = () => { setStatus("all"); setSearch(""); setDebounced(""); setPage(1); };
  const pick = (v: LinkFilter) => { setStatus(v); setPage(1); };

  const heroStatus = !summary ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : summary.review > 0 ? { tone: "warning" as const, label: `${summary.review} ${summary.review === 1 ? "link em revisão" : "links em revisão"}`, pulse: true }
      : { tone: "success" as const, label: summary.total === 0 ? "Nenhum link criado" : "Nada em revisão" };

  return (
    <FinRoot label="Links de pagamento">
      <AdminPageHeader
        title="Links de pagamento"
        subtitle="Links de cobrança criados pelos vendedores. Daqui você revisa, bloqueia e acompanha o histórico de cada um."
        status={heroStatus}
        actions={<IconButton label="Atualizar links" variant="float" busy={q.isFetching} onClick={() => void q.refetch()}><RefreshCw aria-hidden /></IconButton>}
      />

      <div className="cn-grid">
        <Rise d={0} className="cn-col-7">
          <NavyHero chip="Receita dos links" title={undefined}
            figure={summary ? <Money size="xl" value={summary.net_revenue} /> : "—"}
            figureNote={summary ? <><b>{plural(summary.active, "link no ar", "links no ar")}</b>de {plural(summary.total, "link criado", "links criados")}, vendas aprovadas</> : q.isError ? "Indisponível" : "Carregando…"}
            foot={<span>Os números contam todos os links que batem com a busca, não só esta página.</span>}>
            <HeroBars label="Links por situação" items={[
              { key: "active", label: "Ativos", count: summary?.active ?? 0, tone: "teal" },
              { key: "paused", label: "Pausados", count: summary?.paused ?? 0, tone: "sky" },
              { key: "review", label: "Em revisão", count: summary?.review ?? 0, tone: "amber" },
              { key: "blocked", label: "Bloqueados", count: summary?.blocked ?? 0, tone: "coral" },
              { key: "archived", label: "Arquivados", count: summary?.archived ?? 0, sub: "fora da vitrine", tone: "sky" },
            ]} />
          </NavyHero>
        </Rise>
        <Rise d={1} className="cn-col-5 afn-pl-side">
          <div className="afn-pl-tiles">
            <StatTile label="Em revisão" icon={<ShieldAlert aria-hidden />} tone="amber" loading={!summary && !q.isError}
              value={summary ? int(summary.review) : "—"} foot={summary && summary.review > 0 ? "ver os links" : "nenhum marcado"}
              onClick={summary && summary.review > 0 ? () => pick("review") : undefined} />
            <StatTile label="Bloqueados" icon={<Ban aria-hidden />} tone="coral" loading={!summary && !q.isError}
              value={summary ? int(summary.blocked) : "—"} foot={summary && summary.blocked > 0 ? "não aceitam pagamento" : "nenhum bloqueado"}
              onClick={summary && summary.blocked > 0 ? () => pick("blocked") : undefined} />
          </div>
          <Card className="afn-pl-rules">
            <CardHead title="Como a moderação funciona" />
            <RowList className="afn-pad" items={[
              { key: "review", lead: <IconChip tone="amber"><ShieldAlert aria-hidden /></IconChip>, title: "Em revisão", sub: "Só uma marca para a equipe. O link continua recebendo." },
              { key: "block", lead: <IconChip tone="coral"><Ban aria-hidden /></IconChip>, title: "Bloquear", sub: "Ninguém paga pelo link. O vendedor vê o motivo." },
              { key: "clear", lead: <IconChip tone="teal"><ShieldCheck aria-hidden /></IconChip>, title: "Liberar", sub: "Volta ao normal e fica no histórico do link." },
            ]} />
          </Card>
        </Rise>
      </div>

      <Rise d={2}>
        <Card>
          <CardHead title="Links" description={summary ? `${int(total)} ${total === 1 ? "link" : "links"} neste filtro, mais recentes primeiro.` : "Mais recentes primeiro."}
            action={filtersActive ? <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={clear}>Limpar filtros</Button> : undefined} />
          <Toolbar end={<SearchInput label="Buscar link" placeholder="Título, endereço ou vendedor" value={search} onChange={(e) => setSearch(e.target.value)} />}>
            <Segmented<LinkFilter> label="Situação do link" value={status} onChange={pick} items={[
              { value: "all", label: countLabel("Tudo", summary?.total) },
              { value: "active", label: countLabel("Ativos", summary?.active) },
              { value: "paused", label: countLabel("Pausados", summary?.paused) },
              { value: "review", label: countLabel("Em revisão", summary?.review) },
              { value: "blocked", label: countLabel("Bloqueados", summary?.blocked) },
              { value: "archived", label: countLabel("Arquivados", summary?.archived) },
            ]} />
          </Toolbar>
          <div aria-busy={q.isPlaceholderData || undefined} className={q.isPlaceholderData ? "afn-busy" : undefined}>
            <DataTable caption="Links de pagamento" columns={columns} rows={items} rowKey={(l) => l.id} onRowClick={(l) => setOpenId(l.id)} selectedKey={openId}
              loading={q.isPending}
              error={q.isError && !q.isFetching ? { title: "Não foi possível carregar os links.", text: friendlyError(q.error, "Tente de novo em instantes."), onRetry: () => void q.refetch() } : null}
              empty={{
                title: "Nenhum link aqui",
                text: filtersActive ? "Nenhum link bate com esses filtros." : "Os vendedores ainda não criaram links de pagamento.",
                actions: filtersActive ? <Button variant="soft" onClick={clear}>Limpar filtros</Button> : undefined,
              }} />
          </div>
          {total > 0 && <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="links" onPageChange={setPage} busy={q.isFetching} />}
        </Card>
      </Rise>
      <FootNote>Receita líquida é o que as vendas aprovadas de cada link deixaram para o vendedor, depois das taxas.</FootNote>

      <LinkSheet link={open} onClose={() => setOpenId(null)} busy={change.isPending} onAction={(l, a) => void onAction(l, a)} />
      {confirm.dialog}
      {reason.dialog}
    </FinRoot>
  );
}
