import { useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Clock, FileText, Landmark, MapPin, PauseCircle, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlatformPauses } from "@/hooks/usePlatformPauses";
import { useProfile } from "@/hooks/useProfile";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useLedgerBalance, usePixKeys, useWithdrawals } from "@/hooks/useQueryData";
import {
  BalanceCard, Button, Card, CardHead, Cell, CnRoot, DataTable, ErrorState, Icon, IconButton, IconChip, MetricStrip, Money, Notice, PageHeader,
  Pagination, RowList, SearchInput, Segmented, Skeleton, StatusTag, Toolbar, formatBRL, type Column,
} from "@/components/kit";
import type { Tables } from "@/integrations/supabase/types";
import AutoWithdrawalSettings from "@/components/financeiro/AutoWithdrawalSettings";
import { WithdrawDialog } from "@/components/financeiro/WithdrawDialog";
import { getPixKeyLabel, getPixKeyMeta } from "@/components/financeiro/WithdrawDestinationPicker";
import { destinationLabel, releaseSlots, sumInReview, withdrawStatusKey, withdrawStatusView, type ReleaseSlot, type WithdrawStatusKey } from "@/components/financeiro/saquesModel";
import { useRefreshAfterWithdraw, useRetained, useWithdrawFee } from "@/components/financeiro/useSaquesData";
import { ReauthenticationDialog } from "@/components/security/ReauthenticationDialog";
import { useIdempotencyKey } from "@/lib/idempotency";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { parseBRL } from "@/components/seller-ui/money";
import { friendlyError } from "@/lib/friendlyError";
import { functionErrorMessage } from "@/lib/functionError";
import { openExternal } from "@/lib/safeUrl";
import "@/components/financeiro/financeiro.css";

const PAGE_SIZE = 8;
type Withdrawal = Tables<"withdrawals">;
type Filter = Exclude<WithdrawStatusKey, "other"> | "all";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).replace(",", " às");
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** "A liberar" em vidro, para os estados que a `BalanceAgenda` não cobre (carregando, falha, nada retido). */
function AgendaShell({ total, children }: { total?: ReactNode; children: ReactNode }) {
  return (
    <div className="cn-glass cn-agenda fn-agenda-state">
      <div className="cn-agenda-h"><span>A liberar</span>{total && <b className="cn-v">{total}</b>}</div>
      {children}
    </div>
  );
}

