import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CircleAlert, Hourglass, Landmark, Loader, Plus, Send, ShieldCheck, Wallet } from "lucide-react";
import { Button, CnRoot, CopyField, Dialog, Field, Money, PageHeader, Pagination, SearchInput, Textarea } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { useProfile } from "@/hooks/useProfile";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { toast } from "sonner";
import { DirIcon, Facts, ImplNote, ListCard, MoList, NUM, Pills, SidePanel, St, SummaryCards, Timeline, Who, brl, fmtCompleto, fmtDataHora, type MoRow } from "@/components/sub-money/parts";
import { NovaTransferencia } from "@/components/sub-money/NovaTransferencia";
import { ENVIO_STATUS } from "@/features/sub/transferModel";
import { useEnviosView } from "@/features/sub/useSubMoney";
import type { Envio } from "@/features/sub/moneyTypes";

const PAGE = 50;
type Filtro = "todas" | "aprovar" | "andamento" | "concluido" | "falhou";
const match = (e: Envio, f: Filtro) =>
  f === "todas" || (f === "aprovar" ? e.status === "aguardando_aprovacao" : f === "andamento" ? e.status === "processando" || e.status === "aprovado" : f === "falhou" ? e.status === "falhou" || e.status === "cancelado" || e.status === "devolvido" : e.status === "concluido");
const DESTINO: Record<Envio["destinoTipo"], string> = { chave: "Chave Pix", qrcode: "QR Code", dados_bancarios: "Dados bancários", conta_propria: "Conta própria" };

/**
 * Transferências Pix (cash-out). No vitrine: lista, aprovação dupla e "Nova transferência" em passos.
 * No site real a única saída que existe é o saque para a própria conta (`/financeiro/saques`, pela função do servidor);
 * esta tela mostra esses saques e leva até lá, sem nenhum caminho que mova dinheiro sem o servidor.
 */
