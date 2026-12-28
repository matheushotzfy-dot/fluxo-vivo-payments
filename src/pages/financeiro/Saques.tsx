import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Download, FileText, Landmark, MapPin, PauseCircle, Send, Wallet, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlatformPauses } from "@/hooks/usePlatformPauses";
import { useProfile } from "@/hooks/useProfile";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useLedgerBalance, usePixKeys, useWithdrawals } from "@/hooks/useQueryData";
import { useSaquesVitrine } from "@/features/sub/useSubMoney";
import {
  FitLine,
  Amount, Button, Card, CnRoot, DataTable, Grid, IconButton, IdMask, KvList, Notice, PageHeader, Pagination, SearchInput, Skeleton, StatusChip, TileIcon,
  formatBRL, type Column,
} from "@/components/kit";
import type { Tables } from "@/integrations/supabase/types";
import AutoWithdrawalSettings from "@/components/financeiro/AutoWithdrawalSettings";
import { getPixKeyLabel, getPixKeyMeta } from "@/components/financeiro/WithdrawDestinationPicker";
import { releaseSlots, spDayKey, sumInReview, withdrawStatusKey, withdrawStatusView, type WithdrawStatusKey } from "@/components/financeiro/saquesModel";
import { useRefreshAfterWithdraw, useRetained, useWithdrawFee } from "@/components/financeiro/useSaquesData";
import { useIdempotencyKey } from "@/lib/idempotency";
import { parseBRL } from "@/components/seller-ui/money";
import { friendlyError } from "@/lib/friendlyError";
import { functionErrorMessage } from "@/lib/functionError";
import { openExternal } from "@/lib/safeUrl";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { Head, Pills, Trio } from "@/features/sub/opsv2/parts";
import { useSubAccount } from "@/components/seller-shell/subAccount";
import { SacarDialog } from "./SacarDialog";
import "@/components/financeiro/financeiro.css";
import "./sacar.css";

const PAGE_SIZE = 8;
type Withdrawal = Tables<"withdrawals">;
type Filter = Exclude<WithdrawStatusKey, "other"> | "all";

