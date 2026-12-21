/**
 * Subcontas (`/subcontas`, docs/sub/especificacao.md §8): um seller da gateway = uma subconta, com saldo,
 * limites e bloqueio próprios. Ainda não existe tabela no servidor: o site real mostra "Em implantação" e o
 * modo vitrine (VITE_MOCK=1) mostra a tela inteira com dados de exemplo (`src/dev/mock/subShowcase2.ts`).
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Ban, LifeBuoy, LockOpen, Plus, ShieldCheck, Users } from "lucide-react";
import {
  Avatar, Button, Card, CnRoot, DataTable, Dialog, Field, FilterChips, Icon, MetricStrip, Money, Notice, PageHeader, Pagination, SearchInput,
  Segmented, Textarea, Toolbar, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { Subconta, SubcontaLimits } from "@/features/sub/ops/opsTypes";
import { KYC_LABEL, SUB_STATUS, filterSubcontas, reasonProblem, summarizeSubcontas, type SubFilter } from "@/features/sub/ops/subcontaModel";
import { fmtAgo, fmtDate, fmtDateTime, fmtInt, qty } from "@/features/sub/ops/opsFormat";
import { KeyRows, PanelBlock, SidePanel } from "@/features/sub/ops/SidePanel";
import { NotYet, St, rise } from "@/features/sub/ops/OpsParts";
import { CreateSubcontaDialog } from "@/features/sub/ops/CreateSubcontaDialog";
import "@/features/sub/ops/ops.css";

const PAGE = 20;

export default function Subcontas() {
  const { data, loading } = useOpsShowcase();
  const { hidden } = usePrivacyMode();
  const [list, setList] = useState<Subconta[] | null>(null);
  useEffect(() => { if (data && !list) setList(data.subcontas); }, [data, list]);

  const [status, setStatus] = useState<SubFilter>("todas");
  const [kyc, setKyc] = useState<"pendente"[]>([]);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const all = list ?? [];
  const sum = useMemo(() => summarizeSubcontas(all), [all]);
  const shown = useMemo(() => filterSubcontas(all, { status, q, kyc: kyc.length ? "pendente" : "todos" }), [all, status, q, kyc]);
  const rows = shown.slice((page - 1) * PAGE, page * PAGE);
  const open = all.find((s) => s.id === openId) ?? null;
  useEffect(() => { setPage(1); }, [status, q, kyc]);

  const update = (id: string, patch: Partial<Subconta>) => setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));

  if (!data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Subcontas | CoinPag Sub" description="Um seller da sua gateway, uma subconta." path="/subcontas" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Subcontas" subtitle="Cada seller da sua gateway vira uma subconta, com saldo, limites e bloqueio próprios." />
          <NotYet icon={<Users />} lead="O cadastro de subcontas ainda não existe no servidor. Quando entrar no ar, cada seller da sua gateway terá saldo, extrato, limites e bloqueio próprios, criados pelo painel ou pela API."
            points={["Lista com saldo, volume de 30 dias e situação de cada seller", "Cadastro em passos com KYC simplificado", "Bloqueio e desbloqueio com motivo e senha", "Limites por subconta dentro dos limites da empresa"]}
            now={[{ label: "Ver cobranças Pix", to: "/pix/cobrancas" }]} />
        </main>
      </CnRoot>
    );
  }

  const columns: Column<Subconta>[] = [
    { key: "name", header: "Subconta", primary: true, cell: (s) => (
      <span className="op-cell-lead">
        <Avatar name={s.name} shape="soft" size="sm" />
        <span><b>{s.name}</b><small><span className="op-id">{s.id}</span> · {s.doc}</small></span>
      </span>
    ) },
    { key: "status", header: "Situação", mobileEnd: true, cell: (s) => <St tone={SUB_STATUS[s.status].tone}>{SUB_STATUS[s.status].label}</St> },
    { key: "kyc", header: "KYC", hideOnMobile: true, cell: (s) => (
      <span className="opsc-kyc"><span className="op-dot" data-tone={s.kycPending.length ? "warn" : s.kyc === "aprovado" ? "ok" : "run"} />{KYC_LABEL[s.kyc]}{s.kycPending.length ? `, falta ${s.kycPending.length}` : ""}</span>
    ) },
    { key: "balance", header: "Saldo", align: "end", cell: (s) => <Money value={s.balance} /> },
    { key: "volume", header: "Volume 30 dias", align: "end", cell: (s) => <span className="op-cell-lead" style={{ justifyContent: "flex-end" }}><span><Money value={s.volume30d} /><small style={{ textAlign: "right" }}>{fmtInt(s.count30d)} {s.count30d === 1 ? "cobrança" : "cobranças"}</small></span></span> },
    { key: "created", header: "Criada em", align: "end", hideOnMobile: true, cell: (s) => <span className="op-muted">{fmtDate(s.createdAt)}</span> },
  ];

  return (
    <CnRoot area="seller">
      <Seo title="Subcontas | CoinPag Sub" description="Um seller da sua gateway, uma subconta." path="/subcontas" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" stack title="Subcontas" subtitle="Cada seller da sua gateway é uma subconta, com saldo, limites e bloqueio próprios."
          actions={<Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)} disabled={!list}>Nova subconta</Button>} />

        <MetricStrip className="cn-rise" label="Resumo das subcontas" columns={4} items={[
          { label: "Subcontas", icon: <Users />, tone: "blue", loading: !list, value: fmtInt(sum.total), foot: `${qty(sum.ativa, "ativa", "ativas")}, ${qty(sum.bloqueada, "bloqueada", "bloqueadas")}` },
          { label: "Saldo somado", icon: <Icon name="wallet" />, tone: "teal", loading: !list, value: <Money size="lg" value={sum.balance} />, foot: "disponível em todas as subcontas" },
          { label: "Volume 30 dias", icon: <ArrowDownLeft />, tone: "sky", loading: !list, value: <Money size="lg" value={sum.volume} />, foot: "recebido pelas subcontas" },
          { label: "Em análise", icon: <ShieldCheck />, tone: "amber", loading: !list, value: fmtInt(sum.analise), foot: `${fmtInt(sum.kycPending)} com documento pendente` },
        ]} />

        <Card className="cn-rise" style={rise(3)} aria-label="Lista de subcontas">
          <Toolbar end={<SearchInput label="Buscar subconta" placeholder="Nome, ID ou documento" value={q} onChange={(e) => setQ(e.target.value)} />}>
            <Segmented<SubFilter> label="Filtrar por situação" value={status} onChange={setStatus} items={[
              { value: "todas", label: "Todas", count: list ? sum.total : undefined },
              { value: "ativa", label: "Ativas", count: list ? sum.ativa : undefined },
              { value: "analise", label: "Em análise", count: list ? sum.analise : undefined },
              { value: "bloqueada", label: "Bloqueadas", count: list ? sum.bloqueada : undefined },
              { value: "encerrada", label: "Encerradas", count: list ? sum.encerrada : undefined },
            ]} />
            <FilterChips label="KYC" value={kyc} onChange={setKyc} items={[{ value: "pendente", label: "Documento pendente" }]} />
          </Toolbar>
          <DataTable className="op-tw-subs" caption="Subcontas" columns={columns} rows={rows} rowKey={(s) => s.id} loading={!list} skeletonRows={8}
            onRowClick={(s) => setOpenId(s.id)} selectedKey={openId}
            empty={all.length === 0
              ? { title: "Nenhuma subconta", text: "Crie uma para cada seller da sua gateway.", actions: <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>Nova subconta</Button> }
              : { title: "Nada com esses filtros", text: "Troque a situação ou limpe a busca.", actions: <Button variant="soft" onClick={() => { setStatus("todas"); setQ(""); setKyc([]); }}>Limpar filtros</Button> }} />
          {list && shown.length > PAGE && <Pagination page={page} pageSize={PAGE} total={shown.length} onPageChange={setPage} noun="subcontas" />}
        </Card>
      </main>

      <SubcontaPanel sub={open} company={data?.companyLimits ?? null} hidden={hidden} onClose={() => setOpenId(null)} onChange={update} />
      {data && (
        <CreateSubcontaDialog open={creating} onOpenChange={setCreating} company={data.companyLimits} docsInUse={[]}
          onCreated={(s) => { setList((l) => [s, ...(l ?? [])]); setStatus("todas"); setQ(""); setOpenId(s.id); }} />
      )}
    </CnRoot>
  );
}

function SubcontaPanel({ sub, company, hidden, onClose, onChange }: {
  sub: Subconta | null; company: SubcontaLimits | null; hidden: boolean; onClose: () => void; onChange: (id: string, patch: Partial<Subconta>) => void;
}) {
  const [last, setLast] = useState<Subconta | null>(sub);
  if (sub && sub !== last) setLast(sub);
  const s = sub ?? last;
  const [blocking, setBlocking] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  if (!s) return null;
  const st = SUB_STATUS[s.status];
  const byCoinpag = s.block?.by === "coinpag";

  return (
    <>
      <SidePanel open={!!sub} onOpenChange={(o) => { if (!o) onClose(); }} hideValues={hidden}
        lead={<Avatar name={s.name} shape="soft" />} title={s.name} subtitle={<><span className="op-id">{s.id}</span> · {s.kind === "pj" ? "Pessoa jurídica" : "Pessoa física"}</>}
        status={<St tone={st.tone}>{st.label}</St>}
        footer={s.status === "bloqueada"
          ? byCoinpag
            ? <><span className="op-foot-lead">Bloqueio da CoinPag Sub: só a equipe libera.</span><Link to="/suporte?novo=account" className="cn-btn cn-btn--sm"><LifeBuoy aria-hidden />Falar com o gerente</Link></>
            : <Button size="sm" variant="soft" icon={<LockOpen />} onClick={() => setUnblocking(true)}>Desbloquear</Button>
          : s.status === "ativa"
            ? <Button size="sm" variant="danger-quiet" icon={<Ban />} onClick={() => setBlocking(true)}>Bloquear</Button>
            : undefined}>
        {s.block && (
          <Notice tone="bad" title={byCoinpag ? "Bloqueada pela CoinPag Sub" : `Bloqueada por você: ${s.block.scope === "tudo" ? "tudo" : "só envios"}`}>
            {byCoinpag ? "Por segurança, o motivo detalhado fica com a equipe. Fale com o seu gerente." : s.block.reason}{` Desde ${fmtDateTime(s.block.at)}.`}
          </Notice>
        )}
        {s.kycPending.length > 0 && (
          <Notice tone="warn" title="KYC incompleto">Falta: {s.kycPending.join(", ").toLowerCase()}. {s.status === "analise" ? "Enquanto isso a subconta não recebe nem envia." : "Exigido porque o volume passou de R$ 50 mil no mês."}</Notice>
        )}
        <div className="op-tri">
          <div><span>Disponível</span><Money size="md" value={s.balance} /></div>
          <div><span>A liberar</span><Money size="md" value={s.toSettle} /></div>
          <div><span>Bloqueado</span><Money size="md" value={s.blocked} tone={s.blocked > 0 ? "bad" : "default"} /></div>
        </div>

        <PanelBlock title="Dados">
          <KeyRows rows={[
            { k: s.kind === "pj" ? "CNPJ" : "CPF", v: s.doc, mono: true },
            { k: "ID externo", v: s.externalId, mono: true },
            { k: "E-mail", v: s.email },
            { k: "Chave Pix de repasse", v: s.pixKey, mono: true },
            { k: "KYC", v: `${KYC_LABEL[s.kyc]}${s.kycPending.length ? ` (falta ${s.kycPending.join(", ").toLowerCase()})` : ""}` },
            { k: "Regra de split", v: s.splitRule ? <Link className="op-strong" to="/split">{s.splitRule === "sr_02" ? "Seller, coprodutor e gateway" : "Seller + taxa da gateway"}</Link> : "Nenhuma (recebe tudo)" },
            { k: "Volume 30 dias", v: <><Money value={s.volume30d} /> <span className="op-muted">em {qty(s.count30d, "cobrança", "cobranças")}</span></> },
            s.medOpen > 0 && { k: "MED aberta", v: <Link to="/med" className="op-strong">{s.medOpen} {s.medOpen === 1 ? "infração" : "infrações"}</Link> },
            { k: "Criada em", v: fmtDate(s.createdAt) },
          ]} />
        </PanelBlock>

        <PanelBlock title="Limites">
          <KeyRows rows={[
            { k: "Por transação", v: <Money value={s.limits.perTx} /> },
            { k: "Por dia", v: <Money value={s.limits.daily} /> },
            { k: "Noturno (20h às 6h)", v: <Money value={s.limits.nightly} /> },
          ]} />
          {company && <p className="op-small" style={{ marginTop: 8 }}>Nunca passam os da empresa (<Money value={company.daily} /> por dia).</p>}
        </PanelBlock>

        <PanelBlock title="Últimas movimentações">
          {s.moves.length === 0 ? <p className="op-small">Nenhuma movimentação ainda.</p> : (
            <ul className="op-moves">
              {s.moves.map((m) => (
                <li key={m.id}>
                  <span className="cn-chipic" data-size="sm" data-tone={m.dir === "in" ? "ok" : "neutral"}>{m.dir === "in" ? <ArrowDownLeft aria-hidden /> : <ArrowUpRight aria-hidden />}</span>
                  <span><b>{m.desc}</b><small>{fmtAgo(m.at)}{m.status === "run" ? ", processando" : ""}</small></span>
                  <Money value={m.amount} signed tone={m.amount > 0 ? "ok" : "default"} />
                </li>
              ))}
            </ul>
          )}
        </PanelBlock>

        <PanelBlock title="Histórico">
          <ol className="op-tl">
            {[...s.history].reverse().map((h, i) => (
              <li key={i}><span className="op-dot" data-tone={h.tone} /><span><b>{h.label}</b><small>{fmtDateTime(h.at)}</small></span></li>
            ))}
          </ol>
        </PanelBlock>
      </SidePanel>

      <BlockDialog sub={blocking ? s : null} onClose={() => setBlocking(false)}
        onDone={(scope, reason) => {
          const at = new Date().toISOString();
          onChange(s.id, { status: "bloqueada", block: { scope, reason, by: "voce", at }, history: [...s.history, { at, label: `Bloqueada (${scope === "tudo" ? "tudo" : "só envios"}): ${reason}`, tone: "bad" }] });
          toast.success(`${s.name} bloqueada.`);
        }} />
      <UnblockDialog sub={unblocking ? s : null} onClose={() => setUnblocking(false)}
        onDone={(reason) => {
          const at = new Date().toISOString();
          onChange(s.id, { status: "ativa", block: undefined, history: [...s.history, { at, label: `Desbloqueada: ${reason}`, tone: "ok" }] });
          toast.success(`${s.name} desbloqueada.`);
        }} />
    </>
  );
}

function BlockDialog({ sub, onClose, onDone }: { sub: Subconta | null; onClose: () => void; onDone: (scope: "envios" | "tudo", reason: string) => void }) {
  const [scope, setScope] = useState<"envios" | "tudo">("envios");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const problem = reasonProblem(reason);
  useEffect(() => { if (sub) { setScope("envios"); setReason(""); setTouched(false); } }, [sub]);
  return (
    <>
      <Dialog open={!!sub} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title="Bloquear subconta" description={sub ? `${sub.name} (${sub.id})` : undefined}
        onSubmit={(e) => {
          e.preventDefault(); setTouched(true);
          if (problem || !sub) return;
          sensitive.confirm(`Bloquear ${scope === "tudo" ? "tudo" : "os envios"} de ${sub.name}.`, async () => { onDone(scope, reason.trim()); onClose(); });
        }}
        footerLead="Pede a sua senha. Fica no histórico."
        footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="danger">Bloquear</Button></>}>
        <Field label="O que bloquear">
          {() => (
            <div className="op-choice" role="group" aria-label="O que bloquear">
              <button type="button" aria-pressed={scope === "envios"} onClick={() => setScope("envios")}>Só envios<small>Continua recebendo cobranças</small></button>
              <button type="button" aria-pressed={scope === "tudo"} onClick={() => setScope("tudo")}>Tudo<small>Não recebe nem envia</small></button>
            </div>
          )}
        </Field>
        <Field label="Motivo" error={touched ? problem : null} hint="O seller não vê este texto. Fica no histórico da subconta.">
          {(c) => <Textarea {...c} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => setTouched(true)} placeholder="Ex.: volume muito acima do declarado, aguardando documentos." />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}

function UnblockDialog({ sub, onClose, onDone }: { sub: Subconta | null; onClose: () => void; onDone: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const problem = reasonProblem(reason);
  useEffect(() => { if (sub) { setReason(""); setTouched(false); } }, [sub]);
  return (
    <>
      <Dialog open={!!sub} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title="Desbloquear subconta" description={sub ? `${sub.name}: ${sub.block?.reason ?? ""}` : undefined}
        onSubmit={(e) => {
          e.preventDefault(); setTouched(true);
          if (problem || !sub) return;
          sensitive.confirm(`Desbloquear ${sub.name}.`, async () => { onDone(reason.trim()); onClose(); });
        }}
        footerLead="Pede a sua senha. Fica no histórico."
        footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary">Desbloquear</Button></>}>
        <Field label="Motivo do desbloqueio" error={touched ? problem : null}>
          {(c) => <Textarea {...c} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => setTouched(true)} placeholder="Ex.: documentos recebidos e conferidos." />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}

