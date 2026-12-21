import { useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Building2, Clock, Eye, EyeOff, FileText, Hourglass, Landmark, MapPin, PauseCircle, Percent, Send, ShieldCheck, Wallet, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlatformPauses } from "@/hooks/usePlatformPauses";
import { useProfile } from "@/hooks/useProfile";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useLedgerBalance, usePixKeys, useWithdrawals } from "@/hooks/useQueryData";
import { useSaquesVitrine } from "@/features/sub/useSubMoney";
import {
  Button, Card, Cell, CnRoot, DataTable, ErrorState, IconButton, Money, Notice, PageHeader,
  Pagination, SearchInput, Segmented, Skeleton, StatusTag, Toolbar, formatBRL, type Column,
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
import "./transferir.css";

const PAGE_SIZE = 8;
type Withdrawal = Tables<"withdrawals">;
type Filter = Exclude<WithdrawStatusKey, "other"> | "all";

const SP_YEAR = new Intl.DateTimeFormat("pt-BR", { year: "numeric", timeZone: "America/Sao_Paulo" });
/** "20/12 às 14:54" no ano corrente (de São Paulo), "20/12/2025 às 14:54" nos outros: a tabela cabe no cartão sem rolar. */
const when = (iso: string) => {
  const d = new Date(iso);
  const sameYear = SP_YEAR.format(d) === SP_YEAR.format(new Date());
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", ...(sameYear ? {} : { year: "numeric" }), hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).replace(",", " às");
};
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** `tabs`: a troca entre Pix e cripto, que o `SaquesHub` só entrega para conta com saque em cripto liberado. */
export default function Saques({ tabs }: { tabs?: ReactNode } = {}) {
  const { user } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { hidden, toggle: toggleHidden } = usePrivacyMode();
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

  // Vitrine (VITE_MOCK=1): saldo, "a liberar" e histórico da gateway de exemplo, os mesmos da Visão geral e do Extrato.
  const vit = useSaquesVitrine(pixKeys[0]?.id ?? null);
  const balance = vit ? vit.balance : balanceQ.data ?? null;
  const fee = feeQ.data ?? null;
  const withdrawals = useMemo(() => vit?.withdrawals ?? withdrawalsQ.data ?? [], [vit, withdrawalsQ.data]);
  const hasAddress = !!profile?.zip_code && !!profile?.street && !!profile?.street_number && !!profile?.city && !!profile?.state;

  const review = useMemo(() => sumInReview(withdrawals), [withdrawals]);
  const release = useMemo(() => releaseSlots(vit?.retained ?? retainedQ.data?.items ?? [], new Date(), 4), [vit, retainedQ.data]);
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
            lead={<span className="cn-chipic" data-round data-tone="neutral">{w.withdrawal_type === "crypto" ? <ArrowUpRight aria-hidden /> : auto ? <Zap aria-hidden /> : <ArrowUpRight aria-hidden />}</span>}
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

  const balanceError = !vit && balanceQ.isError && balance == null;
  // No vitrine nada espera o banco.
  const balancePending = !vit && balanceQ.isPending, retainedPending = !vit && retainedQ.isPending, retainedError = !vit && retainedQ.isError;
  const wdPending = !vit && withdrawalsQ.isPending, wdError = !vit && withdrawalsQ.isError;
  const firstKey = pixKeys[0];
  const nextSlot = release.slots[0];

  return (
    <CnRoot area="seller">
      <main className="cn-page fn-page tf-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Sacar"
          subtitle="Saque do saldo disponível para a conta bancária da empresa, por Pix."
          actions={tabs}
        />
        <SectionTabs section="money" className="flex min-w-0 cn-rise" />

        {pauses.withdrawals && (
          <Notice tone="warn" icon={<PauseCircle aria-hidden />} title="Os saques estão pausados no momento">
            Não dá para pedir novos saques agora. O saldo continua seguro e os pedidos que já estão na fila seguem o fluxo normal. Assim que a equipe liberar, o botão volta a funcionar.
          </Notice>
        )}
        {!profileLoading && profile && !hasAddress && (
          <Notice tone="warn" icon={<MapPin aria-hidden />} title="Falta o endereço da empresa para sacar"
            actions={<Button size="sm" asChild><Link to="/perfil?focus=address">Completar endereço</Link></Button>}>
            Preencha o endereço na conta da empresa para liberar os saques.
          </Notice>
        )}

        <div className="cn-grid tf-top">
          <section className="cn-card tf-hero cn-col-8 cn-rise" style={rise(1)} aria-labelledby="tf-bal-h">
            <div className="tf-hero-top">
              <Wallet aria-hidden className="tf-hero-ic" />
              <h2 id="tf-bal-h">Saldo disponível</h2>
              <button type="button" className="tf-eye" onClick={toggleHidden} aria-pressed={hidden} aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}>
                {hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
              <span className="tf-pill">
                {fee == null
                  ? (feeQ.isError ? <>Taxa indisponível <button type="button" className="tf-pill-link" onClick={() => void feeQ.refetch()}>tentar de novo</button></> : "Lendo a taxa…")
                  : <>Taxa por saque <b className="cn-v">{formatBRL(fee)}</b></>}
              </span>
            </div>

            <div className="tf-amount">
              {balancePending ? <Skeleton width={320} height={56} /> : balanceError ? (
                <div className="tf-bal-err" role="alert">
                  <p>Não conseguimos ler o saldo agora.</p>
                  <Button size="sm" busy={balanceQ.isFetching} onClick={() => void balanceQ.refetch()}>Tentar de novo</Button>
                </div>
              ) : <Money size="hero" value={balance ?? 0} hidden={hidden} />}
            </div>
            <p className="tf-sub">
              {balance != null && balance < 0
                ? <span className="tf-neg">Saldo negativo. <Link to="/suporte?novo=payouts">Fale com o suporte</Link> se não souber o motivo.</span>
                : "Livre para sacar para a conta da empresa. A taxa sai do valor pedido."}
            </p>

            <div className="tf-acts">
              <Button variant="primary" size="lg" icon={<Send aria-hidden />} onClick={openWithdraw}>Sacar para a conta da empresa</Button>
              <Button size="lg" icon={<Landmark aria-hidden />} asChild><Link to="/financeiro/config">Dados bancários</Link></Button>
              <Button size="lg" icon={<Percent aria-hidden />} asChild className="tf-x"><Link to="/taxas">Taxas</Link></Button>
            </div>

            <div className="tf-trio">
              <div>
                <span className="tf-lbl"><Clock aria-hidden />A liberar</span>
                {retainedPending ? <Skeleton width={120} height={24} /> : retainedError
                  ? <strong className="tf-dash">—</strong>
                  : <strong><Money size="md" value={release.total} hidden={hidden} /></strong>}
                <em>{retainedError ? "não carregou" : nextSlot ? `próxima parte: ${nextSlot.label.toLowerCase()}` : "nada retido agora"}</em>
              </div>
              <div>
                <span className="tf-lbl"><Hourglass aria-hidden />Saques em análise</span>
                {wdPending ? <Skeleton width={120} height={24} /> : wdError
                  ? <strong className="tf-dash">—</strong>
                  : <strong><Money size="md" value={review.total} hidden={hidden} /></strong>}
                <em className={review.count > 0 ? "tf-warn" : undefined}>{wdError ? "não carregou" : review.count === 0 ? "nenhum pedido" : review.count === 1 ? "1 pedido na fila" : `${review.count} pedidos na fila`}</em>
              </div>
              <div>
                <span className="tf-lbl"><Building2 aria-hidden />Conta de destino</span>
                <strong className="tf-dest">{firstKey ? `Chave ${getPixKeyMeta(firstKey.key_type).label}` : "Nenhuma chave"}</strong>
                <em>{firstKey ? <span className="cn-code">{getPixKeyLabel(firstKey)}</span> : <Link to="/financeiro/config" className="cn-link">Cadastrar chave Pix</Link>}</em>
              </div>
            </div>
          </section>

          <div className="cn-col-4 fn-side">
            <Card className="tf-rel cn-rise" style={rise(2)} aria-labelledby="tf-rel-h">
              <div className="tf-card-h">
                <div>
                  <h2 id="tf-rel-h" className="cn-sec-title">Próximas liberações</h2>
                  <p>Quando cada valor retido cai no saldo disponível.</p>
                </div>
              </div>
              {retainedPending ? <div className="tf-rel-body"><Skeleton height={46} /><Skeleton height={46} /><Skeleton height={46} /></div>
                : retainedError ? <ErrorState title="Não deu para ler o que vai liberar" onRetry={() => void retainedQ.refetch()} retrying={retainedQ.isFetching} />
                : release.slots.length === 0 ? <p className="tf-rel-empty">Nada retido agora. Valores que ainda vão cair no saldo aparecem aqui, com o dia de cada parte.</p>
                : (
                  <ul className="tf-rel-list">
                    {release.slots.map((s: ReleaseSlot) => (
                      <li key={s.key} title={s.title}>
                        <span className="tf-day"><b>{s.day}</b><small>{s.weekday}</small></span>
                        <span className="tf-rel-l"><b>{s.label}</b><small>{s.title}</small></span>
                        <Money value={s.amount} hidden={hidden} />
                      </li>
                    ))}
                  </ul>
                )}
              {!retainedPending && !retainedError && release.slots.length > 0 && (
                <p className="tf-rel-total"><span>Total a liberar</span><Money value={release.total} hidden={hidden} /></p>
              )}
            </Card>

          </div>
        </div>

        <div className="cn-grid fn-bottom">
          <Card className="cn-col-8 fn-history cn-rise" style={rise(4)} aria-label="Histórico de saques">
            <div className="tf-card-h tf-card-h--table">
              <div>
                <h2 className="cn-sec-title">Histórico de saques</h2>
                <p>Cada pedido, com o destino, a taxa e quanto chegou na conta.</p>
              </div>
            </div>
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
              loading={wdPending}
              skeletonRows={4}
              error={wdError ? { title: "Não deu para carregar o histórico", text: "Confira sua conexão e tente de novo. Os saques continuam seguros.", onRetry: () => void withdrawalsQ.refetch(), retrying: withdrawalsQ.isFetching } : null}
              empty={withdrawals.length === 0
                ? { title: "Nenhum saque ainda", text: "Quando você pedir o primeiro saque, ele aparece aqui com a situação e o valor que chegou.", actions: <Button variant="primary" icon={<Send aria-hidden />} onClick={openWithdraw}>Sacar para a conta da empresa</Button> }
                : { title: "Nada com esse filtro", text: "Tente outra situação ou apague a busca.", actions: <Button variant="soft" onClick={() => { setSearch(""); setFilter("all"); setPage(1); }}>Limpar filtros</Button> }}
            />
            {!wdPending && !wdError && filtered.length > 0 && (
              <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} noun={filtered.length === 1 ? "saque" : "saques"} onPageChange={setPage} />
            )}
          </Card>

          <div className="cn-col-4 fn-side cn-rise" style={rise(5)}>
            <AutoWithdrawalSettings available={balance} />
            <Card className="tf-keys" aria-labelledby="tf-keys-h">
              <div className="tf-card-h">
                <div>
                  <h2 id="tf-keys-h" className="cn-sec-title">Chaves da empresa</h2>
                  <p>O saque sai por Pix para uma destas chaves.</p>
                </div>
                <Link to="/financeiro/config" className="cn-sec-link">Gerenciar</Link>
              </div>
              {pixKeys.length === 0 ? (
                <div className="tf-keys-empty">
                  <p>Nenhuma chave Pix cadastrada ainda.</p>
                  <Button size="sm" variant="soft" asChild><Link to="/financeiro/config">Cadastrar chave Pix</Link></Button>
                </div>
              ) : (
                <ul className="tf-keylist">
                  {pixKeys.slice(0, 3).map((k) => {
                    const meta = getPixKeyMeta(k.key_type);
                    return (
                      <li key={k.id}>
                        <span className="cn-chipic" data-tone="neutral"><meta.icon aria-hidden /></span>
                        <span className="tf-key-t"><b>Chave {meta.label}</b><small className="cn-code">{getPixKeyLabel(k)}</small></span>
                      </li>
                    );
                  })}
                  {pixKeys.length > 3 && <li className="tf-more">+{pixKeys.length - 3} {pixKeys.length - 3 === 1 ? "chave" : "chaves"}</li>}
                </ul>
              )}
            </Card>
            <Card className="tf-rules" aria-labelledby="tf-rules-h">
              <div className="tf-card-h"><h2 id="tf-rules-h" className="cn-sec-title">Como o saque funciona</h2></div>
              <ul className="tf-rule-list">
                <li><span className="cn-chipic" data-size="sm"><Percent aria-hidden /></span><span><b>A taxa sai do valor pedido</b><small>Você vê quanto chega antes de confirmar.</small></span></li>
                <li><span className="cn-chipic" data-size="sm" data-tone="ok"><ShieldCheck aria-hidden /></span><span><b>Todo pedido pede a sua senha</b><small>Ninguém saca só com o painel aberto.</small></span></li>
                <li><span className="cn-chipic" data-size="sm" data-tone="warn"><Hourglass aria-hidden /></span><span><b>Pedidos passam por análise</b><small>Recusado, o valor volta inteiro para o saldo.</small></span></li>
              </ul>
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
