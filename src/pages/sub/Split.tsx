/**
 * Split (`/split`, docs/sub/especificacao.md §9): regras de divisão de cada cobrança entre subcontas e a conta
 * principal, simulador "para onde vai cada real" e histórico dos splits executados. Site real: `useSplit.ts`
 * (regras com revisões, executados paginados no servidor, tarifa real do Pix recebido); o banco divide quando o
 * Pix da cobrança é pago, com a mesma conta de `features/sub/ops/splitModel.ts` (testadas). Vitrine: exemplo.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Banknote, CircleCheck, Info, Landmark, Pause, Pencil, Play, Plus, Repeat, Split as SplitIcon, Trash2 } from "lucide-react";
import {
  Amount, Button, Card, CnRoot, DataTable, Dialog, Drawer, Field, Grid, Input, KvList, LineTabs, Note, PageHeader, Pagination, SearchInput, Select, Stat, StatusChip,
  TileIcon, formatBRL, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { FeePayer, SplitDestination, SplitExecution, SplitRule } from "@/features/sub/ops/opsTypes";
import { MAX_DESTINATIONS, PAYER_LABEL, checkRule, simulateSplit } from "@/features/sub/ops/splitModel";
import { fmtDateTime, fmtInt, fmtTimeSec, parseMoney, qty } from "@/features/sub/ops/opsFormat";
import { DrawerTitle, NotYetCard, SegBar } from "@/features/sub/opsv2/parts";
import { SUB_REAL, subErrorMessage } from "@/features/sub/data/subRpc";
import { saveSplitRule, setSplitRuleActive, useActiveSubcontasForSplit, useInvalidateSplit, useSplitExecutions, useSplitFee, useSplitRules } from "@/features/sub/data/useSplit";
import { ErrorState } from "@/components/kit";
import "./split.css";

/** Cores da maquete: seller laranja, coprodutor azul, sua conta clara, tarifa cinza; outros destinos depois. */
const C = { seller: "#FF7A1A", co: "#7AA7FF", principal: "#E9E9EC", fee: "#55555E", paused: ["#3A3A40", "#2A2A2F"] };
const EXTRA = ["#3DD68C", "#F2B544", "#B4B4BC", "#FF9A4D"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pctFmt = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const isPrincipal = (target: string, label: string) => target === "principal" || /conta principal/i.test(label);
/** Cor de cada destino, na ordem: dona da cobrança laranja, conta principal clara, os outros azul e depois a paleta. */
function colorsFor(list: Array<{ target: string; label: string; owner?: boolean }>, paused = false): string[] {
  let other = 0;
  return list.map((d, i) => {
    if (paused) return C.paused[i % 2]!;
    if (d.owner) return C.seller;
    if (isPrincipal(d.target, d.label)) return C.principal;
    const c = other === 0 ? C.co : EXTRA[(other - 1) % EXTRA.length]!;
    other += 1;
    return c;
  });
}
/** Nome curto do destino na legenda: "seller", "sua conta" ou o que está entre parênteses ("coprodutor"). */
const role = (d: SplitDestination) => (d.owner ? "seller" : isPrincipal(d.target, d.label) ? "sua conta" : (d.label.match(/\(([^)]+)\)/)?.[1] ?? d.label));
function legend(r: SplitRule): string[] {
  const fixed = r.destinations.some((d) => d.mode === "fixed");
  return r.destinations.map((d) => (d.mode === "fixed"
    ? `${brl(d.value)} fixos para ${role(d)}`
    : fixed && d.owner && d.value >= 100 ? `o resto para o ${role(d)}` : `${pctFmt(d.value)} ${role(d)}`));
}
/** Partes da barra de uma regra: valor fixo conta como 8% de uma cobrança típica. */
const ruleParts = (r: SplitRule) => {
  const fixed = r.destinations.filter((d) => d.mode === "fixed").length;
  return r.destinations.map((d) => (d.mode === "fixed" ? 8 : fixed && d.owner && d.value >= 100 ? 100 - 8 * fixed : d.value));
};