const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const SP_YEAR = new Intl.DateTimeFormat("pt-BR", { year: "numeric", timeZone: "America/Sao_Paulo" });
const SP_HM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const SP_DATE = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
/** "Hoje, 16:40", "19/12, 17:05" no ano corrente (de São Paulo) e "19/12/2025, 17:05" nos outros. */
const when = (iso: string) => {
  const d = new Date(iso);
  if (SP_DAY.format(d) === SP_DAY.format(new Date())) return `Hoje, ${SP_HM.format(d)}`;
  const sameYear = SP_YEAR.format(d) === SP_YEAR.format(new Date());
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(sameYear ? {} : { year: "numeric" }), timeZone: "America/Sao_Paulo" })}, ${SP_HM.format(d)}`;
};
const toneOf = (t: string) => (t === "ok" || t === "warn" || t === "bad" || t === "run" ? t : "neutral") as "ok" | "warn" | "bad" | "run" | "neutral";
const plain = (v: number) => formatBRL(v).replace("R$ ", "");
/** Célula de CSV que não vira fórmula na planilha. */
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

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
  const account = useSubAccount();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<0 | 1>(0);
  const [amount, setAmount] = useState("");
  const [pickedKey, setPickedKey] = useState("");
  const [copyPasteCode, setCopyPasteCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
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
  const today = useMemo(() => {
    const k = spDayKey(new Date());
    const rows = withdrawals.filter((w) => spDayKey(w.created_at) === k && withdrawStatusKey(w.status) !== "rejected");
    return { total: Math.round(rows.reduce((s, w) => s + Number(w.amount || 0), 0) * 100) / 100, count: rows.length };
  }, [withdrawals]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: withdrawals.length, approved: 0, pending: 0, rejected: 0 };
    for (const w of withdrawals) { const k = withdrawStatusKey(w.status); if (k !== "other") c[k] += 1; }
    return c;
  }, [withdrawals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (filter !== "all" && withdrawStatusKey(w.status) !== filter) return false;
      return !q || w.id.toLowerCase().includes(q) || formatBRL(Number(w.amount)).includes(q);
    });
  }, [withdrawals, search, filter]);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const requester = (w: Withdrawal) => (w.origin === "auto" ? "Saque automático" : profile?.full_name?.trim() || "Você");

  const openWithdraw = () => {
    if (pauses.withdrawals) { toast.error("Os saques estão pausados no momento. Tente de novo mais tarde."); return; }
    if (!hasAddress) { toast.error("Preencha seu endereço antes de solicitar saques"); navigate("/perfil?focus=address"); return; }
    if (!pickedKey && pixKeys[0]?.id) setPickedKey(pixKeys[0].id);
    setFormError(null); setPasswordError(null); setStep(0);
    setOpen(true);
  };

  /** Passo 1: confere o pedido (as mesmas regras de antes) e só então pede a senha. */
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
    setPasswordError(null);
    setStep(1);
  };

  const idem = useIdempotencyKey();
  /** Passo 2: o pedido com a senha, pela mesma função de sempre (`sensitive-financial-action`). */
  const confirm = async (password: string) => {
    if (!pending) return;
    setSubmitting(true); setPasswordError(null);
    const { data, error } = await supabase.functions.invoke("sensitive-financial-action", {
      body: { action: "request_withdrawal", password, payload: pending },
      headers: { "x-idempotency-key": idem.keyFor(pending) },
    });
    setSubmitting(false);
    // Sem resposta do servidor (queda de rede), a chave fica: repetir o MESMO pedido não cria um segundo saque.
    if (data || (error && (error as { name?: string }).name !== "FunctionsFetchError")) idem.settle();
    if (error || !data?.success) {
      const message = data?.error || (await functionErrorMessage(error, data, friendlyError(error)));
      // Senha errada: tenta de novo no mesmo passo. Outro motivo volta para o valor, com o motivo escrito lá.
      if (/senha/i.test(message)) { setPasswordError(message); return; }
      setPending(null); setStep(0); setFormError(message);
      void refreshAfter();
      return;
    }
    toast.success("Pedido de saque enviado");
    setPending(null); setOpen(false); setStep(0);
    setAmount(""); setCopyPasteCode(""); setPickedKey("");
    void refreshAfter();
  };

  const viewProof = async (path: string) => {
    const { data, error } = await supabase.storage.from("withdrawal-proofs").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { toast.error("Não foi possível abrir o comprovante agora."); return; }
    openExternal(data.signedUrl);
  };

  const exportar = () => {
    const head = "id;pedido_em;pedido_por;situacao;valor_pedido;taxa;valor_liquido;motivo_recusa";
    const lines = filtered.map((w) => [w.id, `${SP_DATE.format(new Date(w.created_at))} ${SP_HM.format(new Date(w.created_at))}`, requester(w), withdrawStatusView(w.status).label,
      Number(w.amount).toFixed(2).replace(".", ","), Number(w.fee_amount ?? 0).toFixed(2).replace(".", ","), Number(w.net_amount ?? 0).toFixed(2).replace(".", ","), w.rejection_reason ?? ""].map((x) => cell(String(x))).join(";"));
    baixarArquivo(`saques-${spDayKey(new Date())}.csv`, `\uFEFF${[head, ...lines].join("\r\n")}\r\n`);
  };

  const columns: Column<Withdrawal>[] = [
    { key: "when", header: "Pedido em", primary: true, cell: (w) => (
      <div className="cn-who"><TileIcon icon={w.origin === "auto" ? Zap : ArrowUpRight} tone={withdrawStatusKey(w.status) === "rejected" ? "bad" : "neutral"} /><div className="cn-who-text"><div className="cn-who-t">{when(w.created_at)}</div></div></div>
    ) },
    { key: "id", header: "ID do saque", cell: (w) => (
      <span className="sq2-id"><IdMask id={w.id} keep={12} label="ID do saque" />
        {w.payment_proof_url && <IconButton label="Ver comprovante" variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); void viewProof(w.payment_proof_url as string); }}><FileText aria-hidden /></IconButton>}</span>
    ) },
    { key: "by", header: "Pedido por", cell: (w) => <span className="ox-mut2">{requester(w)}</span> },
    { key: "status", header: "Situação", cell: (w) => {
      const st = withdrawStatusView(w.status);
      return (
        <span className="sq2-st">
          <StatusChip tone={toneOf(st.tone)}>{st.label}</StatusChip>
          {st.key === "rejected" && w.rejection_reason && <small title={w.rejection_reason}>{w.rejection_reason}</small>}
        </span>
      );
    } },
    { key: "fee", header: "Taxa", align: "end", cell: (w) => <span className="sq2-fee cn-v">{plain(withdrawStatusKey(w.status) === "rejected" ? 0 : Number(w.fee_amount ?? 0))}</span> },
    { key: "amount", header: "Valor pedido (R$)", align: "end", cell: (w) => <span className="cn-v">{plain(Number(w.amount))}</span> },
  ];

  const balanceError = !vit && balanceQ.isError && balance == null;
  // No vitrine nada espera o banco.
  const balancePending = !vit && balanceQ.isPending, retainedPending = !vit && retainedQ.isPending, retainedError = !vit && retainedQ.isError;
  const wdPending = !vit && withdrawalsQ.isPending, wdError = !vit && withdrawalsQ.isError;
  const firstKey = pixKeys[0];
  const nextSlot = release.slots[0];
  const payee = account.name;

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <main className="cn-page sq2-page">
        <PageHeader stack title="Sacar" subtitle="Leve o saldo disponível para a conta bancária da empresa, por Pix." actions={tabs} />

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

        <Grid cols="main">
          <Card className="sq2-hero" aria-labelledby="sq2-bal-h">
            <div className="sq2-hero-in">
              <div className="sq2-hero-top">
                <h2 id="sq2-bal-h"><Wallet aria-hidden />Saldo disponível</h2>
                <span className="sq2-fee-chip cn-only-d">
                  {fee == null
                    ? (feeQ.isError ? <>Taxa indisponível <button type="button" className="ox-link" onClick={() => void feeQ.refetch()}>tentar de novo</button></> : "Lendo a taxa…")
                    : <>Taxa por saque <b className="cn-v">{formatBRL(fee)}</b></>}
                </span>
              </div>
              <FitLine className="sq2-big ox-big">
                {balancePending ? <Skeleton width={320} height={56} /> : balanceError ? (
                  <div className="sq2-bal-err" role="alert">
                    <p>Não conseguimos ler o saldo agora.</p>
                    <Button size="sm" busy={balanceQ.isFetching} onClick={() => void balanceQ.refetch()}>Tentar de novo</Button>
                  </div>
                ) : <Amount value={balance ?? 0} />}
              </FitLine>
              <p className="sq2-sub">
                {balance != null && balance < 0
                  ? <span className="cn-tone-bad">Saldo negativo. <Link to="/suporte?novo=payouts" className="ox-link">Fale com o suporte</Link> se não souber o motivo.</span>
                  : fee != null ? `Livre para sacar agora para a conta da empresa. A taxa de ${formatBRL(fee)} sai do valor pedido.` : "Livre para sacar agora para a conta da empresa. A taxa sai do valor pedido."}
              </p>
              <div className="sq2-acts">
                <Button variant="primary" size="lg" icon={<Send aria-hidden />} onClick={openWithdraw}>Sacar para a conta da empresa</Button>
                <Button size="lg" icon={<Landmark aria-hidden />} asChild><Link to="/financeiro/config">Dados bancários</Link></Button>
              </div>
            </div>
            <Trio descBelow items={[
              { key: "l", label: "A liberar", value: retainedPending ? <Skeleton width={120} height={24} /> : retainedError ? "—" : <Amount value={release.total} />,
                desc: retainedError ? "Não carregou" : nextSlot ? `Próxima parte ${nextSlot.label.toLowerCase()}` : "Nada retido agora" },
              { key: "a", label: "Saques em análise", value: wdPending ? <Skeleton width={120} height={24} /> : wdError ? "—" : <Amount value={review.total} />,
                desc: wdError ? "Não carregou" : review.count === 0 ? "Nenhum pedido esperando" : review.count === 1 ? "1 pedido na fila" : `${review.count} pedidos na fila` },
              { key: "h", label: "Sacado hoje", value: wdPending ? <Skeleton width={120} height={24} /> : wdError ? "—" : <Amount value={today.total} />,
                desc: wdError ? "Não carregou" : today.count === 0 ? "Nenhum saque hoje" : today.count === 1 ? "1 pedido hoje" : `${today.count} pedidos hoje` },
            ]} />
          </Card>

          <Card pad className="sq2-dest" aria-labelledby="sq2-dest-h">
            <Head id="sq2-dest-h" title="Conta de destino" right={firstKey ? <StatusChip tone="ok">Cadastrada</StatusChip> : <StatusChip tone="warn">Falta cadastrar</StatusChip>} />
            {firstKey ? (
              <>
                <div className="cn-who sq2-dest-who">
                  <TileIcon icon={Landmark} size="lg" />
                  <div className="cn-who-text"><div className="cn-who-t">{payee ?? `Chave ${getPixKeyMeta(firstKey.key_type).label}`}</div><div className="cn-who-s">Chave Pix da empresa {getPixKeyMeta(firstKey.key_type).label}</div></div>
                </div>
                <KvList box items={[
                  { label: "Chave Pix", value: getPixKeyMeta(firstKey.key_type).label },
                  { label: "Chave", value: <span className="sq2-mono">{getPixKeyLabel(firstKey)}</span> },
                  { label: "Cadastrada em", value: firstKey.created_at ? SP_DATE.format(new Date(firstKey.created_at)) : "—" },
                ]} />
                <p className="sq2-note">
                  {pixKeys.length > 1 ? `Mais ${pixKeys.length - 1} ${pixKeys.length - 1 === 1 ? "chave cadastrada" : "chaves cadastradas"}. ` : ""}
                  Troque ou cadastre chaves em <Link to="/financeiro/config" className="ox-link">Dados bancários</Link>.
                </p>
              </>
            ) : (
              <div className="sq2-dest-empty">
                <p>Nenhuma chave Pix cadastrada ainda. O saque sai por Pix para uma chave da empresa.</p>
                <Button size="sm" variant="soft" asChild><Link to="/financeiro/config">Cadastrar chave Pix</Link></Button>
              </div>
            )}
          </Card>
        </Grid>

        <AutoWithdrawalSettings available={balance} />

        <Card aria-label="Histórico de saques">
          <Head title="Histórico de saques" sub="Cada pedido, com quem pediu, a taxa e a situação."
            right={<Button size="sm" className="cn-only-d" icon={<Download aria-hidden />} disabled={filtered.length === 0} onClick={exportar}>Exportar</Button>} />
          <div className="cn-fbar sq2-fbar">
            <Pills label="Filtrar por situação" value={filter} onChange={(v) => { setFilter(v); setPage(1); }} items={[
              { value: "all", label: "Todos", count: counts.all },
              { value: "pending", label: "Em análise", count: counts.pending },
              { value: "approved", label: "Concluídos", count: counts.approved },
              { value: "rejected", label: "Recusados", count: counts.rejected },
            ]} />
            <div className="cn-fbar-search"><SearchInput label="Buscar saque" size="sm" placeholder="ID ou valor" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
          </div>
          <DataTable
            caption="Histórico de saques"
            columns={columns}
            rows={pageItems}
            rowKey={(w) => w.id}
            loading={wdPending}
            skeletonRows={4}
            mobileRow={(w) => {
              const st = withdrawStatusView(w.status);
              return { lead: <TileIcon icon={w.origin === "auto" ? Zap : ArrowUpRight} tone={st.key === "rejected" ? "bad" : "neutral"} />, title: when(w.created_at), sub: `Pedido por ${requester(w)}`, value: <span className="cn-v">{plain(Number(w.amount))}</span>, valueSub: <StatusChip tone={toneOf(st.tone)}>{st.label}</StatusChip> };
            }}
            error={wdError ? { title: "Não deu para carregar o histórico", text: "Confira sua conexão e tente de novo. Os saques continuam seguros.", onRetry: () => void withdrawalsQ.refetch(), retrying: withdrawalsQ.isFetching } : null}
            empty={withdrawals.length === 0
              ? { icon: ArrowUpRight, title: "Nenhum saque ainda", text: "Quando você pedir o primeiro saque, ele aparece aqui com a situação e o valor que chegou.", actions: <Button variant="primary" icon={<Send aria-hidden />} onClick={openWithdraw}>Sacar para a conta da empresa</Button> }
              : { title: "Nada com esse filtro", text: "Tente outra situação ou apague a busca.", actions: <Button variant="soft" onClick={() => { setSearch(""); setFilter("all"); setPage(1); }}>Limpar filtros</Button> }}
          />
          {!wdPending && !wdError && filtered.length > 0 && (
            <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} noun={filtered.length === 1 ? "saque" : "saques"} onPageChange={setPage} />
          )}
        </Card>
      </main>

      <SacarDialog
        open={open}
        step={step}
        onOpenChange={(next) => { if (!next && !submitting) { setOpen(false); setFormError(null); setPasswordError(null); setPending(null); setStep(0); } }}
        onBack={() => { setStep(0); setPending(null); setPasswordError(null); }}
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
        payee={payee}
        requester={profile?.full_name?.trim() || null}
        error={step === 0 ? formError : null}
        passwordError={passwordError}
        busy={submitting}
        onSubmit={submit}
        onConfirm={(pw) => void confirm(pw)}
      />
    </CnRoot>
  );
}