/** `tabs`: a troca entre Pix e cripto, que o `SaquesHub` só entrega para conta com saque em cripto liberado. */
export default function Saques({ tabs }: { tabs?: ReactNode } = {}) {
  const { user } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { hidden } = usePrivacyMode();
  const navigate = useNavigate();
  const pauses = usePlatformPauses();
  const balanceQ = useLedgerBalance();
  const feeQ = useWithdrawFee(user?.id);
  const retainedQ = useRetained(user?.id);
  const withdrawalsQ = useWithdrawals();
  const { data: pixKeys = [] } = usePixKeys();
    const refreshAfter = useRefreshAfterWithdraw();

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [pickedKey, setPickedKey] = useState("");
  const [copyPasteCode, setCopyPasteCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);

  const balance = balanceQ.data ?? null;
  const fee = feeQ.data ?? null;
  const withdrawals = useMemo(() => withdrawalsQ.data ?? [], [withdrawalsQ.data]);
  const hasAddress = !!profile?.zip_code && !!profile?.street && !!profile?.street_number && !!profile?.city && !!profile?.state;

  const review = useMemo(() => sumInReview(withdrawals), [withdrawals]);
  const release = useMemo(() => releaseSlots(retainedQ.data?.items ?? []), [retainedQ.data]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: withdrawals.length, approved: 0, pending: 0, rejected: 0 };
    for (const w of withdrawals) { const k = withdrawStatusKey(w.status); if (k !== "other") c[k] += 1; }
    return c;
  }, [withdrawals]);

  const keyLabels = useMemo(() => pixKeys.map((k) => ({ id: k.id, label: getPixKeyMeta(k.key_type).label, masked: getPixKeyLabel(k) })), [pixKeys]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (filter !== "all" && withdrawStatusKey(w.status) !== filter) return false;
      return !q || w.id.toLowerCase().includes(q) || formatBRL(Number(w.amount)).includes(q);
    });
  }, [withdrawals, search, filter]);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openWithdraw = () => {
    if (pauses.withdrawals) { toast.error("Os saques estão pausados no momento. Tente de novo mais tarde."); return; }
    if (!hasAddress) { toast.error("Preencha seu endereço antes de solicitar saques"); navigate("/perfil?focus=address"); return; }
    if (!pickedKey && pixKeys[0]?.id) setPickedKey(pixKeys[0].id);
    setFormError(null);
    setOpen(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!hasAddress) { setOpen(false); navigate("/perfil?focus=address"); return; }
    if (balance == null || fee == null) return;
    const value = parseBRL(amount);
    if (!user || !value) { setFormError("Digite o valor do saque."); return; }
    if (value <= fee) { setFormError(`O valor precisa ser maior que a taxa de saque (${formatBRL(fee)}).`); return; }
    if (value > balance) { setFormError(`Você tem ${formatBRL(Math.max(balance, 0))} disponíveis para saque.`); return; }
    if (!pickedKey) { setFormError("Escolha uma chave Pix ou use Copia e Cola."); return; }
    if (pickedKey === "copy_paste" && copyPasteCode.trim().length < 20) { setFormError("Cole o código Pix Copia e Cola completo."); return; }
    setPending(pickedKey === "copy_paste"
      ? { amount: value, withdrawal_type: "pix_copy_paste", pix_copy_paste_code: copyPasteCode.trim() }
      : { amount: value, withdrawal_type: "pix", pix_key_id: pickedKey });
    setReauthOpen(true);
  };

  const idem = useIdempotencyKey();
  const confirm = async (password: string) => {
    if (!pending) return;
    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke("sensitive-financial-action", {
      body: { action: "request_withdrawal", password, payload: pending },
      headers: { "x-idempotency-key": idem.keyFor(pending) },
    });
    setSubmitting(false);
    // Sem resposta do servidor (queda de rede), a chave fica: repetir o MESMO pedido não cria um segundo saque.
    if (data || (error && (error as { name?: string }).name !== "FunctionsFetchError")) idem.settle();
    if (error || !data?.success) {
      const message = data?.error || (await functionErrorMessage(error, data, friendlyError(error)));
      // Senha errada: tenta de novo no mesmo passo. Outro motivo volta para o popup, com o motivo escrito lá.
      if (/senha/i.test(message)) { toast.error(message); return; }
      setReauthOpen(false); setPending(null); setFormError(message);
      void refreshAfter();
      return;
    }
    toast.success("Pedido de saque enviado");
    setReauthOpen(false); setPending(null); setOpen(false);
    setAmount(""); setCopyPasteCode(""); setPickedKey("");
    void refreshAfter();
  };

  const viewProof = async (path: string) => {
    const { data, error } = await supabase.storage.from("withdrawal-proofs").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { toast.error("Não foi possível abrir o comprovante agora."); return; }
    openExternal(data.signedUrl);
  };

  const columns: Column<Withdrawal>[] = [
    {
      key: "dest", header: "Destino", primary: true,
      cell: (w) => {
        const d = destinationLabel(w, keyLabels);
        const auto = w.origin === "auto";
        return (
          <Cell
            lead={<IconChip tone={w.withdrawal_type === "crypto" ? "amber" : auto ? "sky" : "teal"}>{w.withdrawal_type === "crypto" ? <Icon name="withdraw" /> : auto ? <Zap aria-hidden /> : <Icon name="pix" />}</IconChip>}
            main={d.title}
            sub={<>{d.sub && <span className="cn-code fn-mask">{d.sub}</span>}{auto && <span className="fn-auto">Automático</span>}</>}
          />
        );
      },
    },
    {
      key: "status", header: "Situação",
      cell: (w) => {
        const st = withdrawStatusView(w.status);
        return (
          <span className="fn-status">
            <StatusTag tone={st.tone} live={st.key === "pending"}>{st.label}</StatusTag>
            {st.key === "rejected" && w.rejection_reason && <small title={w.rejection_reason}>{w.rejection_reason}</small>}
          </span>
        );
      },
    },
    { key: "when", header: "Quando", hideOnMobile: true, cell: (w) => <span className="fn-when"><b>{when(w.created_at)}</b><small className="cn-code">#{w.id.slice(0, 8).toUpperCase()}</small></span> },
    {
      key: "amount", header: "Valor", align: "end", mobileEnd: true,
      cell: (w) => (
        <span className="fn-amt">
          <Money value={Number(w.amount)} />
          <small>{withdrawStatusKey(w.status) === "rejected" ? "voltou ao saldo" : <>chega <Money value={Number(w.net_amount)} /></>}</small>
        </span>
      ),
    },
    {
      key: "proof", header: <span className="cn-sr">Comprovante</span>, label: "Comprovante", align: "end", actions: true, width: "64px",
      cell: (w) => w.payment_proof_url
        ? <IconButton label="Ver comprovante" variant="outline" size="sm" onClick={() => void viewProof(w.payment_proof_url as string)}><FileText aria-hidden /></IconButton>
        : null,
    },
  ];

  const balanceError = balanceQ.isError && balance == null;
  const agenda = retainedQ.isPending ? (
    <AgendaShell><div className="fn-agenda-skel"><Skeleton height={30} /><Skeleton height={30} /><Skeleton height={30} /></div></AgendaShell>
  ) : retainedQ.isError ? (
    <AgendaShell><p className="fn-agenda-msg">Não deu para ler o que vai liberar.</p><Button size="sm" variant="glass" onClick={() => void retainedQ.refetch()}>Tentar de novo</Button></AgendaShell>
  ) : release.slots.length === 0 ? (
    <AgendaShell total={formatBRL(0)}><p className="fn-agenda-msg">Vendas aprovadas que ainda vão cair no saldo aparecem aqui, com o dia de cada parte.</p></AgendaShell>
  ) : (
    <div className="cn-glass cn-agenda">
      <div className="cn-agenda-h"><span>A liberar</span><b className="cn-v">{formatBRL(release.total)}</b></div>
      <ul>{release.slots.map((s) => <li key={s.key} title={s.title}><em>{s.weekday}<b>{s.day}</b></em><span>{s.label}</span><strong className="cn-v">{formatBRL(s.amount)}</strong></li>)}</ul>
    </div>
  );

  return (
    <CnRoot area="seller">
      <main className="cn-page fn-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Saldo e saques"
          subtitle={<>O que já é seu, o que <b>ainda vai liberar</b> e cada saque que você pediu.</>}
          actions={tabs}
        />
        <SectionTabs section="money" className="flex min-w-0 cn-rise" />

        {pauses.withdrawals && (
          <Notice tone="warn" icon={<PauseCircle aria-hidden />} title="Os saques estão pausados no momento">
            Não dá para pedir novos saques agora. Seu saldo continua seguro e os pedidos que já estão na fila seguem o fluxo normal. Assim que a equipe liberar, o botão volta a funcionar.
          </Notice>
        )}
        {!profileLoading && profile && !hasAddress && (
          <Notice tone="warn" icon={<MapPin aria-hidden />} title="Falta o seu endereço para sacar"
            actions={<Button size="sm" asChild><Link to="/perfil?focus=address">Completar endereço</Link></Button>}>
            Preencha o endereço no perfil para liberar os saques.
          </Notice>
        )}

        <div className="cn-grid fn-top">
          <div className="cn-col-8 cn-rise" style={rise(1)}>
            <BalanceCard
              className="fn-bal"
              label="Disponível para saque"
              amount={balanceQ.isPending ? <span className="fn-bal-skel" aria-label="Carregando saldo" /> : balanceError ? (
                <div className="fn-bal-err" role="alert">
                  <p>Não conseguimos ler o seu saldo agora.</p>
                  <Button size="sm" variant="glass" busy={balanceQ.isFetching} onClick={() => void balanceQ.refetch()}>Tentar de novo</Button>
                </div>
              ) : <Money size="hero" value={balance ?? 0} />}
              sub={(
                <>
                  {balance != null && balance < 0 && <span className="fn-bal-neg">Saldo negativo. <Link to="/suporte">Fale com o suporte</Link> se não souber o motivo.</span>}
                  <span>{fee == null ? (feeQ.isError ? <>Taxa de saque indisponível <button type="button" className="fn-bal-link" onClick={() => void feeQ.refetch()}>tentar de novo</button></> : "Lendo a taxa de saque…") : <>Cada saque custa <b className="cn-v">{formatBRL(fee)}</b></>}</span>
                </>
              )}
              notch={{ label: "Ver taxas e prazos", as: Link, to: "/financeiro/taxas" }}
              actions={(
                <>
                  <Button variant="white" size="lg" bubble icon={<Icon name="withdraw" />} onClick={openWithdraw}>Solicitar saque</Button>
                  <Button variant="glass" size="lg" bubble icon={<Landmark aria-hidden />} asChild><Link to="/financeiro/config">Dados bancários</Link></Button>
                </>
              )}
              aside={agenda}
            />
          </div>

          <div className="cn-col-4 fn-side">
            <MetricStrip
              className="cn-rise"
              label="Resumo dos saques"
              columns={2}
              items={[
                {
                  label: "Em análise", icon: <Clock aria-hidden />, tone: "amber", loading: withdrawalsQ.isPending,
                  value: withdrawalsQ.isError ? <span className="fn-dash">—</span> : <Money size="lg" value={review.total} />,
                  foot: withdrawalsQ.isError ? "não carregou" : review.count === 0 ? "nenhum pedido" : review.count === 1 ? "1 pedido" : `${review.count} pedidos`,
                },
                {
                  label: "Taxa", icon: <Icon name="tag" />, tone: "blue", loading: feeQ.isPending,
                  value: fee == null ? <span className="fn-dash">—</span> : <Money size="lg" value={fee} />,
                  foot: fee == null ? "não carregou" : "por saque, sai do valor",
                },
              ]}
            />
            <Card className="fn-destcard cn-rise" style={rise(2)}>
              <CardHead title="Destino dos saques" description="O dinheiro sai por Pix, para uma das suas chaves."
                action={<Button size="sm" variant="soft" asChild><Link to="/financeiro/config">Gerenciar</Link></Button>} />
              {pixKeys.length === 0 ? (
                <div className="fn-destcard-empty">
                  <p className="cn-small cn-muted">Nenhuma chave Pix cadastrada ainda.</p>
                  <Button size="sm" asChild><Link to="/financeiro/config">Cadastrar chave Pix</Link></Button>
                </div>
              ) : (
                <RowList
                  className="fn-destlist"
                  items={pixKeys.slice(0, 1).map((k) => {
                    const meta = getPixKeyMeta(k.key_type);
                    const more = pixKeys.length - 1;
                    return {
                      key: k.id, lead: <IconChip tone={meta.tone}><meta.icon aria-hidden /></IconChip>, title: `Chave ${meta.label}`,
                      sub: <span className="cn-code fn-mask">{getPixKeyLabel(k)}</span>,
                      end: more > 0 ? <span className="fn-more">+{more} {more === 1 ? "chave" : "chaves"}</span> : undefined,
                    };
                  })}
                />
              )}
            </Card>
          </div>
        </div>

        {/* No celular o cartão de saldo esconde a agenda de vidro: ela vem aqui, num cartão próprio. */}
        <Card className="fn-agenda-solo" aria-label="A liberar">
          <CardHead title="A liberar" description="Vendas aprovadas que ainda vão cair no saldo."
            action={!retainedQ.isPending && !retainedQ.isError ? <Money size="md" value={release.total} /> : undefined} />
          {retainedQ.isPending ? <div className="fn-solo-body"><Skeleton height={44} /><Skeleton height={44} /></div>
            : retainedQ.isError ? <ErrorState title="Não deu para ler o que vai liberar" onRetry={() => void retainedQ.refetch()} retrying={retainedQ.isFetching} />
            : release.slots.length === 0 ? <p className="fn-solo-body cn-small cn-muted">Nada retido agora.</p>
            : <ul className="fn-solo-list">{release.slots.map((s: ReleaseSlot) => (
              <li key={s.key}><span className="fn-day"><small>{s.weekday}</small><b>{s.day}</b></span><span className="fn-solo-l"><b>{s.label}</b><small>{s.title}</small></span><Money value={s.amount} /></li>
            ))}</ul>}
        </Card>

        <div className="cn-grid fn-bottom">
          <Card className="cn-col-8 fn-history cn-rise" style={rise(3)} aria-label="Histórico de saques">
            <CardHead title="Histórico de saques" description="Cada pedido, com o destino, a taxa e quanto chegou." />
            <Toolbar end={<SearchInput label="Buscar saque" placeholder="Buscar por ID ou valor" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />}>
              <Segmented
                label="Filtrar por situação"
                value={filter}
                onChange={(v) => { setFilter(v); setPage(1); }}
                items={[
                  { value: "all", label: "Todos", count: counts.all },
                  { value: "pending", label: "Em análise", count: counts.pending },
                  { value: "approved", label: "Concluídos", count: counts.approved },
                  { value: "rejected", label: "Recusados", count: counts.rejected },
                ]}
              />
            </Toolbar>
            <DataTable
              caption="Histórico de saques"
              columns={columns}
              rows={pageItems}
              rowKey={(w) => w.id}
              loading={withdrawalsQ.isPending}
              skeletonRows={4}
              error={withdrawalsQ.isError ? { title: "Não deu para carregar o histórico", text: "Confira sua conexão e tente de novo. Seus saques continuam seguros.", onRetry: () => void withdrawalsQ.refetch(), retrying: withdrawalsQ.isFetching } : null}
              empty={withdrawals.length === 0
                ? { title: "Nenhum saque ainda", text: "Quando você pedir o primeiro saque, ele aparece aqui com a situação e o valor que chegou.", actions: <Button variant="primary" icon={<Icon name="withdraw" />} onClick={openWithdraw}>Solicitar saque</Button> }
                : { title: "Nada com esse filtro", text: "Tente outra situação ou apague a busca.", actions: <Button variant="soft" onClick={() => { setSearch(""); setFilter("all"); setPage(1); }}>Limpar filtros</Button> }}
            />
            {!withdrawalsQ.isPending && !withdrawalsQ.isError && filtered.length > 0 && (
              <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} noun="saques" onPageChange={setPage} />
            )}
          </Card>

          <div className="cn-col-4 fn-side cn-rise" style={rise(4)}>
            <AutoWithdrawalSettings available={balance} />
            <Card pad className="fn-rules" aria-label="Regras do saque">
              <h2 className="cn-h3">Como o saque funciona</h2>
              <RowList items={[
                { key: "fee", lead: <IconChip tone="blue" size="sm"><Icon name="tag" /></IconChip>, title: "A taxa sai do valor pedido", sub: "Você vê quanto chega antes de confirmar." },
                { key: "pw", lead: <IconChip tone="teal" size="sm"><Icon name="shield" /></IconChip>, title: "Todo pedido pede a sua senha", sub: "Ninguém saca só com o painel aberto." },
                { key: "rev", lead: <IconChip tone="amber" size="sm"><Clock aria-hidden /></IconChip>, title: "Pedidos passam por análise", sub: "Recusado, o valor volta inteiro para o saldo." },
              ]} />
            </Card>
          </div>
        </div>
      </main>

      <WithdrawDialog
        open={open}
        onOpenChange={(next) => { if (!next) { setOpen(false); setFormError(null); } }}
        balance={balance}
        fee={fee}
        hidden={hidden}
        amount={amount}
        onAmount={(v) => { setAmount(v); setFormError(null); }}
        pixKeys={pixKeys}
        pickedKey={pickedKey}
        onPickKey={(v) => { setPickedKey(v); setFormError(null); }}
        copyPasteCode={copyPasteCode}
        onCopyPasteChange={(v) => { setCopyPasteCode(v); setFormError(null); }}
        error={formError}
        busy={submitting}
        onSubmit={submit}
      />
      <ReauthenticationDialog
        open={reauthOpen}
        busy={submitting}
        onOpenChange={(next) => { setReauthOpen(next); if (!next) setPending(null); }}
        onConfirm={confirm}
      />
    </CnRoot>
  );
}