export default function PixTransferencias() {
  const { hidden } = usePrivacyMode();
  const { profile } = useProfile();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setTermo(busca.trim()), 300); return () => window.clearTimeout(t); }, [busca]);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Envio | null>(null);
  const [nova, setNova] = useState(false);
  const [recusar, setRecusar] = useState<Envio | null>(null);
  const [extra, setExtra] = useState<Envio[]>([]);
  /** Mudanças feitas na tela (vitrine): a situação de antes fica junto para as contagens acompanharem. */
  const [local, setLocal] = useState<Record<string, Partial<Envio> & { antes: Envio["status"] }>>({});
  const me = profile?.full_name?.trim() || "Você";
  const q = useEnviosView({ f, busca: termo, page, pageSize: PAGE });
  const vitrine = q.source === "vitrine";
  const data = q.data;

  const apply = (e: Envio) => (local[e.id] ? { ...e, ...local[e.id] } as Envio : e);
  // Envios criados agora (vitrine) entram no topo da primeira página.
  const extras = extra.map(apply).filter((e) => match(e, f));
  const shown = [...(page === 1 ? extras : []), ...(data?.rows ?? []).map(apply)].slice(0, PAGE + extras.length);
  // Contagens e somas do período, acertadas com o que mudou na tela.
  const counts = useMemo(() => {
    const c = { ...(data?.counts ?? { todas: 0, aprovar: 0, andamento: 0, concluido: 0, falhou: 0 }) };
    const sums = { ...(data?.sums ?? { aprovar: 0, andamento: 0, enviado30: 0, enviado30Cnt: 0 }) };
    const grupo = (st: Envio["status"]): Filtro => (["todas", "aprovar", "andamento", "concluido", "falhou"] as Filtro[]).find((x) => x !== "todas" && match({ status: st } as Envio, x)) ?? "todas";
    for (const e of extra) { c.todas += 1; c[grupo(e.status)] += 1; if (grupo(e.status) === "aprovar") sums.aprovar += e.valor; }
    for (const [id, m] of Object.entries(local)) {
      if (!m.status || m.status === m.antes) continue;
      const e = extra.find((x) => x.id === id);
      if (e) { c[grupo(e.status)] -= 1; c[grupo(m.status)] += 1; continue; }
      c[grupo(m.antes)] -= 1; c[grupo(m.status)] += 1;
      const v = Number((m as { valor?: number }).valor ?? 0) || (open?.id === id ? open.valor : 0);
      if (grupo(m.antes) === "aprovar") sums.aprovar -= v;
      if (grupo(m.status) === "andamento") sums.andamento += v;
    }
    return { c, sums };
  }, [data, extra, local, open]);
  const total = (data?.total ?? 0) + extras.length;
  const loading = q.loading || (!data && !q.error);
  const current = open ? apply(open) : null;

  const aprovar = (e: Envio) => {
    sensitive.confirm(`Aprovar o envio de ${brl(e.valor, false)} para ${e.favorecido.nome}.`, async () => {
      const aprovadoPor = [...(e.aprovadoPor ?? []), me];
      const done = aprovadoPor.length >= e.aprovacoesPrecisa;
      setLocal((m) => ({ ...m, [e.id]: { aprovadoPor, status: done ? "processando" : "aguardando_aprovacao", antes: m[e.id]?.antes ?? e.status, valor: e.valor } }));
      toast.success(done ? "Envio aprovado. Ele sai em instantes (no vitrine nada sai de verdade)." : "Sua aprovação foi registrada. Falta mais uma pessoa.");
    });
  };

  const listRows: MoRow[] = shown.map((e) => {
    const s = ENVIO_STATUS[e.status];
    return {
      key: e.id, onOpen: () => setOpen(e), selected: open?.id === e.id, flag: e.status === "aguardando_aprovacao",
      lead: <Who icon={<DirIcon dir="out" icon={e.destinoTipo === "conta_propria" ? Landmark : Send} />} title={<span className="cn-v">{hidden ? "••••" : e.favorecido.nome}</span>} sub={e.favorecido.banco ?? DESTINO[e.destinoTipo]} />,
      mid: [
        <span key="s">{e.subconta?.id ?? "Principal"}</span>,
        <span key="d" className="mo-id">{e.destino}</span>,
        <span key="p" className="mo-muted">{e.criadoPor}</span>,
        <span key="c" className="cn-num">{fmtDataHora(e.criadoEm)}</span>,
      ],
      status: <St tone={s.tone}>{e.status === "aguardando_aprovacao" && e.aprovacoesPrecisa > 1 ? `Aprovação ${e.aprovadoPor?.length ?? 0} de ${e.aprovacoesPrecisa}` : !vitrine && e.status === "processando" ? "Em análise" : s.label}</St>,
      end: <span className="cn-v">{hidden ? "••••" : `− ${brl(e.valor, false).replace("R$ ", "")}`}</span>,
      endSub: e.tarifa > 0 ? <span className="cn-v">tarifa {hidden ? "••••" : brl(e.tarifa, false).replace("R$ ", "")}</span> : undefined,
    };
  });

  return (
    <CnRoot area="seller" as="main" className="cn-page mo-page" hideValues={hidden}>
      <Seo title="Transferências Pix | CoinPag Sub" description="Envios Pix por chave, QR Code ou dados bancários, com aprovação." path="/pix/transferencias" noindex />
      <PageHeader stack
        title="Transferências Pix"
        subtitle={vitrine ? "Pix enviados por chave, QR Code ou dados bancários, com aprovação por alçada." : "As saídas da conta. Hoje o envio é o saque para a conta bancária da empresa."}
        actions={(
          <div className="mo-head-actions">
            {vitrine
              ? <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setNova(true)}>Nova transferência</Button>
              : <Button asChild variant="primary" icon={<Wallet aria-hidden />}><Link to="/financeiro/saques">Sacar para a sua conta</Link></Button>}
          </div>
        )}
      />

      {!vitrine && (
        <ImplNote title="Envio de Pix para outras contas" actions={<Button asChild size="sm"><Link to="/financeiro/saques">Ir para Saques</Link></Button>}>
          Envio por chave Pix, QR Code ou dados bancários, aprovação em duas etapas e comprovante entram junto com a conta na instituição parceira. Até lá, a saída é o saque para a conta cadastrada em Dados bancários, conferido pela equipe.
        </ImplNote>
      )}

      <SummaryCards loading={loading} error={q.error && !q.data} onRetry={q.refetch} items={[
        { key: "env", label: "Enviado em 30 dias", icon: ArrowUpRight, value: <Money size="lg" value={counts.sums.enviado30} hidden={hidden} />, foot: `${NUM.format(counts.sums.enviado30Cnt)} concluídos` },
        { key: "apr", label: "Para aprovar", icon: ShieldCheck, tone: "warn", value: vitrine ? NUM.format(counts.c.aprovar) : "—", foot: vitrine ? <span className="cn-v">{brl(counts.sums.aprovar, hidden)} esperando</span> : "Aprovação dupla em implantação" },
        { key: "and", label: vitrine ? "Processando" : "Em análise", icon: Loader, tone: "run", value: NUM.format(counts.c.andamento), foot: <span className="cn-v">{brl(counts.sums.andamento, hidden)}</span> },
        { key: "fal", label: "Não concluídos", icon: CircleAlert, tone: "bad", value: NUM.format(counts.c.falhou), foot: "Falharam ou cancelados" },
      ]} />

      <ListCard
        title={vitrine ? "Envios" : "Saques"}
        sub={`${NUM.format(total)} de ${NUM.format(counts.c.todas)}${vitrine ? " nos últimos 40 dias" : ", os 200 mais recentes"}`}
        tools={(
          <>
            <Pills label="Situação" value={f} onChange={(v) => { setF(v); setPage(1); }} items={[
              { value: "todas", label: "Todas", count: counts.c.todas },
              ...(vitrine ? [{ value: "aprovar" as const, label: "Para aprovar", count: counts.c.aprovar }] : []),
              { value: "andamento", label: vitrine ? "Processando" : "Em análise", count: counts.c.andamento },
              { value: "concluido", label: "Concluídas", count: counts.c.concluido },
              { value: "falhou", label: "Não concluídas", count: counts.c.falhou },
            ]} />
            <SearchInput label="Buscar envios" size="sm" placeholder="Favorecido, ID fim a fim ou valor" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} />
          </>
        )}
      >
        <MoList
          caption={vitrine ? "Transferências Pix" : "Saques"}
          head={["Favorecido", "Subconta", "Destino", "Criado por", "Criado em", "Situação", "Valor (R$)"]}
          cols="minmax(190px,1.4fr) 84px minmax(110px,1fr) 140px 96px 178px 120px"
          rows={listRows}
          loading={loading}
          error={q.error && !data}
          onRetry={q.refetch}
          empty={(
            <>
              <span className="cn-chipic" data-tone="neutral" aria-hidden><Send /></span>
              <p><b>{counts.c.todas ? "Nenhum envio com esses filtros." : "Nenhum envio ainda."}</b></p>
              <p className="cn-muted">{counts.c.todas ? "Escolha outra situação ou limpe a busca." : vitrine ? "Faça a primeira transferência pelo botão do topo." : "Quando você pedir um saque, ele aparece aqui."}</p>
            </>
          )}
        />
        {(data?.total ?? 0) > PAGE && <Pagination className="mo-pager" page={page} pageSize={PAGE} total={data!.total} onPageChange={setPage} noun="envios" />}
      </ListCard>

      <SidePanel open={!!current} onOpenChange={(v) => { if (!v) setOpen(null); }} title={current ? (current.destinoTipo === "conta_propria" ? "Saque" : "Pix enviado") : ""}
        description={current ? `Criado em ${fmtCompleto(current.criadoEm)}` : undefined}
        footer={current?.status === "aguardando_aprovacao" && vitrine && (
          <>
            <Button variant="ghost" onClick={() => setRecusar(current)}>Recusar</Button>
            <Button variant="primary" onClick={() => aprovar(current)} disabled={current.criadoPor === me || current.aprovadoPor?.includes(me)}
              title={current.criadoPor === me ? "Quem criou não aprova o próprio envio" : undefined}>Aprovar com senha</Button>
          </>
        )}>
        {current && (
          <>
            <div className="mo-dhero">
              <div className="mo-dhero-top"><DirIcon dir="out" icon={Send} /><St tone={ENVIO_STATUS[current.status].tone}>{!vitrine && current.status === "processando" ? "Em análise" : ENVIO_STATUS[current.status].label}</St></div>
              <span className="mo-dhero-v cn-v">− {brl(current.valor, hidden)}</span>
              <p>Para <b className="cn-v">{hidden ? "••••" : current.favorecido.nome}</b>{current.favorecido.doc ? ` (${current.favorecido.doc})` : ""}{current.favorecido.banco ? `, ${current.favorecido.banco}` : ""}</p>
            </div>
            {current.motivo && <p className="cn-small" style={{ color: "rgb(var(--cn-bad))" }}>{current.motivo}</p>}
            <p className="mo-dsec">Dados</p>
            <Facts items={[
              { label: "Origem", value: current.subconta ? `${current.subconta.nome} (${current.subconta.id})` : "Conta principal" },
              { label: "Destino", value: `${DESTINO[current.destinoTipo]}: ${current.destino}` },
              current.tarifa > 0 && { label: "Tarifa", value: brl(current.tarifa, hidden) },
              current.descricao && { label: "Descrição", value: current.descricao },
              { label: "Criado por", value: current.criadoPor },
              current.aprovacoesPrecisa > 0 && { label: "Aprovações", value: `${current.aprovadoPor?.length ?? 0} de ${current.aprovacoesPrecisa}${current.aprovadoPor?.length ? `: ${current.aprovadoPor.join(", ")}` : ""}` },
              { label: "ID do envio", value: current.id, mono: true },
            ]} />
            {current.e2e && <CopyField label="ID fim a fim (E2E)" value={current.e2e} />}
            {vitrine && (
              <>
                <p className="mo-dsec">Linha do tempo</p>
                <Timeline steps={[
                  { label: "Criado", at: current.criadoEm },
                  ...(current.aprovacoesPrecisa > 0 ? [{ label: `Aprovado (${current.aprovacoesPrecisa === 1 ? "1 pessoa" : "2 pessoas"})`, at: current.status === "aguardando_aprovacao" || current.status === "cancelado" ? null : current.criadoEm }] : []),
                  { label: current.status === "falhou" ? "Recusado pela instituição" : "Enviado à instituição", at: ["concluido", "falhou", "devolvido"].includes(current.status) ? current.criadoEm : null, tone: current.status === "falhou" ? "bad" as const : undefined },
                  { label: "Concluído", at: current.status === "concluido" || current.status === "devolvido" ? current.criadoEm : null },
                ]} />
              </>
            )}
            {current.status === "aguardando_aprovacao" && <p className="cn-small cn-muted">Envio esperando aprovação expira em 24 h e vira Cancelado. Quem criou não aprova o próprio envio.</p>}
            {!vitrine && <p className="cn-small cn-muted">O saque é conferido pela equipe CoinPag antes de sair. Acompanhe e peça novos em <Link className="cn-sec-link" to="/financeiro/saques">Saques</Link>.</p>}
          </>
        )}
      </SidePanel>

      {vitrine && <NovaTransferencia open={nova} onOpenChange={setNova} confirm={sensitive.confirm} hidden={hidden}
        onCreated={(e) => { setExtra((xs) => [e, ...xs]); setF("todas"); setPage(1); }} />}
      {recusar && <RecusarDialog e={recusar} onClose={() => setRecusar(null)} onDone={(motivo) => { setLocal((m) => ({ ...m, [recusar.id]: { status: "cancelado", motivo: `Recusado por ${me}: ${motivo}`, antes: m[recusar.id]?.antes ?? recusar.status, valor: recusar.valor } })); setRecusar(null); toast.success("Envio recusado. O valor volta para o saldo disponível."); }} />}
      {sensitive.dialog}
    </CnRoot>
  );
}

function RecusarDialog({ e, onClose, onDone }: { e: Envio; onClose: () => void; onDone: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Recusar envio" description={`${brl(e.valor, false)} para ${e.favorecido.nome}. Quem criou recebe o motivo.`} size="sm"
      onSubmit={(ev) => { ev.preventDefault(); if (motivo.trim().length < 5) { setErr("Escreva o motivo (5 letras ou mais)."); return; } onDone(motivo.trim()); }} error={err}
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Voltar</Button><Button type="submit" variant="danger">Recusar envio</Button></>}>
      <Field label="Motivo">{(ctl) => <Textarea {...ctl} rows={3} maxLength={300} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} />}</Field>
      <p className="cn-small cn-muted"><Hourglass aria-hidden style={{ display: "inline", width: 14, height: 14, verticalAlign: -2 }} /> O valor reservado volta na hora para o saldo disponível da subconta.</p>
    </Dialog>
  );
}
