/**
 * Split (`/split`, docs/sub/especificacao.md §9): regras de divisão de cada cobrança entre subcontas e a conta
 * principal, simulador "para onde vai cada real" e histórico dos splits executados. Ainda não existe no servidor:
 * o site real mostra "Em implantação"; o vitrine mostra a tela inteira. As contas do simulador ficam em
 * `features/sub/ops/splitModel.ts` (testadas).
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Pause, Play, Plus, Split as SplitIcon, Trash2 } from "lucide-react";
import {
  Button, Card, CnRoot, DataTable, Dialog, Field, Icon, Input, MetricStrip, Money, Notice, PageHeader, Pagination, Select, Tabs, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { FeePayer, SplitDestination, SplitExecution, SplitRule } from "@/features/sub/ops/opsTypes";
import { MAX_DESTINATIONS, PAYER_LABEL, checkRule, simulateSplit } from "@/features/sub/ops/splitModel";
import { fmtAgo, fmtDate, fmtDateTime, fmtInt, parseMoney, qty } from "@/features/sub/ops/opsFormat";
import { KeyRows, PanelBlock, SidePanel } from "@/features/sub/ops/SidePanel";
import { NotYet, St, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

/** Cores das partes (laranja da marca primeiro, depois tons neutros e de estado). */
const PART_COLORS = ["#FF7A1A", "#7AA7FF", "#3DD68C", "#F2B544", "#B4B4BC", "#FF9A4D", "#FF6166"];
const color = (i: number) => PART_COLORS[i % PART_COLORS.length]!;
const fmtV = (d: SplitDestination) => (d.mode === "pct" ? `${d.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : d.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export default function Split() {
  const { data, loading } = useOpsShowcase();
  const { hidden } = usePrivacyMode();
  const [rules, setRules] = useState<SplitRule[] | null>(null);
  useEffect(() => { if (data && !rules) setRules(data.split.rules); }, [data, rules]);
  const [tab, setTab] = useState<"regras" | "executados">("regras");
  const [selected, setSelected] = useState<string>("sr_01");
  const [editing, setEditing] = useState<SplitRule | "new" | null>(null);
  const [exec, setExec] = useState<SplitExecution | null>(null);
  const [page, setPage] = useState(1);
  const sensitive = useSensitiveConfirm("Confirme sua senha");

  if (!data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Split | CoinPag Sub" description="Divisão de valores entre subcontas." path="/split" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Split" subtitle="Regras para dividir cada recebimento entre a conta principal e as subcontas." />
          <NotYet icon={<SplitIcon />} lead="A divisão automática de cobranças ainda não existe no servidor. Hoje todo Pix recebido entra inteiro na conta."
            points={["Regras por percentual ou valor fixo, até 20 destinos", "Escolha de quem paga a tarifa", "Simulador: para onde vai cada real de uma cobrança", "Histórico de cada divisão executada"]}
            now={[{ label: "Ver cobranças Pix", to: "/pix/cobrancas" }]} />
        </main>
      </CnRoot>
    );
  }

  const list = rules ?? [];
  const rule = list.find((r) => r.id === selected) ?? list[0] ?? null;
  const execs = data?.split.executions ?? [];
  const active = list.filter((r) => r.status === "ativa");
  const uses30 = list.reduce((s, r) => s + r.uses, 0);
  const execVolume = execs.reduce((s, e) => s + e.amount, 0);

  const save = (r: SplitRule) => {
    sensitive.confirm(`${r.revision > 1 ? `Salvar a revisão ${r.revision} de` : "Criar"} "${r.name}". Cobranças já pagas seguem a revisão delas.`, async () => {
      setRules((l) => { const x = l ?? []; return x.some((y) => y.id === r.id) ? x.map((y) => (y.id === r.id ? r : y)) : [r, ...x]; });
      setSelected(r.id); setEditing(null);
      toast.success(r.revision > 1 ? `Revisão ${r.revision} salva.` : "Regra criada.");
    });
  };
  const toggle = (r: SplitRule) => sensitive.confirm(`${r.status === "ativa" ? "Pausar" : "Reativar"} a regra "${r.name}".`, async () => {
    setRules((l) => (l ?? []).map((y) => (y.id === r.id ? { ...y, status: y.status === "ativa" ? "pausada" : "ativa" } : y)));
    toast.success(r.status === "ativa" ? "Regra pausada: novas cobranças não usam mais." : "Regra reativada.");
  });

  const execColumns: Column<SplitExecution>[] = [
    { key: "charge", header: "Cobrança", primary: true, cell: (e) => <span className="op-cell-lead"><span><b className="op-id" style={{ color: "rgb(var(--cn-ink))" }}>{e.chargeId}</b><small>{e.ruleName}, rev. {e.revision}</small></span></span> },
    { key: "status", header: "Situação", mobileEnd: true, cell: (e) => <St tone={e.status}>{e.status === "run" ? "Processando" : "Dividido"}</St> },
    { key: "parts", header: "Divisão", hideOnMobile: true, cell: (e) => <span className="op-muted">{e.parts.map((p) => p.label).join(", ")}</span> },
    { key: "amount", header: "Valor", align: "end", cell: (e) => <Money value={e.amount} /> },
    { key: "at", header: "Quando", align: "end", hideOnMobile: true, cell: (e) => <span className="op-muted">{fmtAgo(e.at)}</span> },
  ];

  return (
    <CnRoot area="seller">
      <Seo title="Split | CoinPag Sub" description="Divisão de valores entre subcontas." path="/split" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" stack title="Split" subtitle="Divida cada cobrança entre o seller, coprodutores e a sua conta principal, na confirmação do pagamento."
          actions={<Button variant="primary" icon={<Plus />} onClick={() => setEditing("new")} disabled={!rules}>Nova regra</Button>} />

        <MetricStrip className="cn-rise" label="Resumo do split" columns={4} items={[
          { label: "Regras ativas", icon: <SplitIcon />, tone: "blue", loading: !rules, value: fmtInt(active.length), foot: `${fmtInt(list.length - active.length)} pausada${list.length - active.length === 1 ? "" : "s"}` },
          { label: "Cobranças divididas", icon: <ArrowRightLeft />, tone: "sky", loading: !rules, value: fmtInt(uses30), foot: "desde a criação das regras" },
          { label: "Volume dividido hoje", icon: <Icon name="chart" />, tone: "teal", loading: !rules, value: <Money size="lg" value={execVolume} />, foot: `${qty(execs.length, "split", "splits")} nas últimas horas` },
          { label: "Destinos por regra", icon: <Icon name="box" />, tone: "amber", loading: !rules, value: <>até 20</>, foot: "mesmo teto do split Pix da instituição" },
        ]} />

        <Tabs label="Seções do split" value={tab} onChange={(v) => { setTab(v); setPage(1); }} items={[
          { value: "regras", label: "Regras", count: rules ? list.length : undefined },
          { value: "executados", label: "Splits executados", count: execs.length || undefined },
        ]} className="cn-rise" />

        {tab === "regras" ? (
          <div className="op-grid op-grid--2r">
            <Card className="cn-rise" style={rise(3)} aria-label="Regras de split">
              <div className="op-card-h"><div><h2>Regras</h2><p>Escolha a regra ao criar a cobrança ou mande os destinos direto na API.</p></div></div>
              {!rules ? <div className="op-card-b op-small">Carregando…</div> : (
                <ul className="opsp-rules">
                  {list.map((r) => (
                    <li key={r.id} className="opsp-rule" data-active={r.id === rule?.id || undefined} tabIndex={0} role="button" aria-pressed={r.id === rule?.id}
                      onClick={() => setSelected(r.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(r.id); } }}>
                      <div>
                        <h3>{r.name}<span className="op-tag">rev. {r.revision}</span></h3>
                        <p>{qty(r.uses, "cobrança", "cobranças")}, tarifa: {PAYER_LABEL[r.payer].toLowerCase()}</p>
                      </div>
                      <St tone={r.status === "ativa" ? "ok" : "neutral"}>{r.status === "ativa" ? "Ativa" : "Pausada"}</St>
                      <div className="opsp-mix" aria-hidden>{r.destinations.map((d, i) => <i key={i} style={{ flex: d.mode === "pct" ? d.value : 4, background: color(i) }} />)}</div>
                      <div className="opsp-legend">{r.destinations.map((d, i) => <span key={i}><i style={{ background: color(i) }} />{fmtV(d)} {d.label}</span>)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {rule && data && (
              <Simulator key={rule.id + rule.revision} rule={rule} fee={data.split.fee} onEdit={() => setEditing(rule)} onToggle={() => toggle(rule)} />
            )}
          </div>
        ) : (
          <Card className="cn-rise" style={rise(3)} aria-label="Splits executados">
            <div className="op-card-h"><div><h2>Splits executados</h2><p>Cada cobrança paga com regra de split, com a divisão aplicada.</p></div></div>
            <DataTable caption="Splits executados" columns={execColumns} rows={execs.slice((page - 1) * 12, page * 12)} rowKey={(e) => e.id} onRowClick={(e) => setExec(e)} selectedKey={exec?.id}
              empty={{ title: "Nenhum split executado", text: "Quando uma cobrança com regra for paga, a divisão aparece aqui." }} />
            {execs.length > 12 && <Pagination page={page} pageSize={12} total={execs.length} onPageChange={setPage} noun="splits" />}
          </Card>
        )}
      </main>

      <SidePanel open={!!exec} onOpenChange={(o) => { if (!o) setExec(null); }} hideValues={hidden}
        lead={<span className="cn-chipic"><SplitIcon aria-hidden /></span>} title={exec ? <Money value={exec.amount} /> : ""} subtitle={exec ? <span className="op-id">{exec.chargeId}</span> : undefined}
        status={exec ? <St tone={exec.status}>{exec.status === "run" ? "Processando" : "Dividido"}</St> : undefined}>
        {exec && (
          <>
            <PanelBlock title="Para onde foi cada real">
              <ul className="opsp-flow">
                {exec.parts.map((p, i) => (
                  <li key={i}><i style={{ background: color(i) }} /><span><b>{p.label}</b><small>{Math.round((p.amount / exec.amount) * 1000) / 10}% da cobrança</small></span><Money value={p.amount} /></li>
                ))}
                <li data-fee><i style={{ background: "rgb(var(--cn-surface-3))" }} /><span><b>Tarifa CoinPag Sub</b><small>Pix recebido</small></span><Money value={exec.fee} tone="muted" /></li>
              </ul>
            </PanelBlock>
            <PanelBlock title="Dados">
              <KeyRows rows={[
                { k: "Regra", v: `${exec.ruleName}, revisão ${exec.revision}` },
                { k: "Cobrança", v: exec.chargeId, mono: true },
                { k: "Split", v: exec.id, mono: true },
                { k: "Quando", v: fmtDateTime(exec.at) },
              ]} />
            </PanelBlock>
          </>
        )}
      </SidePanel>

      {data && <RuleDialog value={editing} fee={data.split.fee} subcontas={data.subcontas.filter((s) => s.status === "ativa").slice(0, 60).map((s) => ({ id: s.id, name: s.name }))}
        onClose={() => setEditing(null)} onSave={save} />}
      {sensitive.dialog}
    </CnRoot>
  );
}

function Simulator({ rule, fee, onEdit, onToggle }: { rule: SplitRule; fee: { pct: number; fixed: number }; onEdit: () => void; onToggle: () => void }) {
  const [raw, setRaw] = useState("100,00");
  const [payer, setPayer] = useState<FeePayer>(rule.payer);
  const amount = parseMoney(raw) ?? 0;
  const r = useMemo(() => simulateSplit({ amount, destinations: rule.destinations, payer, fee }), [amount, rule.destinations, payer, fee]);
  return (
    <Card className="cn-rise" style={rise(4)} aria-label="Simulador">
      <div className="op-card-h">
        <div><h2>Para onde vai cada real</h2><p>{rule.name}, revisão {rule.revision}. Criada em {fmtDate(rule.createdAt)}.</p></div>
        <div className="op-headrow">
          <Button size="sm" variant="ghost" icon={rule.status === "ativa" ? <Pause /> : <Play />} onClick={onToggle}>{rule.status === "ativa" ? "Pausar" : "Reativar"}</Button>
          <Button size="sm" onClick={onEdit}>Editar</Button>
        </div>
      </div>
      <div className="op-card-b">
        <div className="opsp-sim-in">
          <Field label="Valor da cobrança">{(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}</Field>
          <Field label="Quem paga a tarifa">{(c) => <Select {...c} value={payer} onValueChange={(v) => setPayer(v as FeePayer)} options={(Object.keys(PAYER_LABEL) as FeePayer[]).map((p) => ({ value: p, label: PAYER_LABEL[p] }))} />}</Field>
        </div>
        {!r.ok ? <Notice tone="warn" className="mt-4">{r.errors[0]}</Notice> : (
          <>
            <ul className="opsp-flow">
              {r.lines.map((l, i) => (
                <li key={l.key}>
                  <i style={{ background: color(i) }} />
                  <span><b>{l.label}</b><small>{l.owner ? "Dona da cobrança. " : ""}Parte <span className="cn-v">{l.gross.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>{l.fee > 0 ? <>, tarifa <span className="cn-v">−{l.fee.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span></> : ""}</small></span>
                  <Money size="md" value={l.net} />
                </li>
              ))}
              <li data-fee>
                <i style={{ background: "rgb(var(--cn-surface-3))" }} />
                <span><b>Tarifa CoinPag Sub</b><small>{fee.pct.toLocaleString("pt-BR")}% + {fee.fixed.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} por Pix recebido{r.feeOutside ? ", sai do saldo da conta principal" : ""}</small></span>
                <Money size="md" value={r.fee} tone="muted" />
              </li>
            </ul>
            <p className="opsp-total"><span>Total</span><Money value={amount} /></p>
          </>
        )}
      </div>
    </Card>
  );
}

const PRINCIPAL = { id: "principal", name: "Conta principal (sua taxa)" };
const OWNER = { id: "seller", name: "Seller da cobrança" };

function RuleDialog({ value, fee, subcontas, onClose, onSave }: {
  value: SplitRule | "new" | null; fee: { pct: number; fixed: number }; subcontas: Array<{ id: string; name: string }>; onClose: () => void; onSave: (r: SplitRule) => void;
}) {
  const [name, setName] = useState("");
  const [payer, setPayer] = useState<FeePayer>("dono");
  const [dests, setDests] = useState<Array<SplitDestination & { raw: string }>>([]);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!value) return;
    setTouched(false);
    if (value === "new") {
      setName(""); setPayer("dono");
      setDests([{ target: "seller", label: OWNER.name, mode: "pct", value: 95, owner: true, raw: "95" }, { target: "principal", label: PRINCIPAL.name, mode: "pct", value: 5, raw: "5" }]);
    } else {
      setName(value.name); setPayer(value.payer);
      setDests(value.destinations.map((d) => ({ ...d, raw: d.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) })));
    }
  }, [value]);
  const targets = [OWNER, PRINCIPAL, ...subcontas];
  const errors = [...(name.trim().length < 3 ? ["Dê um nome à regra (3 caracteres ou mais)."] : []), ...checkRule(dests)];
  const pctSum = dests.filter((d) => d.mode === "pct").reduce((s, d) => s + d.value, 0);
  const preview = simulateSplit({ amount: 100, destinations: dests, payer, fee });
  const setDest = (i: number, patch: Partial<SplitDestination & { raw: string }>) => setDests((l) => l.map((d, k) => (k === i ? { ...d, ...patch } : d)));

  return (
    <Dialog open={!!value} onOpenChange={(o) => { if (!o) onClose(); }} size="lg"
      title={value === "new" ? "Nova regra de split" : `Editar "${value?.name ?? ""}"`}
      description={value && value !== "new" ? `Salvar cria a revisão ${value.revision + 1}. Cobranças já pagas seguem a revisão ${value.revision}.` : "Percentuais fecham em 100%. Valores fixos saem primeiro e o resto vai para a dona da cobrança."}
      onSubmit={(e) => {
        e.preventDefault(); setTouched(true);
        if (errors.length || !value) return;
        const now = new Date().toISOString();
        const clean = dests.map(({ raw: _raw, ...d }) => d);
        onSave(value === "new"
          ? { id: `sr_${Date.now().toString(36)}`, name: name.trim(), revision: 1, status: "ativa", payer, destinations: clean, uses: 0, createdAt: now, updatedAt: now }
          : { ...value, name: name.trim(), payer, destinations: clean, revision: value.revision + 1, updatedAt: now });
      }}
      error={touched && errors.length ? errors[0] : null}
      footerLead="Pede a sua senha."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary">{value === "new" ? "Criar regra" : "Salvar revisão"}</Button></>}>
      <div className="op-form-2">
        <Field label="Nome da regra">{(c) => <Input {...c} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Seller + coprodutor" />}</Field>
        <Field label="Quem paga a tarifa">{(c) => <Select {...c} value={payer} onValueChange={(v) => setPayer(v as FeePayer)} options={(Object.keys(PAYER_LABEL) as FeePayer[]).map((p) => ({ value: p, label: PAYER_LABEL[p] }))} />}</Field>
      </div>
      <div className="op-form">
        {dests.map((d, i) => (
          <div key={i} className="opsp-dest">
            <p className="opsp-dest-n"><span>Destino {i + 1}{d.owner ? ", dona da cobrança" : ""}</span>
              {dests.length > 1 && <button type="button" className="cn-btn cn-btn--ghost cn-btn--sm" onClick={() => setDests((l) => l.filter((_, k) => k !== i))} aria-label={`Tirar o destino ${i + 1}`}><Trash2 aria-hidden /></button>}
            </p>
            <Field label="Para">{(c) => <Select {...c} value={d.target} onValueChange={(v) => setDest(i, { target: v, label: targets.find((t) => t.id === v)?.name ?? v, owner: v === "seller" })} options={targets.map((t) => ({ value: t.id, label: t.name }))} />}</Field>
            <Field label="Tipo">{(c) => <Select {...c} value={d.mode} onValueChange={(v) => setDest(i, { mode: v as "pct" | "fixed" })} options={[{ value: "pct", label: "Percentual" }, { value: "fixed", label: "Valor fixo" }]} />}</Field>
            <Field label={d.mode === "pct" ? "Percentual" : "Valor"}>
              {(c) => <Input {...c} inputMode="decimal" prefix={d.mode === "fixed" ? "R$" : undefined} suffix={d.mode === "pct" ? "%" : undefined} value={d.raw}
                onChange={(e) => { const raw = e.target.value.replace(/[^\d.,]/g, ""); setDest(i, { raw, value: parseMoney(raw) ?? 0 }); }} />}
            </Field>
          </div>
        ))}
        <div className="opsp-sum">
          <Button size="sm" variant="soft" icon={<Plus />} disabled={dests.length >= MAX_DESTINATIONS}
            onClick={() => { const t = targets.find((x) => !dests.some((d) => d.target === x.id)); if (t) setDests((l) => [...l, { target: t.id, label: t.name, mode: "pct", value: 0, raw: "" }]); }}>Adicionar destino</Button>
          <span>Percentuais: <b data-ok={Math.abs(pctSum - 100) < 0.001 || undefined} data-bad={pctSum > 100 || undefined}>{pctSum.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</b></span>
        </div>
        {preview.ok && (
          <p className="op-small">Numa cobrança de R$ 100,00: {preview.lines.map((l) => `${l.label.replace(/ \(.+\)$/, "")} ${l.net.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`).join(", ")}; tarifa {preview.fee.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.</p>
        )}
      </div>
    </Dialog>
  );
}

