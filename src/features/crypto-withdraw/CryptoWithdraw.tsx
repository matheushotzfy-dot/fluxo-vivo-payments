import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, PauseCircle, RefreshCw, Timer, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlatformPauses } from "@/hooks/usePlatformPauses";
import {
  Button, Card, CardHead, Cell, CnRoot, CopyField, DataTable, Field, Icon, IconButton, IconChip, Input, Money, Notice, PageHeader, RowList, StatusTag, type Column,
} from "@/components/kit";
import { ReauthenticationDialog } from "@/components/security/ReauthenticationDialog";
import { useIdempotencyKey } from "@/lib/idempotency";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { maskBRL, parseBRL, toMaskedBRL } from "@/components/seller-ui/money";
import "@/components/financeiro/financeiro.css";
import { functionErrorMessage } from "@/lib/functionError";
import { openExternal } from "@/lib/safeUrl";
import { formatCurrency } from "@/lib/utils";
import { CRYPTO_KEY, requestQuote, useAvailableBalance, useCryptoWithdrawals, type CryptoWithdrawalRow } from "./cryptoApi";
import {
  CRYPTO_STATUS, addressProblem, amountProblem, clock, fmtPct, fmtRate, fmtUsdt, maxAmount, quotePreview, secondsLeft, shortAddress, tronChecksumOk, txUrl,
  type CryptoQuote, type CryptoTerms,
} from "./cryptoModel";

const fmt = formatCurrency;
const day = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });


/**
 * Saque em USDT pela rede TRON. Só aparece para conta liberada pelo dono (`SaquesHub` decide).
 *
 * O caminho tem três passos na mesma tela: valor e endereço, cotação (que vale por pouco tempo e mostra exatamente
 * quanto USDT chega) e a confirmação com a senha. O valor sai do saldo quando o pedido é aceito; o envio é feito
 * pela equipe e o hash aparece aqui embaixo.
 */
