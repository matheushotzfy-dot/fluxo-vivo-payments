import { useMemo, useState } from "react";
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
import { bateBusca } from "@/features/sub/extratoModel";
import { useEnvios } from "@/features/sub/useSubMoney";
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
  const q = useEnvios();
  const vitrine = q.source === "vitrine";
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [f, setF] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Envio | null>(null);
  const [nova, setNova] = useState(false);
  const [recusar, setRecusar] = useState<Envio | null>(null);
  const [extra, setExtra] = useState<Envio[]>([]);
  const [local, setLocal] = useState<Record<string, Partial<Envio>>>({});
  const me = profile?.full_name?.trim() || "Você";

  const all = useMemo(() => [...extra, ...(q.data ?? [])].map((e) => (local[e.id] ? { ...e, ...local[e.id] } as Envio : e)), [q.data, extra, local]);
  const rows = useMemo(() => all.filter((e) => match(e, f) && (!busca.trim() || bateBusca({ id: e.id, e2e: e.e2e, externo: null, contraparte: e.favorecido, descricao: e.descricao ?? "", valor: -e.valor } as never, busca))), [all, f, busca]);
  const cnt = (x: Filtro) => all.filter((e) => match(e, x)).length;
  const sum = (pred: (e: Envio) => boolean) => all.filter(pred).reduce((s, e) => s + e.valor, 0);
  const since30 = Date.now() - 30 * 86_400_000;
  const loading = q.loading || (!q.data && !q.error);
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const current = open ? all.find((e) => e.id === open.id) ?? open : null;

  const aprovar = (e: Envio) => {
    sensitive.confirm(`Aprovar o envio de ${brl(e.valor, false)} para ${e.favorecido.nome}.`, async () => {
      const aprovadoPor = [...(e.aprovadoPor ?? []), me];
      const done = aprovadoPor.length >= e.aprovacoesPrecisa;
      setLocal((m) => ({ ...m, [e.id]: { aprovadoPor, status: done ? "processando" : "aguardando_aprovacao" } }));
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
        { key: "env", label: "Enviado em 30 dias", icon: ArrowUpRight, value: <Money size="lg" value={sum((e) => e.status === "concluido" && Date.parse(e.criadoEm) >= since30)} hidden={hidden} />, foot: `${NUM.format(all.filter((e) => e.status === "concluido" && Date.parse(e.criadoEm) >= since30).length)} concluídos` },
        { key: "apr", label: "Para aprovar", icon: ShieldCheck, tone: "warn", value: vitrine ? NUM.format(cnt("aprovar")) : "—", foot: vitrine ? <span className="cn-v">{brl(sum((e) => e.status === "aguardando_aprovacao"), hidden)} esperando</span> : "Aprovação dupla em implantação" },
        { key: "and", label: vitrine ? "Processando" : "Em análise", icon: Loader, tone: "run", value: NUM.format(cnt("andamento")), foot: <span className="cn-v">{brl(sum((e) => match(e, "andamento")), hidden)}</span> },
        { key: "fal", label: "Não concluídos", icon: CircleAlert, tone: "bad", value: NUM.format(cnt("falhou")), foot: "Falharam, cancelados ou devolvidos" },
      ]} />

      <ListCard
        title={vitrine ? "Envios" : "Saques"}
        sub={`${NUM.format(rows.length)} de ${NUM.format(all.length)}${vitrine ? " nos últimos 40 dias" : ", os 200 mais recentes"}`}
        tools={(
          <>
            <Pills label="Situação" value={f} onChange={(v) => { setF(v); setPage(1); }} items={[
              { value: "todas", label: "Todas", count: all.length },
              ...(vitrine ? [{ value: "aprovar" as const, label: "Para aprovar", count: cnt("aprovar") }] : []),
              { value: "andamento", label: vitrine ? "Processando" : "Em análise", count: cnt("andamento") },
              { value: "concluido", label: "Concluídas", count: cnt("concluido") },
              { value: "falhou", label: "Não concluídas", count: cnt("falhou") },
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
          error={q.error && !q.data}
          onRetry={q.refetch}
          empty={(
            <>
              <span className="cn-chipic" data-tone="neutral" aria-hidden><Send /></span>
              <p><b>{all.length ? "Nenhum envio com esses filtros." : "Nenhum envio ainda."}</b></p>
              <p className="cn-muted">{all.length ? "Escolha outra situação ou limpe a busca." : vitrine ? "Faça a primeira transferência pelo botão do topo." : "Quando você pedir um saque, ele aparece aqui."}</p>
            </>
          )}
        />
        {rows.length > PAGE && <Pagination className="mo-pager" page={page} pageSize={PAGE} total={rows.length} onPageChange={setPage} noun="envios" />}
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
      {recusar && <RecusarDialog e={recusar} onClose={() => setRecusar(null)} onDone={(motivo) => { setLocal((m) => ({ ...m, [recusar.id]: { status: "cancelado", motivo: `Recusado por ${me}: ${motivo}` } })); setRecusar(null); toast.success("Envio recusado. O valor volta para o saldo disponível."); }} />}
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