export default function Split() {
  const { data, loading } = useOpsShowcase();
  const { hidden } = usePrivacyMode();
  const [localRules, setRules] = useState<SplitRule[] | null>(null);
  useEffect(() => { if (data && !localRules) setRules(data.split.rules); }, [data, localRules]);
  const serverRules = useSplitRules();
  const rules = SUB_REAL ? serverRules.data ?? null : localRules;
  const [tab, setTab] = useState<"regras" | "executados">("regras");
  const [selected, setSelected] = useState<string>("sr_02");
  const [editing, setEditing] = useState<SplitRule | "new" | null>(null);
  const [exec, setExec] = useState<SplitExecution | null>(null);
  const [page, setPage] = useState(1);
  const [ruleFilter, setRuleFilter] = useState("todas");
  const [search, setSearch] = useState("");
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const serverExecs = useSplitExecutions({ rule: ruleFilter, q: search, page, pageSize: 12 });
  const serverFee = useSplitFee();
  const serverSubs = useActiveSubcontasForSplit();
  const invalidate = useInvalidateSplit();
  const fee = SUB_REAL ? serverFee.data ?? { pct: 0, fixed: 0 } : data?.split.fee ?? { pct: 0, fixed: 0 };
  const subOptions = SUB_REAL ? serverSubs.data ?? [] : (data?.subcontas ?? []).filter((x) => x.status === "ativa").slice(0, 60).map((x) => ({ id: x.id, name: x.name }));

  if (SUB_REAL && serverRules.isError && !serverRules.data) {
    return (
      <CnRoot area="seller">
        <Seo title="Split | CoinPag Sub" description="Divisão de valores entre subcontas." path="/split" noindex />
        <main className="cn-page sp2-page">
          <PageHeader title="Split" subtitle="Regras para dividir cada recebimento entre a conta principal e as subcontas." />
          <Card><ErrorState title="Não conseguimos carregar as regras" text={subErrorMessage(serverRules.error)} onRetry={() => void serverRules.refetch()} /></Card>
        </main>
      </CnRoot>
    );
  }

  if (!SUB_REAL && !data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Split | CoinPag Sub" description="Divisão de valores entre subcontas." path="/split" noindex />
        <main className="cn-page sp2-page">
          <PageHeader title="Split" subtitle="Regras para dividir cada recebimento entre a conta principal e as subcontas." />
          <NotYetCard icon={SplitIcon} lead="A divisão automática de cobranças ainda não existe no servidor. Hoje todo Pix recebido entra inteiro na conta."
            points={["Regras por percentual ou valor fixo, até 20 destinos", "Escolha de quem paga a tarifa", "Simulador: para onde vai cada real de uma cobrança", "Histórico de cada divisão executada"]}
            now={[{ label: "Ver cobranças Pix", to: "/pix/cobrancas" }]} />
        </main>
      </CnRoot>
    );
  }

  const list = rules ?? [];
  const rule = list.find((r) => r.id === selected) ?? list[0] ?? null;
  const execs = SUB_REAL ? serverExecs.data?.rows ?? [] : data?.split.executions ?? [];
  const active = list.filter((r) => r.status === "ativa");
  const uses = list.reduce((s, r) => s + r.uses, 0);
  const execVolume = SUB_REAL ? serverExecs.data?.summary.today ?? 0 : execs.reduce((s, e) => s + e.amount, 0);
  const execToday = SUB_REAL ? serverExecs.data?.summary.todayCount ?? 0 : execs.length;
  const kept = SUB_REAL ? serverExecs.data?.summary.kept ?? 0 : execs.reduce((s, e) => s + e.parts.filter((p) => isPrincipal("", p.label)).reduce((a, p) => a + p.amount, 0), 0);
  const term = search.trim().toLowerCase();
  const execShown = SUB_REAL ? execs : execs.filter((e) => (ruleFilter === "todas" || e.ruleId === ruleFilter) && (!term || e.chargeId.toLowerCase().includes(term) || e.id.toLowerCase().includes(term)));
  const execTotal = SUB_REAL ? serverExecs.data?.total ?? 0 : execShown.length;
  const execRows = SUB_REAL ? execShown : execShown.slice((page - 1) * 12, page * 12);

  const save = (r: SplitRule) => {
    sensitive.confirm(`${r.revision > 1 ? `Salvar a revisão ${r.revision} de` : "Criar"} "${r.name}". Cobranças já pagas seguem a revisão delas.`, async () => {
      if (SUB_REAL) {
        try {
          const saved = await saveSplitRule(r, r.revision === 1);
          await invalidate(); setSelected(saved.id); setEditing(null);
          toast.success(saved.revision > 1 ? `Revisão ${saved.revision} salva.` : "Regra criada.");
        } catch (e) { toast.error(subErrorMessage(e)); }
        return;
      }
      setRules((l) => { const x = l ?? []; return x.some((y) => y.id === r.id) ? x.map((y) => (y.id === r.id ? r : y)) : [r, ...x]; });
      setSelected(r.id); setEditing(null);
      toast.success(r.revision > 1 ? `Revisão ${r.revision} salva.` : "Regra criada.");
    });
  };
  const toggle = (r: SplitRule) => sensitive.confirm(`${r.status === "ativa" ? "Pausar" : "Reativar"} a regra "${r.name}".`, async () => {
    if (SUB_REAL) {
      try { await setSplitRuleActive(r.id, r.status !== "ativa"); await invalidate(); } catch (e) { toast.error(subErrorMessage(e)); return; }
    } else {
      setRules((l) => (l ?? []).map((y) => (y.id === r.id ? { ...y, status: y.status === "ativa" ? "pausada" : "ativa" } : y)));
    }
    toast.success(r.status === "ativa" ? "Regra pausada: novas cobranças não usam mais." : "Regra reativada.");
  });

  const execParts = (e: SplitExecution) => { const own = e.parts.findIndex((p) => !isPrincipal("", p.label)); const cs = colorsFor(e.parts.map((p, i) => ({ target: "", label: p.label, owner: i === own }))); return e.parts.map((p, i) => ({ value: p.amount, color: cs[i]! })); };
  const ownerOf = (e: SplitExecution) => e.parts.find((p) => !isPrincipal("", p.label))?.label ?? "Conta principal";
  const execColumns: Column<SplitExecution>[] = [
    { key: "charge", header: "Cobrança", primary: true, cell: (e) => (
      <div className="cn-who"><TileIcon icon={SplitIcon} tone="run" /><div className="cn-who-text"><div className="cn-who-t">{ownerOf(e)}</div><div className="cn-who-s">cobrança {e.chargeId}</div></div></div>
    ) },
    { key: "rule", header: "Regra aplicada", cell: (e) => <span className="sp2-rule-c">{e.ruleName}<small>revisão {e.revision}{e.status === "run" ? ", processando" : ""}</small></span> },
    { key: "parts", header: "Divisão", cell: (e) => <span className="sp2-div"><SegBar size="mini" parts={execParts(e)} /><span>{qty(e.parts.length, "destino", "destinos")}</span></span> },
    { key: "at", header: "Quando", cell: (e) => <span className="ox-mut2 ox-num">{fmtTimeSec(e.at)}</span> },
    { key: "amount", header: "Valor (R$)", align: "end", cell: (e) => <span className="cn-v">{formatBRL(e.amount).replace("R$ ", "")}</span> },
  ];

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="Split | CoinPag Sub" description="Divisão de valores entre subcontas." path="/split" noindex />
      <main className="cn-page sp2-page">
        <PageHeader stack title="Split" subtitle="Divida cada cobrança entre o seller, coprodutores e a sua conta, na confirmação do pagamento."
          actions={<Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setEditing("new")} disabled={!rules}>Nova regra</Button>} />

        <LineTabs label="Partes do split" value={tab} onChange={(v) => { setTab(v); setPage(1); }} items={[
          { value: "regras", label: "Regras", count: rules ? list.length : undefined },
          { value: "executados", label: "Splits executados", count: SUB_REAL ? serverExecs.data?.summary.total : execs.length },
        ]} />

        {tab === "regras" ? (
          <div className="sp2-grid">
            <Card aria-label="Regras de split">
              <div className="ox-head sp2-rules-h"><div><h2>Regras</h2><p>Escolha a regra ao criar a cobrança ou mande os destinos pela API.</p></div></div>
              {!rules ? <p className="sp2-small sp2-pad">Carregando…</p> : list.length === 0 ? (
                <p className="sp2-small sp2-pad">Nenhuma regra ainda. Crie a primeira em "Nova regra": cobranças sem regra entram inteiras na subconta dona.</p>
              ) : (
                <div role="list">
                  {list.map((r) => {
                    const paused = r.status !== "ativa";
                    const cs = colorsFor(r.destinations, paused);
                    const lg = legend(r);
                    return (
                      <button key={r.id} type="button" role="listitem" className="sp2-rule" aria-pressed={r.id === rule?.id} data-on={r.id === rule?.id || undefined} onClick={() => setSelected(r.id)}>
                        <div className="sp2-rule-top">
                          <span className="sp2-rule-t"><span className="truncate">{r.name}</span><span className="cn-label-tag">rev. {r.revision}</span></span>
                          <StatusChip tone={paused ? "neutral" : "ok"}>{paused ? "Pausada" : "Ativa"}</StatusChip>
                        </div>
                        <div className="sp2-rule-s">{paused ? "Nenhuma cobrança nova usa esta regra" : `${qty(r.uses, "cobrança", "cobranças")}, tarifa ${PAYER_LABEL[r.payer].toLowerCase()}`}</div>
                        <SegBar className="sp2-rule-bar" parts={ruleParts(r).map((v, i) => ({ value: v, color: cs[i]! }))} />
                        <div className="sp2-lg">{lg.map((t, i) => <span key={i}><i style={{ background: cs[i] }} />{t}</span>)}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
            {rule && (data || SUB_REAL) && <Simulator key={rule.id + rule.revision} rule={rule} fee={fee} onEdit={() => setEditing(rule)} onToggle={() => toggle(rule)} />}
          </div>
        ) : (
          <>
            <Grid cols="4" m2>
              <Stat icon={SplitIcon} tone="or" label="Regras ativas" value={fmtInt(active.length)} desc={list.length - active.length === 0 ? "Nenhuma pausada" : `${list.length - active.length} ${list.length - active.length === 1 ? "pausada" : "pausadas"}`} />
              <Stat icon={Repeat} label="Cobranças divididas" value={fmtInt(uses)} desc="Desde a primeira regra" />
              <Stat icon={Banknote} tone="ok" label="Dividido hoje" value={<Amount value={execVolume} />} desc={SUB_REAL ? `${qty(execToday, "split", "splits")} hoje` : `${qty(execs.length, "split", "splits")} nas últimas horas`} />
              <Stat icon={Landmark} label="Ficou na sua conta" value={<Amount value={kept} />} desc="Sua taxa nos splits de hoje" />
            </Grid>
            <Card aria-label="Splits executados">
              <div className="cn-fbar">
                <div className="sp2-sel"><Select value={ruleFilter} onValueChange={(v) => { setRuleFilter(v); setPage(1); }} aria-label="Regra" options={[{ value: "todas", label: "Todas as regras" }, ...list.map((r) => ({ value: r.id, label: r.name }))]} /></div>
                <div className="cn-fbar-search"><SearchInput label="Buscar split" size="sm" placeholder="ID da cobrança" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
              </div>
              <DataTable caption="Splits executados" columns={execColumns} rows={execRows} loading={SUB_REAL && serverExecs.isLoading} rowKey={(e) => e.id} onRowClick={(e) => setExec(e)} selectedKey={exec?.id}
                mobileRow={(e) => ({ lead: <TileIcon icon={SplitIcon} tone="run" />, title: ownerOf(e), sub: `${e.ruleName}, ${fmtTimeSec(e.at)}`, value: <span className="cn-v">{formatBRL(e.amount).replace("R$ ", "")}</span>, valueSub: qty(e.parts.length, "destino", "destinos") })}
                empty={(SUB_REAL ? (serverExecs.data?.summary.total ?? 0) === 0 : execs.length === 0) ? { icon: SplitIcon, title: "Nenhum split executado", text: "Quando uma cobrança com regra for paga, a divisão aparece aqui." } : { title: "Nada com esse filtro", text: "Troque a regra ou apague a busca." }} />
              {execTotal > 0 && <Pagination page={page} pageSize={12} total={execTotal} onPageChange={setPage} noun={execTotal === 1 ? "split" : "splits"} />}
            </Card>
          </>
        )}
      </main>

      <Drawer open={!!exec} onOpenChange={(o) => { if (!o) setExec(null); }} className={hidden ? "ox-pop cn-hide-values" : "ox-pop"}
        title={exec ? <DrawerTitle lead={<TileIcon icon={SplitIcon} tone="run" />} chip={<StatusChip tone={exec.status === "run" ? "run" : "ok"}>{exec.status === "run" ? "Processando" : exec.status === "bad" ? "Não dividido" : "Dividido"}</StatusChip>}><span className="cn-v">{brl(exec.amount)}</span></DrawerTitle> : ""}
        description={exec ? `${exec.ruleName}, revisão ${exec.revision}` : undefined}>
        {exec && (
          <>
            {exec.status === "bad" && <Note tone="bad" icon={Info}><b>A divisão não foi feita</b> e o valor ficou inteiro na subconta dona da cobrança. {(exec as SplitExecution & { error?: string | null }).error ?? ""}</Note>}
            <SegBar size="big" parts={[...execParts(exec), { value: exec.fee, color: C.fee }]} label="Divisão da cobrança" />
            <h5>Para onde foi cada real</h5>
            <div>
              {exec.parts.map((p, i) => (
                <div key={i} className="sp2-dest"><span className="sp2-dest-bar" style={{ background: execParts(exec)[i]!.color }} />
                  <div className="min-w-0 flex-1"><div className="sp2-dest-t">{p.label}</div><div className="sp2-dest-s">{pctFmt(Math.round((p.amount / exec.amount) * 1000) / 10)} da cobrança</div></div>
                  <div className="sp2-dest-v cn-v"><Amount value={p.amount} /></div></div>
              ))}
              <div className="sp2-dest"><span className="sp2-dest-bar" style={{ background: C.fee }} />
                <div className="min-w-0 flex-1"><div className="sp2-dest-t">Tarifa CoinPag Sub</div><div className="sp2-dest-s">Pix recebido</div></div>
                <div className="sp2-dest-v ox-mut2 cn-v"><Amount value={exec.fee} /></div></div>
            </div>
            <h5>Dados</h5>
            <KvList box items={[
              { label: "Regra", value: `${exec.ruleName}, revisão ${exec.revision}` },
              { label: "Cobrança", value: exec.chargeId },
              { label: "Split", value: exec.id },
              { label: "Quando", value: fmtDateTime(exec.at) },
            ]} />
          </>
        )}
      </Drawer>

      {(data || SUB_REAL) && <RuleDialog value={editing} fee={fee} subcontas={subOptions}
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
  const cs = colorsFor(r.lines.map((l) => ({ target: l.target, label: l.label, owner: l.owner })), rule.status !== "ativa");
  return (
    <Card pad className="sp2-sim" aria-label="Simulador">
      <div className="sp2-sim-h">
        <div className="min-w-0"><div className="sp2-small">{rule.name}, revisão {rule.revision}</div><h2 className="sp2-sim-t">Para onde vai cada real</h2></div>
        <div className="sp2-sim-a">
          <Button size="sm" variant="ghost" icon={rule.status === "ativa" ? <Pause aria-hidden /> : <Play aria-hidden />} onClick={onToggle}>{rule.status === "ativa" ? "Pausar" : "Reativar"}</Button>
          <Button size="sm" icon={<Pencil aria-hidden />} onClick={onEdit}>Editar</Button>
        </div>
      </div>
      <div className="sp2-f2">
        <Field label="Valor da cobrança">{(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}</Field>
        <Field label="Quem paga a tarifa">{(c) => <Select {...c} value={payer} onValueChange={(v) => setPayer(v as FeePayer)} options={(Object.keys(PAYER_LABEL) as FeePayer[]).map((p) => ({ value: p, label: PAYER_LABEL[p] }))} />}</Field>
      </div>
      {!r.ok ? <Note tone="warn" icon={Info}>{r.errors[0]}</Note> : (
        <>
          <div>
            <SegBar size="big" parts={[...r.lines.map((l, i) => ({ value: l.net, color: cs[i]! })), { value: r.fee, color: C.fee }]} label="Divisão da cobrança simulada" />
            <div className="sp2-scale cn-v"><span>R$ 0</span><span>{brl(amount / 2).replace(",00", "")}</span><span>{brl(amount).replace(",00", "")}</span></div>
          </div>
          <div>
            {r.lines.map((l, i) => (
              <div key={l.key} className="sp2-dest">
                <span className="sp2-dest-bar" style={{ background: cs[i] }} />
                <div className="min-w-0 flex-1">
                  <div className="sp2-dest-t">{l.label.replace(" (sua taxa)", "")}</div>
                  <div className="sp2-dest-s">{l.owner ? "Dona da cobrança. " : isPrincipal(l.target, l.label) ? "A taxa da gateway. " : ""}Parte de <span className="cn-v">{brl(l.gross)}</span>{l.fee > 0 ? <>, tarifa de <span className="cn-v">{brl(l.fee)}</span></> : ""}</div>
                </div>
                <div className="sp2-dest-pc">{amount > 0 ? pctFmt(Math.round((l.gross / amount) * 1000) / 10) : "—"}</div>
                <div className="sp2-dest-v cn-v"><Amount value={l.net} /></div>
              </div>
            ))}
            <div className="sp2-dest">
              <span className="sp2-dest-bar" style={{ background: C.fee }} />
              <div className="min-w-0 flex-1"><div className="sp2-dest-t">Tarifa CoinPag Sub</div><div className="sp2-dest-s">{fee.pct.toLocaleString("pt-BR")}% mais {brl(fee.fixed)} por Pix recebido{r.feeOutside ? ", sai do saldo da conta principal" : ""}</div></div>
              <div className="sp2-dest-pc" />
              <div className="sp2-dest-v ox-mut2 cn-v"><Amount value={r.fee} /></div>
            </div>
          </div>
          <div className="sp2-tot"><span><CircleCheck aria-hidden />A divisão fecha no valor da cobrança</span><b className="cn-v">{brl(amount)}</b></div>
        </>
      )}
      <Note icon={Info}>O split acontece na confirmação do pagamento. <b>Editar cria a revisão {rule.revision + 1}</b>; cobranças já pagas continuam na revisão {rule.revision}.</Note>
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
    <Dialog className="ox-pop" open={!!value} onOpenChange={(o) => { if (!o) onClose(); }} size="lg"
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
      <div className="sp2-f2">
        <Field label="Nome da regra">{(c) => <Input {...c} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Seller + coprodutor" />}</Field>
        <Field label="Quem paga a tarifa">{(c) => <Select {...c} value={payer} onValueChange={(v) => setPayer(v as FeePayer)} options={(Object.keys(PAYER_LABEL) as FeePayer[]).map((p) => ({ value: p, label: PAYER_LABEL[p] }))} />}</Field>
      </div>
      <div className="ox-form">
        {dests.map((d, i) => (
          <div key={i} className="sp2-rd">
            <p className="sp2-rd-n"><span>Destino {i + 1}{d.owner ? ", dona da cobrança" : ""}</span>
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
        <div className="sp2-rsum">
          <Button size="sm" variant="soft" icon={<Plus />} disabled={dests.length >= MAX_DESTINATIONS}
            onClick={() => { const t = targets.find((x) => !dests.some((d) => d.target === x.id)); if (t) setDests((l) => [...l, { target: t.id, label: t.name, mode: "pct", value: 0, raw: "" }]); }}>Adicionar destino</Button>
          <span>Percentuais: <b data-ok={Math.abs(pctSum - 100) < 0.001 || undefined} data-bad={pctSum > 100 || undefined}>{pctSum.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</b></span>
        </div>
        {preview.ok && (
          <p className="sp2-small">Numa cobrança de R$ 100,00: {preview.lines.map((l) => `${l.label.replace(/ \(.+\)$/, "")} ${l.net.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`).join(", ")}; tarifa {preview.fee.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.</p>
        )}
      </div>
    </Dialog>
  );
}