export default function CryptoWithdraw({ terms, tabs }: { terms: CryptoTerms; tabs: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const pauses = usePlatformPauses();
  const balanceQ = useAvailableBalance(user?.id);
  const historyQ = useCryptoWithdrawals(user?.id);
  const balance = balanceQ.data ?? null;

  const [amount, setAmount] = useState("");
  const [address, setAddress] = useState("");
  const [touched, setTouched] = useState(false);
  const [checksumBad, setChecksumBad] = useState(false);
  const [quote, setQuote] = useState<CryptoQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // O relógio só anda enquanto existe uma cotação aberta.
  useEffect(() => {
    if (!quote) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [quote]);

  const value = parseBRL(amount);
  const left = quote ? secondsLeft(quote.expiresAt, now) : 0;
  const expired = !!quote && left <= 0;
  const preview = useMemo(() => quotePreview(value, quote?.feePct ?? terms.feePct, quote?.rate ?? 0), [value, quote, terms.feePct]);
  const max = balance === null ? 0 : maxAmount(balance, terms);

  const amountError = amountProblem(value, balance, terms);
  const addressError = addressProblem(address) ?? (checksumBad ? "Esse endereço não confere: alguma letra está trocada. Copie e cole de novo." : null);
  const tooSmall = !!quote && !expired && !amountError && preview.usdt < terms.minUsdt ? `Com esse valor chegam menos de ${fmtUsdt(terms.minUsdt)} USDT, que é o mínimo.` : null;
  const paused = pauses.withdrawals;

  /** Confere os dois campos (o dígito verificador do endereço é assíncrono). */
  const validate = async (): Promise<boolean> => {
    setTouched(true); setFormError(null);
    if (amountError || addressProblem(address)) return false;
    const ok = await tronChecksumOk(address).catch(() => true); // sem a conta no navegador, quem decide é o servidor
    setChecksumBad(!ok);
    return ok;
  };

  const getQuote = async () => {
    if (quoting || paused) return;
    if (!(await validate())) return;
    setQuoting(true);
    try { setQuote(await requestQuote()); }
    catch (err) { setQuote(null); setFormError(err instanceof Error ? err.message : "Não foi possível obter a cotação agora."); }
    finally { setQuoting(false); }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!quote || expired) { await getQuote(); return; }
    if (!(await validate()) || tooSmall) return;
    setReauthOpen(true);
  };

  const idem = useIdempotencyKey();
  const confirm = async (password: string) => {
    if (!quote) return;
    setSubmitting(true);
    const payload = { amount: value, withdrawal_type: "crypto", crypto_currency: "USDT", crypto_network: "TRC20", crypto_address: address.trim(), crypto_quote_id: quote.id };
    const { data, error } = await supabase.functions.invoke("sensitive-financial-action", {
      body: { action: "request_withdrawal", password, payload },
      headers: { "x-idempotency-key": idem.keyFor(payload) },
    });
    setSubmitting(false);
    // Sem resposta do servidor (queda de rede), a chave fica: repetir o MESMO pedido não cria um segundo saque.
    if (data || (error && (error as { name?: string }).name !== "FunctionsFetchError")) idem.settle();
    if (error || !(data as { success?: boolean } | null)?.success) {
      const message = await functionErrorMessage(error, data, "Não foi possível enviar o pedido. Nada saiu do seu saldo.");
      // Senha errada: a pessoa tenta de novo no mesmo diálogo. Qualquer outro motivo volta para o formulário.
      if (/senha/i.test(message)) { toast.error(message); return; }
      setReauthOpen(false);
      setFormError(message);
      if (/cota[cç][aã]o|condi[cç][oõ]es/i.test(message)) setQuote(null);
      return;
    }
    toast.success(`Pedido enviado: ${fmtUsdt(preview.usdt)} USDT`);
    setReauthOpen(false); setQuote(null); setAmount(""); setAddress(""); setTouched(false); setFormError(null);
    void qc.invalidateQueries({ queryKey: CRYPTO_KEY });
    void qc.invalidateQueries({ queryKey: ["withdrawals"] });
  };

  const live = !!quote && !expired;
  const rows = historyQ.data ?? [];
  const amountMsg = touched && amountError ? amountError : undefined;
  const addressMsg = touched && addressError ? addressError : undefined;
  const limitHint = terms.first
    ? `No primeiro saque em cripto o limite é ${fmt(terms.firstLimit)}. Depois, ${fmt(terms.dailyLimit)} por dia.`
    : `Limite de ${fmt(terms.dailyLimit)} por dia em cripto. Hoje você já pediu ${fmt(terms.usedToday)}.`;

  const columns: Column<CryptoWithdrawalRow>[] = [
    {
      key: "usdt", header: "Saque", primary: true,
      cell: (w) => (
        <Cell lead={<IconChip tone="amber"><Zap aria-hidden /></IconChip>}
          main={w.crypto_amount != null ? `${fmtUsdt(Number(w.crypto_amount))} USDT` : "USDT"}
          sub={<><Money value={Number(w.amount)} />{w.crypto_rate != null ? `, cotação ${fmtRate(Number(w.crypto_rate))}` : ""}</>} />
      ),
    },
    { key: "to", header: "Para", hideOnMobile: true, cell: (w) => <span className="cn-code fn-mask">{w.crypto_address ? shortAddress(w.crypto_address) : "—"}</span> },
    { key: "when", header: "Quando", cell: (w) => <span className="fn-when"><b>{day(w.created_at)}</b></span> },
    {
      key: "status", header: "Situação", mobileEnd: true,
      cell: (w) => {
        const st = CRYPTO_STATUS[w.status] ?? CRYPTO_STATUS.pending;
        return (
          <span className="fn-status">
            <StatusTag tone={st.tone === "ok" ? "ok" : st.tone === "alert" ? "bad" : "warn"} live={st.tone === "wait"}>{st.label}</StatusTag>
            {w.status === "rejected" && w.rejection_reason && <small title={w.rejection_reason}>Motivo: {w.rejection_reason}</small>}
          </span>
        );
      },
    },
    {
      key: "hash", header: "Transação", align: "end", actions: true,
      cell: (w) => {
        const url = txUrl(w.crypto_tx_hash);
        if (!w.crypto_tx_hash) return <span className="cn-faint">—</span>;
        return (
          <span className="fn-hash">
            <CopyField value={w.crypto_tx_hash} label="hash da transação" display={shortAddress(w.crypto_tx_hash)} />
            {url && <IconButton label="Ver na rede" variant="outline" size="sm" onClick={() => openExternal(url)}><ExternalLink aria-hidden /></IconButton>}
          </span>
        );
      },
    },
  ];

  return (
    <CnRoot area="seller">
      <ReauthenticationDialog
        open={reauthOpen} busy={submitting}
        title="Confirme o saque em USDT"
        description={quote ? `${fmt(value)} saem do seu saldo e ${fmtUsdt(preview.usdt)} USDT vão para ${shortAddress(address.trim())}. Envio em cripto não tem como desfazer.` : undefined}
        onOpenChange={setReauthOpen} onConfirm={confirm}
      />
      <main className="cn-page fn-page">
        <PageHeader className="cn-rise" stack title="Saque em USDT" subtitle={<>Receba o seu saldo em USDT, na rede <b>TRON (TRC20)</b>.</>} actions={tabs} />
        <SectionTabs section="money" className="flex min-w-0 cn-rise" />
        {paused && (
          <Notice tone="warn" icon={<PauseCircle aria-hidden />} title="Os saques estão pausados no momento">
            Não dá para pedir novos saques agora. Seu saldo continua seguro e os pedidos que já estão na fila seguem o fluxo normal.
          </Notice>
        )}

        <div className="cn-grid fn-cw">
          <form onSubmit={onSubmit} noValidate className="cn-card cn-card--pad cn-col-7 fn-cw-form cn-rise" aria-label="Pedir saque em USDT">
            <div className="fn-cw-head">
              <IconChip tone="amber" size="lg"><Zap aria-hidden /></IconChip>
              <div className="min-w-0 flex-1">
                <h2 className="cn-h2">USDT na rede TRON</h2>
                <p className="cn-small cn-muted">Taxa de saque de {fmtPct(terms.feePct)}, já mostrada na cotação.</p>
              </div>
              <div className="fn-cw-bal">
                <small>Disponível</small>
                {balanceQ.isError ? (
                  <Button size="sm" variant="soft" busy={balanceQ.isFetching} onClick={() => void balanceQ.refetch()}>Tentar de novo</Button>
                ) : balance === null ? <span aria-label="Carregando saldo" className="cn-skel" style={{ width: 110, height: 22 }} />
                  : <Money size="md" value={balance} />}
              </div>
            </div>
            {balanceQ.isError && <Notice tone="bad">Não conseguimos ler o seu saldo agora. Sem ele o pedido fica parado.</Notice>}

            <Field label="Quanto sacar" error={amountMsg} hint={limitHint}>
              {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" autoComplete="off" placeholder="0,00" value={amount} onChange={(e) => setAmount(maskBRL(e.target.value))} />}
            </Field>
            {max >= 10 && (
              <div className="fn-cw-max">
                <Button size="sm" variant="soft" onClick={() => setAmount(toMaskedBRL(max))}>Usar {fmt(max)}</Button>
              </div>
            )}
            <Field label="Endereço da carteira (TRC20)" error={addressMsg} hint="Use o endereço de depósito de USDT na rede TRON da sua carteira ou corretora. Começa com T e tem 34 caracteres.">
              {(c) => (
                <Input {...c} className="fn-cw-addr" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="T…" maxLength={40}
                  value={address} onChange={(e) => { setAddress(e.target.value.replace(/\s/g, "")); setChecksumBad(false); }} />
              )}
            </Field>

            {formError && <Notice tone="bad">{formError}</Notice>}

            <div className="fn-cw-acts">
              <Button type="submit" variant="primary" size="lg" busy={quoting} disabled={paused || balance === null}
                icon={live ? <Check aria-hidden /> : quote ? <RefreshCw aria-hidden /> : undefined}>
                {quoting ? "Buscando a cotação" : live ? "Confirmar saque" : quote ? "Atualizar cotação" : "Ver cotação"}
              </Button>
              {live && <Button size="lg" variant="ghost" icon={<RefreshCw aria-hidden />} disabled={quoting} onClick={() => void getQuote()}>Atualizar cotação</Button>}
            </div>
          </form>

          <div className="cn-col-5 fn-side cn-rise">
            {quote ? (
              <section aria-label="Cotação" aria-live="polite" className="fn-quote" data-expired={expired || undefined}>
                <p className="fn-quote-eyebrow">Você recebe</p>
                <p className="fn-quote-n">{fmtUsdt(preview.usdt)} <span>USDT</span></p>
                <dl className="fn-quote-dl">
                  <div><dt>Valor do saque</dt><dd>{fmt(value)}</dd></div>
                  <div><dt>Taxa de saque ({fmtPct(quote.feePct)})</dt><dd>{fmt(-preview.fee)}</dd></div>
                  <div><dt>Cotação</dt><dd>{fmtRate(quote.rate)} por USDT</dd></div>
                </dl>
                <p className="fn-quote-clock" data-warn={!expired && left <= 15 ? "" : undefined}>
                  <Timer aria-hidden />
                  {expired ? "A cotação venceu. Atualize para ver o valor de agora." : `Cotação válida por ${clock(left)}. Confirmando dentro desse tempo, é esse o valor que você recebe.`}
                </p>
                {tooSmall && <p role="alert" className="fn-quote-err">{tooSmall}</p>}
              </section>
            ) : (
              <div className="fn-quote" data-empty="">
                <p className="fn-quote-eyebrow">Você recebe</p>
                <p className="fn-quote-n">0,00 <span>USDT</span></p>
                <p className="fn-quote-hint">Digite o valor e o endereço e peça a cotação: ela mostra exatamente quanto USDT chega e vale por pouco tempo.</p>
              </div>
            )}
            <Card pad className="fn-rules" aria-label="Como funciona o saque em USDT">
              <h2 className="cn-h3">Como funciona</h2>
              <RowList items={[
                { key: "q", lead: <IconChip tone="blue" size="sm"><Timer aria-hidden /></IconChip>, title: "Cotação travada", sub: "A quantidade de USDT é a da cotação que você confirmar, mesmo que o preço mude depois." },
                { key: "s", lead: <IconChip tone="teal" size="sm"><Icon name="wallet" /></IconChip>, title: "Saldo reservado", sub: "O valor sai do seu saldo quando o pedido é aceito. Se a equipe recusar, ele volta inteiro." },
                { key: "e", lead: <IconChip tone="sky" size="sm"><Icon name="withdraw" /></IconChip>, title: "Envio pela equipe", sub: "A equipe confere o pedido e envia. Você recebe um aviso e o hash da transação fica aqui." },
                { key: "n", lead: <IconChip tone="coral" size="sm"><Icon name="shield" /></IconChip>, title: "Sem volta", sub: "Envio em cripto não tem como desfazer. Confira o endereço e a rede antes de confirmar." },
              ]} />
            </Card>
          </div>
        </div>

        <Card className="cn-rise fn-history" aria-label="Saques em USDT">
          <CardHead title="Seus saques em USDT" description={rows.length > 0 ? "Os pedidos, com a situação e o hash da transação quando forem enviados." : undefined} />
          <DataTable
            caption="Seus saques em USDT"
            columns={columns}
            rows={rows}
            rowKey={(w) => w.id}
            loading={historyQ.isPending}
            skeletonRows={2}
            error={historyQ.isError ? { title: "Não foi possível carregar os pedidos", onRetry: () => void historyQ.refetch(), retrying: historyQ.isFetching } : null}
            empty={{ title: "Nenhum saque em USDT ainda", text: "Os pedidos aparecem aqui, com a situação e o hash da transação quando forem enviados." }}
          />
        </Card>
      </main>
    </CnRoot>
  );
}
