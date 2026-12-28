/**
 * Taxas e limites da Sub (`/taxas`, docs/sub/especificacao.md §14): tarifa por operação, simulador
 * ("se eu receber R$ 100, sobra R$ X"), limites com quanto já foi usado e pedido de aumento.
 *
 * Site real: as taxas vêm das mesmas fontes da antiga `/financeiro/taxas` (que agora redireciona para cá) (`useSubFees`, só leitura). Só existem hoje
 * o Pix recebido, o saque para a conta da empresa, o limite por cobrança e a retenção; o resto diz que ainda não
 * existe. O pedido de aumento vira um chamado. Vitrine: tabela completa de exemplo.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Calculator, CalendarDays, Hash, Info, Landmark, Layers, Moon, QrCode, Send, ShieldAlert, TrendingUp, Undo2, Wallet, type LucideIcon } from "lucide-react";
import { Amount, Bar, Button, Card, CardHead, CnRoot, Dialog, ErrorState, Field, Grid, Input, Note, PageHeader, SectionTitle, Select, Skeleton, StatusChip, Textarea, TileIcon, type SubTone } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import { useSubFees } from "@/features/sub/ops/useSubFees";
import type { FeeLine, LimitLine, LimitRequest } from "@/features/sub/ops/opsTypes";
import { chargeFee } from "@/features/sub/ops/splitModel";
import { reasonProblem } from "@/features/sub/ops/subcontaModel";
import { fmtDate, fmtInt, parseMoney } from "@/features/sub/ops/opsFormat";
import "@/features/sub/ops/ops.css";
import "./taxas.css";

const FEE_ICON: Record<string, [LucideIcon, SubTone]> = {
  pix_in: [ArrowDownLeft, "ok"], pix_out: [ArrowUpRight, "neutral"], refund: [Undo2, "warn"], med: [ShieldAlert, "bad"],
  withdraw: [Wallet, "neutral"], internal: [Layers, "neutral"],
};
const LIMIT_ICON: Record<string, LucideIcon> = { per_charge: QrCode, per_tx: Send, daily: CalendarDays, nightly: Moon, monthly: Landmark, count: Hash };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pctTxt = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
/** "R$ 103,4 mi" para valores grandes; abaixo de um milhão, o valor inteiro. */
const big = (n: number) => (n >= 10_000_000 ? `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : brl(n));

function FeeValue({ f }: { f: FeeLine }) {
  if (f.pct == null && (f.fixed == null || f.fixed === 0)) return <span className="tx-v cn-tone-ok">Sem custo</span>;
  const main = f.pct != null ? `${pctTxt(f.pct)}${f.fixed ? ` + ${brl(f.fixed)}` : ""}` : brl(f.fixed ?? 0);
  const range = f.min != null || f.max != null ? `${f.min != null ? `mínimo ${brl(f.min)}` : ""}${f.min != null && f.max != null ? ", " : ""}${f.max != null ? `máximo ${brl(f.max)}` : ""}` : null;
  return <span className="tx-v">{main}{range && <small>{range}</small>}</span>;
}

export default function TaxasLimites() {
  const { data, loading: showLoading } = useOpsShowcase();
  const real = !data && !showLoading;
  const rf = useSubFees(real);
  const [requests, setRequests] = useState<LimitRequest[] | null>(null);
  useEffect(() => { if (data && !requests) setRequests(data.limitRequests); }, [data, requests]);
  const [asking, setAsking] = useState(false);
  const [raw, setRaw] = useState("100,00");

  // Se a leitura falhou, nada de tabela nem simulador: os valores padrão pareceriam os da conta.
  const failed = real && rf.error;
  const fees: FeeLine[] | null = data ? data.fees : real && !rf.loading && !rf.error ? [
    { id: "pix_in", label: "Pix recebido", note: "Por cobrança paga", pct: rf.pixPct, fixed: rf.pixFixed },
    { id: "withdraw", label: "Saque para a conta da empresa", note: "Por saque", pct: null, fixed: rf.withdrawFee },
  ] : null;
  const pixIn = fees?.find((f) => f.id === "pix_in");
  const amount = parseMoney(raw) ?? 0;
  const fee = pixIn ? chargeFee(amount, { pct: pixIn.pct ?? 0, fixed: pixIn.fixed ?? 0, min: pixIn.min, max: pixIn.max }) : 0;
  const limits: LimitLine[] | null = data ? data.limits : real ? (rf.maxTicket === undefined ? null : rf.maxTicket ? [{ id: "per_charge", label: "Valor máximo por cobrança", note: "Vale para cada QR Code", used: null, limit: rf.maxTicket, resets: "—" }] : []) : null;
  const pending = useMemo(() => (requests ?? []).filter((r) => r.status === "analise"), [requests]);

  const askBtn = data ? <Button variant="primary" icon={<TrendingUp aria-hidden />} onClick={() => setAsking(true)}>Pedir aumento de limite</Button>
    : real ? <Button asChild variant="primary" icon={<TrendingUp aria-hidden />}><Link to="/suporte?novo=payouts">Pedir aumento de limite</Link></Button> : undefined;

  return (
    <CnRoot area="seller">
      <Seo title="Taxas e limites | CoinPag Sub" description="Tarifas e limites da sua empresa." path="/taxas" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Taxas e limites" subtitle="Quanto custa cada operação e até quanto a sua empresa pode movimentar, sem letra miúda." actions={askBtn} />

        {failed && (
          <Card><ErrorState title="Não foi possível carregar as suas taxas" text="Os valores podem não ser os que a sua conta paga. Tente de novo." onRetry={rf.retry} /></Card>
        )}

        {!failed && <>
        <Grid cols="main" className="cn-rise">
          <Card aria-label="Tarifas">
            <CardHead title="Tarifas por operação"
              description={data ? "Definidas no contrato de 01/07/2026. O extrato cobra exatamente estes valores." : rf.personalized ? "Condição combinada para a sua conta. O extrato cobra exatamente estes valores." : "Padrão da plataforma para a sua conta. O extrato cobra exatamente estes valores."} />
            {!fees ? <div className="cn-card-body"><Skeleton height={220} /></div> : (
              <ul className="tx-fees">
                {fees.map((f) => {
                  const [Ic, tone] = FEE_ICON[f.id] ?? [Calculator, "neutral" as SubTone];
                  return <li key={f.id}><TileIcon icon={Ic} tone={tone} /><span className="tx-fee-t"><b>{f.label}</b><small>{f.note}</small></span><FeeValue f={f} /></li>;
                })}
              </ul>
            )}
            {real && fees && (
              <p className="tx-foot">Pix enviado a terceiros, devolução, MED e transferência entre subcontas ainda não existem nesta conta: as tarifas delas aparecem aqui quando entrarem no ar.</p>
            )}
          </Card>

          <Card pad aria-label="Simulador" className="tx-sim">
            <div className="flex items-center gap-3"><TileIcon icon={Calculator} tone="neutral" /><div><h2 className="tx-h">Quanto sobra</h2><p className="cn-small cn-mut">Simule uma cobrança Pix paga</p></div></div>
            <Field label="Se eu receber" className="tx-sim-in">{(c) => <Input {...c} size="lg" money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}</Field>
            {!pixIn ? <Skeleton height={120} /> : (
              <>
                <div className="tx-sim-fee"><span>Tarifa do Pix recebido</span><b className="cn-v">− {brl(fee)}</b></div>
                <div className="tx-sim-out"><span>Sobra para você</span><span className="tx-sim-big"><Amount value={Math.max(0, amount - fee)} /></span></div>
                {real && rf.pixHold?.active && <p className="cn-small cn-mut">Retenção da conta: {rf.pixHold.text.toLowerCase().replace("de cada venda", "de cada Pix recebido")}.</p>}
                <ul className="tx-ex" aria-label="Outros valores">
                  {[50, 500, 5_000].map((v) => {
                    const t = chargeFee(v, { pct: pixIn.pct ?? 0, fixed: pixIn.fixed ?? 0, min: pixIn.min, max: pixIn.max });
                    return <li key={v}><span>Recebendo {brl(v)}</span><span>sobra <b className="cn-v">{brl(v - t)}</b></span></li>;
                  })}
                </ul>
              </>
            )}
          </Card>
        </Grid>

        <SectionTitle title={<span className="tx-sec">Limites da empresa<small>Cada subconta pode ter limite menor. Diminuir vale na hora; aumentar depende de aprovação.</small></span>} />
        {!limits ? <Skeleton height={160} /> : limits.length === 0 ? (
          <Card pad><p className="cn-mut">Sem limite por cobrança definido para a sua conta.</p></Card>
        ) : (
          <Grid cols="3" className="cn-rise">
            {limits.map((l) => {
              const usedPct = l.used != null ? (l.used / l.limit) * 100 : null;
              const tone = usedPct == null ? undefined : usedPct >= 90 ? "bad" as const : usedPct >= 75 ? "warn" as const : undefined;
              const v = (n: number) => (l.unit === "count" ? fmtInt(n) : big(n));
              const Ic = LIMIT_ICON[l.id] ?? Landmark;
              return (
                <Card pad key={l.id} className="tx-lim" aria-label={l.label}>
                  <div className="flex items-start gap-3">
                    <TileIcon icon={Ic} tone={l.id === "daily" ? undefined : "neutral"} />
                    <div className="min-w-0 flex-1"><b className="tx-lim-t">{l.label}</b><p className="cn-small cn-mut">{l.note}</p></div>
                    {tone && <StatusChip tone={tone}>{tone === "bad" ? "Quase no limite" : "Perto do fim"}</StatusChip>}
                  </div>
                  <div className="tx-lim-v">
                    <span className="cn-v">{l.used != null ? v(l.used) : v(l.limit)}</span>
                    <small>{l.used != null ? `de ${v(l.limit)}` : "por operação"}</small>
                  </div>
                  {usedPct != null && <Bar value={usedPct} tone={tone} label={`${Math.round(usedPct)}% usado`} />}
                  <p className="tx-lim-f">{usedPct != null ? `${fmtInt(usedPct)}% usado` : "Cada operação acima disso é recusada"}{l.resets !== "—" ? `, reinicia ${/^\d/.test(l.resets) ? `às ${l.resets}` : `em ${l.resets}`}` : ""}</p>
                </Card>
              );
            })}
          </Grid>
        )}
        {real && <p className="cn-small cn-mut">Limites de envio (por dia, noturno, por mês) entram com os envios Pix a terceiros. Hoje vale o limite por cobrança{rf.pixHold?.active ? " e a retenção do Pix" : ""}.</p>}
        </>}

        {data && (
          <Card className="cn-rise" aria-label="Pedidos de aumento">
            <CardHead title="Pedidos de aumento" description="A sua gerente analisa em até 2 dias úteis." action={pending.length > 0 ? <StatusChip tone="warn">{pending.length} em análise</StatusChip> : undefined} />
            <ul className="tx-fees">
              {(requests ?? []).map((r) => (
                <li key={r.id}>
                  <TileIcon icon={TrendingUp} tone={r.status === "aprovado" ? "ok" : r.status === "recusado" ? "bad" : "warn"} />
                  <span className="tx-fee-t"><b>{r.label}: {big(r.from)} para {big(r.to)}</b><small>{r.reason}. Pedido em {fmtDate(r.at)}.</small></span>
                  <StatusChip tone={r.status === "aprovado" ? "ok" : r.status === "recusado" ? "bad" : "warn"}>{r.status === "aprovado" ? "Aprovado" : r.status === "recusado" ? "Recusado" : "Em análise"}</StatusChip>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </main>

      {data && <RaiseDialog open={asking} onOpenChange={setAsking} limits={data.limits} onSent={(r) => setRequests((l) => [r, ...(l ?? [])])} />}
    </CnRoot>
  );
}

function RaiseDialog({ open, onOpenChange, limits, onSent }: { open: boolean; onOpenChange: (o: boolean) => void; limits: LimitLine[]; onSent: (r: LimitRequest) => void }) {
  const first = limits.find((l) => l.used != null && l.used / l.limit >= 0.75) ?? limits.find((l) => l.used != null) ?? limits[0]!;
  const [which, setWhich] = useState(first.id);
  const [raw, setRaw] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (open) { setWhich(first.id); setRaw(""); setReason(""); setTouched(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const lim = limits.find((l) => l.id === which)!;
  const value = parseMoney(raw);
  const fmt = (n: number) => (lim.unit === "count" ? fmtInt(n) : big(n));
  const valueErr = value == null ? "Informe o novo valor." : value <= lim.limit ? `Precisa ser maior que o atual (${fmt(lim.limit)}). Para diminuir, fale com a gerente.` : null;
  const reasonErr = reasonProblem(reason, 15);
  const up = value != null && value > lim.limit ? Math.round(((value - lim.limit) / lim.limit) * 100) : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title="Pedir aumento de limite" description="O pedido vai para a sua gerente e para a análise de risco, como um chamado em Suporte."
      onSubmit={(e) => {
        e.preventDefault(); setTouched(true);
        if (valueErr || reasonErr || value == null) return;
        onSent({ id: `lr_${Date.now()}`, limitId: lim.id, label: lim.label, from: lim.limit, to: value, reason: reason.trim(), status: "analise", at: new Date().toISOString() });
        onOpenChange(false);
        toast.success("Pedido enviado. A gerente responde em até 2 dias úteis.");
      }}
      footerLead="Abre um chamado em Suporte"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" variant="primary" icon={<Send aria-hidden />}>Enviar pedido</Button></>}>
      <Field label="Qual limite">{(c) => <Select {...c} value={which} onValueChange={setWhich} options={limits.map((l) => ({ value: l.id, label: l.used != null ? `${l.label}, ${fmtInt((l.used / l.limit) * 100)}% usado` : l.label }))} />}</Field>
      <div className="tx-raise">
        <div className="tx-raise-box"><small>Limite de hoje</small><b className="cn-v">{fmt(lim.limit)}</b></div>
        <ArrowRight aria-hidden className="tx-raise-arrow" />
        <Field label="Novo limite pedido" error={touched ? valueErr : null} className="tx-raise-new">
          {(c) => <Input {...c} money={lim.unit !== "count"} prefix={lim.unit === "count" ? undefined : "R$"} inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}
        </Field>
      </div>
      {up != null && <p className="cn-small cn-mut" style={{ marginTop: -8 }}>Aumento de {fmtInt(up)}%. Pedidos grandes podem pedir um documento que mostre o volume esperado.</p>}
      <Field label="Por que você precisa" error={touched ? reasonErr : null} hint={`${reason.length} de 300 caracteres. Volume esperado, sazonalidade, novos sellers.`}>
        {(c) => <Textarea {...c} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      <Note icon={Info}>Enquanto o pedido é analisado, o limite atual continua valendo. A resposta chega no chamado, em Suporte; documentos de apoio vão por lá.</Note>
    </Dialog>
  );
}
