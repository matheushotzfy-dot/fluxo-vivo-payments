/**
 * Subcontas (`/subcontas`, docs/sub/especificacao.md §8): um seller da gateway = uma subconta, com saldo,
 * limites e bloqueio próprios. Site real: lista paginada, filtro e busca no servidor (`useSubcontas.ts` →
 * `sub_list_subaccounts`), detalhe com movimentações e histórico, criar, bloquear e desbloquear com senha.
 * Vitrine (VITE_MOCK=1): dados de exemplo (`src/dev/mock/subShowcase2.ts`), mudanças só na tela.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Ban, Download, FileCheck, LifeBuoy, LockOpen, Plus, ShieldAlert, Users, Wallet } from "lucide-react";
import {
  Amount, Button, Card, CnRoot, DataTable, Dialog, Drawer, Field, Grid, IdMask, Initials, KvList, Note, PageHeader, Pagination, SearchInput, Stat,
  StatusChip, Textarea, Timeline, TileIcon, formatBRL, type Column,
} from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { Subconta, SubcontaLimits } from "@/features/sub/ops/opsTypes";
import { SUB_STATUS, filterSubcontas, reasonProblem, summarizeSubcontas, type SubFilter } from "@/features/sub/ops/subcontaModel";
import { fmtAgo, fmtDate, fmtDateTime, fmtInt, qty } from "@/features/sub/ops/opsFormat";
import { CreateSubcontaDialog } from "@/features/sub/ops/CreateSubcontaDialog";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { DrawerTitle, LineItem, NotYetCard, Pills, SegBar } from "@/features/sub/opsv2/parts";
import { SUB_REAL, subErrorMessage } from "@/features/sub/data/subRpc";
import { blockSubconta, createSubconta, unblockSubconta, useInvalidateSubcontas, useSubcontaDetail, useSubcontasPage } from "@/features/sub/data/useSubcontas";
import { ErrorState } from "@/components/kit";
import "./subcontas.css";

const PAGE = 20;
const plain = (v: number) => formatBRL(v).replace("R$ ", "");
/** Cadastro (KYC) como a maquete escreve: completo, básico ou falta documento. */
function cadastro(s: Subconta): { tone: "ok" | "run" | "warn" | "bad"; label: string } {
  if (s.kycPending.length > 0) return { tone: "warn", label: "Falta documento" };
  if (s.kyc === "aprovado") return { tone: "ok", label: "Completo" };
  if (s.kyc === "recusado") return { tone: "bad", label: "Recusado" };
  if (s.kyc === "basico") return { tone: "run", label: "Básico" };
  return { tone: "warn", label: "Pendente" };
}
const Cadastro = ({ s }: { s: Subconta }) => { const c = cadastro(s); return <span className="sc2-kyc"><span className="sc2-dot" data-tone={c.tone} />{c.label}</span>; };
const Zero = ({ v, tone }: { v: number; tone?: "bad" }) => (v ? <span className={tone === "bad" ? "cn-v cn-tone-bad" : "cn-v"}>{plain(v)}</span> : <span className="cn-v ox-mut">0,00</span>);
/** "1,17 mi" para os números grandes no celular. */
const short = (v: number) => (v >= 1e6 ? `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : plain(v));
const fmtLimit = (v: number) => (Number.isFinite(v) ? formatBRL(v) : "A definir pela CoinPag Sub");
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export default function Subcontas() {
  const { data, loading } = useOpsShowcase();
  const { hidden } = usePrivacyMode();
  const [list, setList] = useState<Subconta[] | null>(null);
  useEffect(() => { if (data && !list) setList(data.subcontas); }, [data, list]);

  const [status, setStatus] = useState<SubFilter>("todas");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Site real: a busca espera a pessoa parar de digitar antes de ir ao servidor.
  const [qServer, setQServer] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setQServer(q), 300); return () => window.clearTimeout(t); }, [q]);
  const real = useSubcontasPage({ status, q: qServer, page, pageSize: PAGE });
  const detail = useSubcontaDetail(SUB_REAL ? openId : null);
  const invalidate = useInvalidateSubcontas();

  const all = SUB_REAL ? real.data?.rows ?? [] : list ?? [];
  const localSum = useMemo(() => summarizeSubcontas(list ?? []), [list]);
  const shown = useMemo(() => (SUB_REAL ? all : filterSubcontas(all, { status, q })), [all, status, q]);
  const rows = SUB_REAL ? all : shown.slice((page - 1) * PAGE, page * PAGE);
  const total = SUB_REAL ? real.data?.total ?? 0 : shown.length;
  const sum = SUB_REAL ? real.data?.summary ?? { ...localSum, docWait: 0, count30: 0 } : localSum;
  const ready = SUB_REAL ? !!real.data : !!list;
  const open = SUB_REAL ? (openId ? detail.data ?? all.find((s) => s.id === openId) ?? null : null) : all.find((s) => s.id === openId) ?? null;
  useEffect(() => { setPage(1); }, [status, q]);
  const localPaid30 = useMemo(() => (list ?? []).reduce((s, x) => s + x.count30d, 0), [list]);
  const localDocWait = useMemo(() => (list ?? []).filter((s) => s.status === "analise" && s.kycPending.length > 0).length, [list]);
  const paid30 = SUB_REAL ? real.data?.summary.count30 ?? 0 : localPaid30;
  const docWait = SUB_REAL ? real.data?.summary.docWait ?? 0 : localDocWait;
  const companyLimits = SUB_REAL ? real.data?.company ?? null : data?.companyLimits ?? null;

  const update = (id: string, patch: Partial<Subconta>) => setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));

  if (!SUB_REAL && !data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Subcontas | CoinPag Sub" description="Um seller da sua gateway, uma subconta." path="/subcontas" noindex />
        <main className="cn-page sc2-page">
          <PageHeader title="Subcontas" subtitle="Cada seller da sua gateway vira uma subconta, com saldo, limites e bloqueio próprios." />
          <NotYetCard icon={Users} lead="O cadastro de subcontas ainda não existe no servidor. Quando entrar no ar, cada seller da sua gateway terá saldo, extrato, limites e bloqueio próprios, criados pelo painel ou pela API."
            points={["Lista com saldo, volume de 30 dias e situação de cada seller", "Cadastro em passos com KYC simplificado", "Bloqueio e desbloqueio com motivo e senha", "Limites por subconta dentro dos limites da empresa"]}
            now={[{ label: "Ver cobranças Pix", to: "/pix/cobrancas" }]} />
        </main>
      </CnRoot>
    );
  }

  const exportar = async () => {
    // Site real: todas as subcontas do filtro, de 100 em 100 no servidor (até 5.000).
    let source = shown;
    if (SUB_REAL) {
      try {
        const { subRpc } = await import("@/features/sub/data/subRpc");
        const { toSubconta } = await import("@/features/sub/data/useSubcontas");
        source = [];
        for (let p = 1; p <= 50; p++) {
          const r = await subRpc<{ items: Parameters<typeof toSubconta>[0][]; total: number }>("sub_list_subaccounts", { _status: status === "todas" ? null : status, _search: qServer.trim() || null, _page: p, _page_size: 100, _env: "producao" });
          source.push(...r.items.map((i) => toSubconta(i)));
          if (source.length >= r.total || r.items.length === 0) break;
        }
      } catch (e) { toast.error(subErrorMessage(e)); return; }
    }
    const head = "subconta_id;nome;tipo;documento;situacao;cadastro;disponivel;a_liberar;bloqueado;recebido_30_dias;cobrancas_30_dias;criada_em";
    const lines = source.map((s) => [s.ref ?? s.id, s.name, s.kind === "pj" ? "PJ" : "PF", s.doc, SUB_STATUS[s.status].label, cadastro(s).label, s.balance.toFixed(2).replace(".", ","), s.toSettle.toFixed(2).replace(".", ","),
      s.blocked.toFixed(2).replace(".", ","), s.volume30d.toFixed(2).replace(".", ","), String(s.count30d), fmtDate(s.createdAt)].map((x) => cell(String(x))).join(";"));
    baixarArquivo("subcontas.csv", `\uFEFF${[head, ...lines].join("\r\n")}\r\n`);
  };

  const columns: Column<Subconta>[] = [
    { key: "name", header: "Subconta", primary: true, cell: (s) => (
      <div className="cn-who"><Initials name={s.name} shape="sq" /><div className="cn-who-text"><div className="cn-who-t">{s.name}</div><div className="cn-who-s">{s.ref ?? s.id}, {s.doc}</div></div></div>
    ) },
    { key: "status", header: "Situação", cell: (s) => <StatusChip tone={SUB_STATUS[s.status].tone}>{SUB_STATUS[s.status].label}</StatusChip> },
    { key: "kyc", header: "Cadastro", cell: (s) => <Cadastro s={s} /> },
    { key: "balance", header: "Disponível (R$)", align: "end", cell: (s) => <Zero v={s.balance} /> },
    { key: "settle", header: "A liberar", align: "end", cell: (s) => <span className="sc2-mid"><Zero v={s.toSettle} /></span> },
    { key: "blocked", header: "Bloqueado", align: "end", cell: (s) => <Zero v={s.blocked} tone="bad" /> },
    { key: "volume", header: "Recebido em 30 dias", align: "end", cell: (s) => <span className="sc2-vol"><span className="cn-v">{plain(s.volume30d)}</span><small>{qty(s.count30d, "cobrança", "cobranças")}</small></span> },
  ];

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <Seo title="Subcontas | CoinPag Sub" description="Um seller da sua gateway, uma subconta." path="/subcontas" noindex />
      <main className="cn-page sc2-page">
        <PageHeader stack title="Subcontas" subtitle="Cada seller da sua gateway é uma subconta, com saldo, limites e bloqueio próprios."
          actions={<>
            <Button icon={<Download aria-hidden />} onClick={() => void exportar()} disabled={!ready || total === 0}>Exportar</Button>
            <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setCreating(true)} disabled={!ready}>Nova subconta</Button>
          </>} />

        <Grid cols="4" m2>
          <Stat icon={Users} tone="or" label="Subcontas" value={ready ? fmtInt(sum.total) : "—"}>
            {ready && <SegBar className="sc2-mix" label={`${sum.ativa} ativas, ${sum.analise} em análise, ${sum.bloqueada} bloqueadas, ${sum.encerrada} encerradas`} parts={[
              { value: sum.ativa, color: "rgb(var(--cn-ok))" }, { value: sum.analise, color: "rgb(var(--cn-warn))" }, { value: sum.bloqueada, color: "rgb(var(--cn-bad))" }, { value: sum.encerrada, color: "rgb(var(--cn-ink-4))" },
            ]} />}
            <div className="cn-stat-d">{ready ? `${qty(sum.ativa, "ativa", "ativas")}, ${sum.analise} em análise` : "Carregando…"}</div>
          </Stat>
          <Stat icon={Wallet} label="Saldo somado" value={ready ? <><span className="cn-only-d"><Amount value={sum.balance} /></span><span className="cn-only-m cn-amt cn-v"><i>R$</i>{short(sum.balance)}</span></> : "—"} desc="Disponível em todas" />
          <Stat icon={ArrowDownLeft} tone="ok" label="Recebido em 30 dias" value={ready ? <><span className="cn-only-d"><Amount value={sum.volume} /></span><span className="cn-only-m cn-amt cn-v"><i>R$</i>{short(sum.volume)}</span></> : "—"}
            desc={ready ? `${fmtInt(paid30)} ${paid30 === 1 ? "cobrança paga" : "cobranças pagas"}` : undefined} />
          <Stat icon={FileCheck} tone="warn" label="Em análise" value={ready ? fmtInt(sum.analise) : "—"}
            desc={!ready ? undefined : sum.analise === 0 ? "Nenhuma esperando" : docWait === sum.analise ? (sum.analise === 1 ? "Espera documento" : "Todas esperam documento") : `${docWait} ${docWait === 1 ? "espera" : "esperam"} documento`} />
        </Grid>

        {SUB_REAL && real.isError && !real.data ? (
          <Card aria-label="Lista de subcontas"><ErrorState title="Não conseguimos carregar as subcontas" text={subErrorMessage(real.error)} onRetry={() => void real.refetch()} /></Card>
        ) : (
        <Card aria-label="Lista de subcontas">
          <div className="cn-fbar">
            <Pills label="Filtrar por situação" value={status} onChange={setStatus} items={[
              { value: "todas", label: "Todas", count: ready ? sum.total : null },
              { value: "ativa", label: "Ativas", count: ready ? sum.ativa : null },
              { value: "analise", label: "Em análise", count: ready ? sum.analise : null },
              { value: "bloqueada", label: "Bloqueadas", count: ready ? sum.bloqueada : null },
              { value: "encerrada", label: "Encerradas", count: ready ? sum.encerrada : null },
            ]} />
            <div className="cn-fbar-search"><SearchInput label="Buscar subconta" size="sm" placeholder="Nome, ID ou documento" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          <DataTable className="sc2-table" caption="Subcontas" columns={columns} rows={rows} rowKey={(s) => s.id} loading={!ready} skeletonRows={8}
            onRowClick={(s) => setOpenId(s.id)} selectedKey={openId}
            mobileRow={(s) => ({ lead: <Initials name={s.name} shape="sq" />, title: s.name, sub: `${s.ref ?? s.id}, ${cadastro(s).label.toLowerCase()}`, value: <span className="cn-v">R$ {plain(s.balance)}</span>, valueSub: <StatusChip tone={SUB_STATUS[s.status].tone}>{SUB_STATUS[s.status].label}</StatusChip> })}
            empty={(SUB_REAL ? sum.total === 0 : all.length === 0)
              ? { icon: Users, title: "Nenhuma subconta", text: "Crie uma para cada seller da sua gateway.", actions: <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setCreating(true)}>Nova subconta</Button> }
              : { title: "Nada com esses filtros", text: "Troque a situação ou limpe a busca.", actions: <Button variant="soft" onClick={() => { setStatus("todas"); setQ(""); }}>Limpar filtros</Button> }} />
          {ready && total > 0 && <Pagination page={page} pageSize={PAGE} total={total} onPageChange={setPage} noun={total === 1 ? "subconta" : "subcontas"} />}
        </Card>
        )}
      </main>

      <SubcontaPanel sub={open} company={companyLimits} hidden={hidden} onClose={() => setOpenId(null)} onChange={update}
        onBlock={SUB_REAL ? async (id, scope, reason) => { await blockSubconta(id, scope, reason); await invalidate(); } : undefined}
        onUnblock={SUB_REAL ? async (id, reason) => { await unblockSubconta(id, reason); await invalidate(); } : undefined} />
      {companyLimits && (
        <CreateSubcontaDialog open={creating} onOpenChange={setCreating} company={companyLimits} docsInUse={[]}
          submit={SUB_REAL ? createSubconta : undefined}
          onCreated={(s) => {
            if (SUB_REAL) void invalidate(); else setList((l) => [s, ...(l ?? [])]);
            setStatus("todas"); setQ(""); setOpenId(s.id);
          }} />
      )}
    </CnRoot>
  );
}

function SubcontaPanel({ sub, company, hidden, onClose, onChange, onBlock, onUnblock }: {
  sub: Subconta | null; company: SubcontaLimits | null; hidden: boolean; onClose: () => void; onChange: (id: string, patch: Partial<Subconta>) => void;
  /** Site real: grava no servidor (a senha já foi pedida). Sem isto (vitrine), só muda na tela. */
  onBlock?: (id: string, scope: "envios" | "tudo", reason: string) => Promise<void>;
  onUnblock?: (id: string, reason: string) => Promise<void>;
}) {
  const [last, setLast] = useState<Subconta | null>(sub);
  if (sub && sub !== last) setLast(sub);
  const s = sub ?? last;
  const [blocking, setBlocking] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  if (!s) return null;
  const st = SUB_STATUS[s.status];
  const byCoinpag = s.block?.by === "coinpag";
  const money = (v: number) => (hidden ? "R$ ••••" : formatBRL(v));

  return (
    <>
      <Drawer open={!!sub} onOpenChange={(o) => { if (!o) onClose(); }} className={hidden ? "ox-pop cn-hide-values" : "ox-pop"}
        title={<DrawerTitle lead={<Initials name={s.name} shape="sq" />} chip={<StatusChip tone={st.tone}>{st.label}</StatusChip>}>{s.name}</DrawerTitle>}
        description={`${s.kind === "pj" ? "Pessoa jurídica" : "Pessoa física"}, criada em ${fmtDate(s.createdAt)}`}
        footerLead={s.status === "bloqueada" && byCoinpag ? "Bloqueio da CoinPag Sub: só a equipe libera." : undefined}
        footer={<>
          {s.status === "bloqueada"
            ? byCoinpag
              ? <Button size="sm" asChild><Link to="/suporte?novo=account"><LifeBuoy aria-hidden />Falar com o gerente</Link></Button>
              : <Button variant="soft" icon={<LockOpen aria-hidden />} onClick={() => setUnblocking(true)}>Desbloquear</Button>
            : s.status === "ativa" ? <Button variant="danger" icon={<Ban aria-hidden />} onClick={() => setBlocking(true)}>Bloquear</Button> : null}
          <span className="sc2-grow" />
          <Button icon={<ArrowLeftRight aria-hidden />} asChild><Link to="/pix/transferencias">Transferir saldo</Link></Button>
        </>}>
        <div className="sc2-bal3">
          <div><div className="sc2-k">Disponível</div><div className="sc2-v cn-v">{money(s.balance)}</div></div>
          <div><div className="sc2-k">A liberar</div><div className="sc2-v cn-v">{money(s.toSettle)}</div></div>
          <div><div className="sc2-k">Bloqueado</div><div className={s.blocked > 0 ? "sc2-v cn-v cn-tone-bad" : "sc2-v cn-v"}>{money(s.blocked)}</div></div>
        </div>
        {s.medOpen > 0 && (
          <Note tone="bad" icon={ShieldAlert}><b>{s.medOpen === 1 ? "1 MED aberta" : `${s.medOpen} MEDs abertas`}</b>, com valor bloqueado até a decisão. <Link to="/med" className="ox-link">Ver infração</Link></Note>
        )}
        {s.block && (
          <Note tone="bad" icon={Ban}><b>{byCoinpag ? "Bloqueada pela CoinPag Sub." : `Bloqueada por você: ${s.block.scope === "tudo" ? "tudo" : "só envios"}.`}</b> {byCoinpag ? "Por segurança, o motivo detalhado fica com a equipe. Fale com o seu gerente." : s.block.reason} Desde {fmtDateTime(s.block.at)}.</Note>
        )}
        {s.kycPending.length > 0 && (
          <Note tone="warn" icon={FileCheck}><b>Cadastro incompleto.</b> Falta: {s.kycPending.join(", ").toLowerCase()}. {s.status === "analise" ? "Enquanto isso a subconta não recebe nem envia." : "Exigido porque o volume passou de R$ 50 mil no mês."}</Note>
        )}

        <h5>Dados</h5>
        <KvList box items={[
          { label: "ID da subconta", value: <IdMask id={s.ref ?? s.id} label="ID da subconta" /> },
          { label: "ID externo", value: <IdMask id={s.externalId} label="ID externo" /> },
          { label: s.kind === "pj" ? "CNPJ" : "CPF", value: s.doc },
          { label: "E-mail", value: <span className="sc2-trunc">{s.email}</span> },
          { label: "Chave Pix de repasse", value: s.pixKey },
          { label: "Cadastro", value: <Cadastro s={s} /> },
          { label: "Regra de split", value: s.splitRule ? <Link className="ox-link" to="/split">{s.splitRule === "sr_02" ? "Seller, coprodutor e gateway" : "Seller + taxa da gateway"}</Link> : "Nenhuma, recebe tudo" },
          { label: "Recebido em 30 dias", value: <span className="cn-v">{money(s.volume30d)}</span> },
        ]} />

        <h5>Limites</h5>
        <KvList box items={[
          { label: "Por transação", value: <span className="cn-v">{fmtLimit(s.limits.perTx)}</span> },
          { label: "Por dia", value: <span className="cn-v">{fmtLimit(s.limits.daily)}</span> },
          { label: "Noturno, das 20h às 6h", value: <span className="cn-v">{fmtLimit(s.limits.nightly)}</span> },
        ]} />
        {company && Number.isFinite(company.daily) && <p className="sc2-small">Nunca passam os da empresa ({formatBRL(company.daily)} por dia).</p>}

        <h5>Últimas movimentações</h5>
        {s.moves.length === 0 ? <p className="sc2-small">Nenhuma movimentação ainda.</p> : (
          <div>
            {s.moves.map((m) => (
              <LineItem key={m.id} lead={<TileIcon icon={m.dir === "in" ? ArrowDownLeft : ArrowUpRight} tone={m.dir === "in" ? "ok" : "neutral"} size="sm" round />}
                title={m.desc} sub={`${fmtAgo(m.at)}${m.status === "run" ? ", processando" : ""}`}
                end={<span className={m.amount > 0 ? "cn-v cn-tone-ok" : "cn-v"}>{hidden ? "••••" : `${m.amount > 0 ? "+" : "−"} ${plain(Math.abs(m.amount))}`}</span>} />
            ))}
          </div>
        )}

        <h5>Histórico</h5>
        <Timeline items={[...s.history].reverse().map((h, i) => ({ key: String(i), title: h.label, sub: fmtDateTime(h.at), state: h.tone === "bad" ? "bad" as const : i === 0 ? "now" as const : "done" as const }))} />
      </Drawer>

      <BlockDialog sub={blocking ? s : null} onClose={() => setBlocking(false)}
        onDone={async (scope, reason) => {
          if (onBlock) {
            try { await onBlock(s.id, scope, reason); toast.success(`${s.name} bloqueada.`); } catch (e) { toast.error(subErrorMessage(e)); }
            return;
          }
          const at = new Date().toISOString();
          onChange(s.id, { status: "bloqueada", block: { scope, reason, by: "voce", at }, history: [...s.history, { at, label: `Bloqueada (${scope === "tudo" ? "tudo" : "só envios"}): ${reason}`, tone: "bad" }] });
          toast.success(`${s.name} bloqueada.`);
        }} />
      <UnblockDialog sub={unblocking ? s : null} onClose={() => setUnblocking(false)}
        onDone={async (reason) => {
          if (onUnblock) {
            try { await onUnblock(s.id, reason); toast.success(`${s.name} desbloqueada.`); } catch (e) { toast.error(subErrorMessage(e)); }
            return;
          }
          const at = new Date().toISOString();
          onChange(s.id, { status: "ativa", block: undefined, history: [...s.history, { at, label: `Desbloqueada: ${reason}`, tone: "ok" }] });
          toast.success(`${s.name} desbloqueada.`);
        }} />
    </>
  );
}

function BlockDialog({ sub, onClose, onDone }: { sub: Subconta | null; onClose: () => void; onDone: (scope: "envios" | "tudo", reason: string) => void | Promise<void> }) {
  const [scope, setScope] = useState<"envios" | "tudo">("envios");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const problem = reasonProblem(reason);
  useEffect(() => { if (sub) { setScope("envios"); setReason(""); setTouched(false); } }, [sub]);
  return (
    <>
      <Dialog className="ox-pop" open={!!sub} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title="Bloquear subconta" description={sub ? `${sub.name}, ${sub.ref ?? sub.id}` : undefined}
        onSubmit={(e) => {
          e.preventDefault(); setTouched(true);
          if (problem || !sub) return;
          sensitive.confirm(`Bloquear ${scope === "tudo" ? "tudo" : "os envios"} de ${sub.name}.`, async () => { await onDone(scope, reason.trim()); onClose(); });
        }}
        footerLead="Pede a sua senha. Fica no histórico."
        footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="danger" icon={<Ban aria-hidden />}>Bloquear</Button></>}>
        <div className="sc2-choices" role="radiogroup" aria-label="O que bloquear">
          <button type="button" role="radio" aria-checked={scope === "envios"} className="cn-choice" onClick={() => setScope("envios")}>
            <div className="min-w-0 flex-1"><div className="cn-choice-t">Só envios</div><div className="cn-choice-s">Continua recebendo cobranças</div></div><span className="cn-radio" aria-hidden />
          </button>
          <button type="button" role="radio" aria-checked={scope === "tudo"} className="cn-choice" onClick={() => setScope("tudo")}>
            <div className="min-w-0 flex-1"><div className="cn-choice-t">Tudo</div><div className="cn-choice-s">Não recebe nem envia</div></div><span className="cn-radio" aria-hidden />
          </button>
        </div>
        <Field label="Motivo" error={touched ? problem : null} hint="O seller não vê este texto. Fica no histórico da subconta.">
          {(c) => <Textarea {...c} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => setTouched(true)} placeholder="Ex.: volume muito acima do declarado, aguardando documentos." />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}

function UnblockDialog({ sub, onClose, onDone }: { sub: Subconta | null; onClose: () => void; onDone: (reason: string) => void | Promise<void> }) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const problem = reasonProblem(reason);
  useEffect(() => { if (sub) { setReason(""); setTouched(false); } }, [sub]);
  return (
    <>
      <Dialog className="ox-pop" open={!!sub} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title="Desbloquear subconta" description={sub ? `${sub.name}: ${sub.block?.reason ?? ""}` : undefined}
        onSubmit={(e) => {
          e.preventDefault(); setTouched(true);
          if (problem || !sub) return;
          sensitive.confirm(`Desbloquear ${sub.name}.`, async () => { await onDone(reason.trim()); onClose(); });
        }}
        footerLead="Pede a sua senha. Fica no histórico."
        footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" icon={<LockOpen aria-hidden />}>Desbloquear</Button></>}>
        <Field label="Motivo do desbloqueio" error={touched ? problem : null}>
          {(c) => <Textarea {...c} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => setTouched(true)} placeholder="Ex.: documentos recebidos e conferidos." />}
        </Field>
      </Dialog>
      {sensitive.dialog}
    </>
  );
}
