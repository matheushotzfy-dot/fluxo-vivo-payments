/**
 * Taxas e limites da Sub (`/taxas`, docs/sub/especificacao.md §14): tarifa por operação, simulador
 * ("se eu receber R$ 100, sobra R$ X"), limites com quanto já foi usado e pedido de aumento.
 *
 * Site real: as taxas vêm das mesmas fontes de `/financeiro/taxas` (`useSubFees`, só leitura). Só existem hoje
 * o Pix recebido, o saque para a conta da empresa, o limite por cobrança e a retenção; o resto diz que ainda não
 * existe. O pedido de aumento vira um chamado. Vitrine: tabela completa de exemplo.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Layers, Moon, Percent, ShieldAlert, TrendingUp, Undo2, Wallet } from "lucide-react";
import { Button, Card, CnRoot, Dialog, ErrorState, Field, Input, Money, Notice, PageHeader, Select, Skeleton, StatusTag, Textarea } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import { useSubFees } from "@/features/sub/ops/useSubFees";
import type { FeeLine, LimitLine, LimitRequest } from "@/features/sub/ops/opsTypes";
import { chargeFee } from "@/features/sub/ops/splitModel";
import { reasonProblem } from "@/features/sub/ops/subcontaModel";
import { fmtDate, fmtInt, parseMoney } from "@/features/sub/ops/opsFormat";
import { HBar, St, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

const FEE_ICON: Record<string, JSX.Element> = {
  pix_in: <ArrowDownLeft aria-hidden />, pix_out: <ArrowUpRight aria-hidden />, refund: <Undo2 aria-hidden />, med: <ShieldAlert aria-hidden />,
  withdraw: <Wallet aria-hidden />, internal: <Layers aria-hidden />,
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pctTxt = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

function FeeValue({ f }: { f: FeeLine }) {
  if (f.pct == null && (f.fixed == null || f.fixed === 0)) return <span className="optx-v">Grátis</span>;
  return (
    <span className="optx-v">
      {f.pct != null ? pctTxt(f.pct) : brl(f.fixed ?? 0)}
      {f.pct != null && f.fixed ? <small>+ {brl(f.fixed)} por operação</small> : null}
      {f.min != null || f.max != null ? <small>{f.min != null ? `mín. ${brl(f.min)}` : ""}{f.min != null && f.max != null ? ", " : ""}{f.max != null ? `máx. ${brl(f.max)}` : ""}</small> : null}
    </span>
  );
}

export default function TaxasLimites() {
  const { data, loading: showLoading } = useOpsShowcase();
  const real = !data && !showLoading;
  const rf = useSubFees(real);
  const [requests, setRequests] = useState<LimitRequest[] | null>(null);
  useEffect(() => { if (data && !requests) setRequests(data.limitRequests); }, [data, requests]);
  const [asking, setAsking] = useState(false);
  const [raw, setRaw] = useState("100,00");

  const fees: FeeLine[] | null = data ? data.fees : real && !rf.loading ? [
    { id: "pix_in", label: "Pix recebido", note: "Por cobrança paga", pct: rf.pixPct, fixed: rf.pixFixed },
    { id: "withdraw", label: "Saque para a conta da empresa", note: "Por saque", pct: null, fixed: rf.withdrawFee },
  ] : null;
  const pixIn = fees?.find((f) => f.id === "pix_in");
  const amount = parseMoney(raw) ?? 0;
  const fee = pixIn ? chargeFee(amount, { pct: pixIn.pct ?? 0, fixed: pixIn.fixed ?? 0, min: pixIn.min, max: pixIn.max }) : 0;
  const limits: LimitLine[] | null = data ? data.limits : real ? (rf.maxTicket === undefined ? null : rf.maxTicket ? [{ id: "per_charge", label: "Valor máximo por cobrança", note: "Vale para cada QR Code", used: null, limit: rf.maxTicket, resets: "—" }] : []) : null;
  const pending = useMemo(() => (requests ?? []).filter((r) => r.status === "analise"), [requests]);

  return (
    <CnRoot area="seller">
      <Seo title="Taxas e limites | CoinPag Sub" description="Tarifas e limites da sua empresa." path="/taxas" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Taxas e limites" subtitle="Quanto custa cada operação e até quanto a sua empresa pode movimentar, sem letra miúda."
          status={real && !rf.loading && !rf.error ? <StatusTag tone={rf.personalized ? "ok" : "neutral"}>{rf.personalized ? "Condição da sua conta" : "Padrão da plataforma"}</StatusTag> : data ? <StatusTag tone="ok">Contrato de 01/07/2026</StatusTag> : undefined}
          actions={data ? <Button variant="primary" icon={<TrendingUp />} onClick={() => setAsking(true)}>Pedir aumento de limite</Button>
            : real ? <Link to="/suporte?novo=payouts" className="cn-btn cn-btn--primary"><TrendingUp aria-hidden />Pedir aumento de limite</Link> : undefined} />

        {real && rf.error && (
          <Card><ErrorState title="Não foi possível carregar as suas taxas" text="Os valores podem não ser os que a sua conta paga. Tente de novo." onRetry={rf.retry} /></Card>
        )}

        <div className="op-grid op-grid--2">
          <Card className="cn-rise" style={rise(1)} aria-label="Tarifas">
            <div className="op-card-h"><div><h2>Tarifas por operação</h2><p>Definidas no contrato. O extrato mostra exatamente estas tarifas.</p></div></div>
            {!fees ? <div className="op-card-b"><Skeleton height={180} /></div> : (
              <ul className="optx-fees">
                {fees.map((f) => (
                  <li key={f.id}><span className="cn-chipic" data-tone={f.id === "pix_in" ? undefined : "neutral"}>{FEE_ICON[f.id] ?? <Percent aria-hidden />}</span><span><b>{f.label}</b><small>{f.note}</small></span><FeeValue f={f} /></li>
                ))}
              </ul>
            )}
            {real && fees && (
              <p className="op-foot">Pix enviado a terceiros, devolução, MED e transferência entre subcontas ainda não existem nesta conta: as tarifas delas aparecem aqui quando entrarem no ar.</p>
            )}
          </Card>

          <Card className="cn-rise" style={rise(2)} aria-label="Simulador">
            <div className="op-card-h"><div><h2>Quanto sobra</h2><p>Simule uma cobrança Pix paga.</p></div></div>
            <div className="op-card-b optx-sim">
              <Field label="Se eu receber">{(c) => <Input {...c} size="lg" money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}</Field>
              {!pixIn ? <Skeleton height={90} /> : (
                <>
                  <div className="optx-sim-out" data-muted><span>Tarifa do Pix recebido</span><Money value={-fee} tone="muted" /></div>
                  <div className="optx-sim-out"><span>Sobra para você</span><Money size="lg" value={Math.max(0, amount - fee)} /></div>
                  {real && rf.pixHold?.active && <p className="op-small">Retenção da conta: {rf.pixHold.text.toLowerCase()}.</p>}
                  <ul className="optx-ex" aria-label="Outros valores">
                    {[50, 500, 5_000, 50_000].map((v) => {
                      const t = chargeFee(v, { pct: pixIn.pct ?? 0, fixed: pixIn.fixed ?? 0, min: pixIn.min, max: pixIn.max });
                      return <li key={v}><span>Recebendo {brl(v)}</span><span>tarifa {brl(t)}, sobra <b className="cn-v">{brl(v - t)}</b></span></li>;
                    })}
                  </ul>
                </>
              )}
            </div>
          </Card>
        </div>

        <Card className="cn-rise" style={rise(3)} aria-label="Limites">
          <div className="op-card-h">
            <div><h2>Limites</h2><p>Da empresa. Cada subconta pode ter limite menor. Você pode diminuir na hora; aumentar só com aprovação.</p></div>
          </div>
          {!limits ? <div className="op-card-b"><Skeleton height={160} /></div> : limits.length === 0 ? (
            <p className="op-foot" style={{ borderTop: 0 }}>Sem limite por cobrança definido para a sua conta.</p>
          ) : (
            <ul className="optx-limits">
              {limits.map((l) => {
                const usedPct = l.used != null ? (l.used / l.limit) * 100 : null;
                const tone = usedPct == null ? undefined : usedPct >= 90 ? "bad" : usedPct >= 70 ? "warn" : undefined;
                const v = (n: number) => (l.unit === "count" ? fmtInt(n) : brl(n));
                return (
                  <li key={l.id}>
                    <span><b>{l.label}</b><small>{l.note}{l.resets !== "—" ? `. Reinicia às ${l.resets}` : ""}</small></span>
                    <span className="optx-lim-v"><strong className="cn-v">{v(l.limit)}</strong>{l.used != null ? <span className="cn-v">{v(l.used)} usados</span> : "por operação"}</span>
                    {l.used != null && <HBar value={l.used} max={l.limit} tone={tone} />}
                  </li>
                );
              })}
            </ul>
          )}
          {real && <p className="op-foot">Limites de envio (por dia, noturno, por mês) entram com os envios Pix a terceiros. Hoje vale o limite por cobrança{rf.pixHold?.active ? " e a retenção do Pix" : ""}.</p>}
        </Card>

        {data && (
          <Card className="cn-rise" style={rise(4)} aria-label="Pedidos de aumento">
            <div className="op-card-h"><div><h2>Pedidos de aumento</h2><p>A sua gerente analisa em até 2 dias úteis.</p></div>
              {pending.length > 0 && <St tone="warn">{pending.length} em análise</St>}</div>
            <ul className="optx-limits">
              {(requests ?? []).map((r) => (
                <li key={r.id}>
                  <span><b>{r.label}</b><small>{brl(r.from)} para {brl(r.to)}. {r.reason}. Pedido em {fmtDate(r.at)}.</small></span>
                  <St tone={r.status === "aprovado" ? "ok" : r.status === "recusado" ? "bad" : "warn"}>{r.status === "aprovado" ? "Aprovado" : r.status === "recusado" ? "Recusado" : "Em análise"}</St>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {real && <p className="op-small">As mesmas taxas aparecem em <Link to="/financeiro/taxas" className="op-strong">Financeiro, Taxas</Link>.</p>}
      </main>

      {data && <RaiseDialog open={asking} onOpenChange={setAsking} limits={data.limits} onSent={(r) => setRequests((l) => [r, ...(l ?? [])])} />}
    </CnRoot>
  );
}

function RaiseDialog({ open, onOpenChange, limits, onSent }: { open: boolean; onOpenChange: (o: boolean) => void; limits: LimitLine[]; onSent: (r: LimitRequest) => void }) {
  const [which, setWhich] = useState(limits[2]?.id ?? limits[0]!.id);
  const [raw, setRaw] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (open) { setRaw(""); setReason(""); setTouched(false); } }, [open]);
  const lim = limits.find((l) => l.id === which)!;
  const value = parseMoney(raw);
  const valueErr = value == null ? "Informe o novo valor." : value <= lim.limit ? `Precisa ser maior que o atual (${lim.unit === "count" ? fmtInt(lim.limit) : brl(lim.limit)}). Para diminuir, fale com a gerente.` : null;
  const reasonErr = reasonProblem(reason, 15);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" title="Pedir aumento de limite" description="Vira um chamado para a sua gerente, com o histórico da conta."
      onSubmit={(e) => {
        e.preventDefault(); setTouched(true);
        if (valueErr || reasonErr || value == null) return;
        onSent({ id: `lr_${Date.now()}`, limitId: lim.id, label: lim.label, from: lim.limit, to: value, reason: reason.trim(), status: "analise", at: new Date().toISOString() });
        onOpenChange(false);
        toast.success("Pedido enviado. A gerente responde em até 2 dias úteis.");
      }}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" variant="primary">Enviar pedido</Button></>}>
      <Field label="Qual limite">{(c) => <Select {...c} value={which} onValueChange={setWhich} options={limits.map((l) => ({ value: l.id, label: l.label, hint: l.unit === "count" ? fmtInt(l.limit) : brl(l.limit) }))} />}</Field>
      <Field label="Novo valor" error={touched ? valueErr : null} hint={`Hoje: ${lim.unit === "count" ? fmtInt(lim.limit) : brl(lim.limit)}`}>
        {(c) => <Input {...c} money={lim.unit !== "count"} prefix={lim.unit === "count" ? undefined : "R$"} inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}
      </Field>
      <Field label="Por que precisa" error={touched ? reasonErr : null} hint="Volume esperado, sazonalidade, novos sellers. Documentos de apoio podem ir depois, no chamado.">
        {(c) => <Textarea {...c} rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      <Notice tone="info" icon={<Moon />}>Limite noturno vale das 20h às 6h. Pedidos acima de R$ 10 milhões por dia podem pedir documentos.</Notice>
    </Dialog>
  );
}

