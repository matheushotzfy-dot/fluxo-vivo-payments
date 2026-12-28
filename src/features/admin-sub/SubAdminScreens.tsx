/**
 * Telas do painel da operação ligadas às tabelas da Sub: fila de KYB das empresas, subcontas, MED da Sub, agenda de
 * liquidação, envios Pix e lotes e limites por gateway. Leem `sub_admin_*` (só administrador) e escrevem só pelas
 * funções da equipe da Sub, com motivo (`useAsk`) e senha confirmada há pouco (`useSensitiveConfirm`). Mesmo desenho
 * no vitrine e no site real; lista vazia diz que está vazia, falha diz que falhou.
 */
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Activity, Ban, Building2, CalendarClock, Check, ExternalLink, FileText, Gauge, Landmark, Layers, Lock, ShieldAlert, Timer, TriangleAlert, Unlock, Users, Wallet, X,
  type LucideIcon,
} from "lucide-react";
import { Button, CnRoot, Dialog, EmptyState, ErrorState, Field, Input, Pagination, SearchInput, Skeleton, StatusChip, TileIcon } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useAsk } from "@/features/admin-sellers/useAsk";
import { Pills } from "@/features/sub/opsv2/parts";
import "@/features/sub/opsv2/opsv2.css";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/friendlyError";
import { KYC_BUCKET } from "@/features/kyc/kycFiles";
import {
  BATCH_STATUS, COMPANY_STATUS, KYB_DOC_LABEL, KYB_DOC_STATUS, MED_STATUS, SETTLEMENT_STATUS, TRANSFER_STATUS, companyStatus, parseCompaniesPage,
  CHARGE_STATUS, parseApiLogs, parseCompanyDetail, parsePixPage, parseMedPage, parseRecon, parseSettlementsPage, parseSubaccountsPage, parseTransfersPage, RECON_STATUS, toCents,
  useSubAdminActions, useSubAdminQuery, type Company, type CompanyRules,
} from "./subAdminApi";
import type { OpLink, OpTone } from "./types";
import "./central.css";
import "./subAdmin.css";

const PAGE = 25;
const brl = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const int = (v: number) => v.toLocaleString("pt-BR");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
const day = (iso: string | null) => {
  if (!iso) return "—";
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); // dia sem hora (o dia de São Paulo que o servidor gravou): não passa por fuso
  return d ? `${d[3]}/${d[2]}/${d[1]}` : new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
};
const tone = (t: OpTone) => (t === "neutral" ? "neutral" : t);
const left = (iso: string | null) => {
  if (!iso) return { text: "sem prazo", tone: "neutral" as OpTone };
  const h = (new Date(iso).getTime() - Date.now()) / 3_600_000;
  if (h <= 0) return { text: "prazo vencido", tone: "bad" as OpTone };
  if (h < 24) return { text: `vence em ${Math.max(1, Math.round(h))}h`, tone: (h < 12 ? "bad" : "warn") as OpTone };
  return { text: `${Math.round(h / 24)} dias`, tone: "neutral" as OpTone };
};

/** Motivo + senha + chamada + aviso: o mesmo caminho para toda ação da equipe. */
function useStaffAction() {
  const { confirm, dialog: password } = useSensitiveConfirm();
  const { ask, dialog: reason } = useAsk();
  const run = async (o: { title: string; description: string; confirmLabel: string; danger?: boolean; presets?: string[]; confirmText: string; ok: string; action: (reason: string) => Promise<void> }) => {
    const r = await ask({ title: o.title, description: o.description, label: "Motivo (fica na auditoria da empresa)", confirmLabel: o.confirmLabel, tone: o.danger ? "danger" : "default", presets: o.presets, minLength: 5, maxLength: 500 });
    if (!r) return;
    confirm(o.confirmText, async () => {
      try { await o.action(r.trim()); toast.success(o.ok); } catch (e) { toast.error(friendlyError(e)); }
    });
  };
  return { run, dialogs: <>{reason}{password}</> };
}

function Stats({ items }: { items: Array<{ icon: LucideIcon; tone?: OpTone | "or"; label: string; value: ReactNode; note?: ReactNode }> }) {
  return (
    <div className="sa-stats">
      {items.map((s) => (
        <section key={s.label} className="cn-card sa-stat">
          <span className="oc-lbl"><TileIcon icon={s.icon} tone={s.tone === "or" ? undefined : s.tone === "neutral" || !s.tone ? "neutral" : s.tone} size="sm" />{s.label}</span>
          <strong>{s.value}</strong>
          {s.note && <em>{s.note}</em>}
        </section>
      ))}
    </div>
  );
}

function ListCard({ head, children, footer }: { head: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return <section className="cn-card oc-tbl sa-list"><div className="sa-list-hd">{head}</div>{children}{footer && <div className="sa-list-ft">{footer}</div>}</section>;
}

function Loading() { return <div className="sa-pad"><Skeleton height={44} /><Skeleton height={44} /><Skeleton height={44} /></div>; }

function GatewayLink({ c, onGo }: { c: { name: string; ownerId: string | null }; onGo?: (to: OpLink) => void }) {
  return c.ownerId && onGo
    ? <button type="button" className="oc-name" onClick={() => onGo({ tab: "gateways", gw: c.ownerId! })}>{c.name}</button>
    : <strong>{c.name}</strong>;
}

/* ═════════════ KYB das empresas (Fila de aprovações) ═════════════ */

export function CompaniesQueue({ onGo }: { onGo?: (to: OpLink) => void }) {
  const [status, setStatus] = useState("fila");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const q = useSubAdminQuery("sub_admin_companies_page", { _status: status, _search: search.trim() || null, _page: page, _page_size: PAGE }, parseCompaniesPage);
  const s = q.data?.summary;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="KYB das gateways" subtitle="Empresas que pediram conta na Sub. Confira o cadastro e os documentos e aprove, peça correção ou reprove com um motivo que a gateway entenda." />
      <Stats items={[
        { icon: FileText, tone: "warn", label: "Em análise", value: s ? int(s.em_analise) : "—", note: s?.oldestWaitingAt ? `Mais antiga de ${day(s.oldestWaitingAt)}` : "Nenhuma esperando" },
        { icon: CalendarClock, tone: "run", label: "Com pendência", value: s ? int(s.pendencia) : "—", note: "Esperando a gateway corrigir" },
        { icon: Building2, tone: "ok", label: "Ativas", value: s ? int(s.ativa) : "—", note: "Conta de produção liberada" },
        { icon: Ban, tone: "bad", label: "Bloqueadas e encerradas", value: s ? int(s.bloqueada + s.encerrada) : "—", note: s ? `${int(s.bloqueada)} ${s.bloqueada === 1 ? "bloqueada" : "bloqueadas"}, ${int(s.encerrada)} ${s.encerrada === 1 ? "encerrada" : "encerradas"}` : undefined },
      ]} />
      <ListCard
        head={<>
          <Pills label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
            { value: "fila", label: "Para decidir", count: s ? s.em_analise + s.pendencia : null }, { value: "ativa", label: "Ativas", count: s?.ativa ?? null },
            { value: "bloqueada", label: "Bloqueadas", count: s?.bloqueada ?? null }, { value: "encerrada", label: "Encerradas", count: s?.encerrada ?? null }, { value: "todas", label: "Todas" },
          ]} />
          <SearchInput label="Buscar empresa" placeholder="Razão social, e-mail, conta ou CNPJ" size="sm" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sa-search" />
        </>}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="empresas" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar as empresas." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title={status === "fila" ? "Nenhuma empresa esperando decisão." : "Nenhuma empresa aqui."} text={search ? "Confira o que foi digitado." : "Quando uma gateway enviar o cadastro, ela aparece nesta fila."} /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Empresa</th><th className="oc-h">Responsável</th><th className="oc-h">Documentos</th><th className="oc-h">Enviada em</th><th>Situação</th><th aria-label="Ações" /></tr></thead>
                  <tbody>
                    {q.data!.items.map((c) => {
                      const st = companyStatus(c.status);
                      return (
                        <tr key={c.id}>
                          <td><div className="oc-who"><span className="oc-av" aria-hidden><Building2 /></span><div><button type="button" className="oc-name" onClick={() => setOpen(c.id)}>{c.tradeName || c.legalName}</button><small>{c.cnpj ?? "CNPJ não informado"}{c.account ? `, conta ${c.account}` : ""}</small></div></div></td>
                          <td className="oc-h"><div className="sa-two"><b>{c.ownerName ?? c.repName ?? "—"}</b><small>{c.ownerEmail ?? ""}</small></div></td>
                          <td className="oc-h">{c.docs.total === 0 ? "Nenhum" : `${int(c.docs.approved)} de ${int(c.docs.total)} aprovados${c.docs.refused ? `, ${int(c.docs.refused)} recusados` : ""}`}</td>
                          <td className="oc-h">{day(c.createdAt)}</td>
                          <td><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip></td>
                          <td><Button size="sm" variant="secondary" onClick={() => setOpen(c.id)}>Analisar</Button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
      </ListCard>
      <CompanyDialog id={open} onClose={() => setOpen(null)} onGo={onGo} />
    </CnRoot>
  );
}

function CompanyDialog({ id, onClose, onGo }: { id: string | null; onClose: () => void; onGo?: (to: OpLink) => void }) {
  const q = useSubAdminQuery("sub_admin_company_detail", { _id: id }, parseCompanyDetail, Boolean(id));
  const act = useSubAdminActions();
  const { run, dialogs } = useStaffAction();
  const c = q.data;
  const name = c ? c.tradeName || c.legalName : "Empresa";
  const openDoc = async (path: string) => {
    const w = window.open("about:blank", "_blank", "noopener");
    const { data, error } = await supabase.storage.from(KYC_BUCKET).createSignedUrl(path, 600);
    if (error || !data?.signedUrl) { w?.close(); toast.error("Não foi possível abrir o documento."); return; }
    if (w) w.location.href = data.signedUrl; else window.open(data.signedUrl, "_blank", "noopener");
  };
  const decide = (d: "aprovar" | "pendencia" | "reprovar" | "bloquear" | "desbloquear") => {
    if (!c) return;
    const copy = {
      aprovar: { title: `Aprovar ${name}?`, description: "A conta de produção é liberada e os documentos enviados ficam aprovados. A gateway recebe um aviso.", label: "Aprovar", ok: "Empresa aprovada.", danger: false, presets: ["Documentos conferidos e cadastro completo"] },
      pendencia: { title: "Pedir correção do cadastro?", description: "A gateway recebe o motivo no aviso e pode corrigir e reenviar. Escreva o que falta.", label: "Pedir correção", ok: "Correção pedida.", danger: false, presets: ["Contrato social ilegível", "Falta o documento de um sócio", "Comprovante de endereço vencido"] },
      reprovar: { title: `Reprovar ${name}?`, description: "A empresa fica encerrada e não opera. O motivo vai para a gateway.", label: "Reprovar", ok: "Cadastro reprovado.", danger: true, presets: ["Atividade fora da política da Sub", "Documentos não conferem com a Receita"] },
      bloquear: { title: `Bloquear ${name}?`, description: "A empresa para de operar até ser desbloqueada. O motivo vai para a gateway.", label: "Bloquear", ok: "Empresa bloqueada.", danger: true, presets: [] as string[] },
      desbloquear: { title: `Desbloquear ${name}?`, description: "A empresa volta a operar.", label: "Desbloquear", ok: "Empresa desbloqueada.", danger: false, presets: [] as string[] },
    }[d];
    void run({ title: copy.title, description: copy.description, confirmLabel: copy.label, danger: copy.danger, presets: copy.presets, confirmText: `${copy.label}: ${c.legalName}.`, ok: copy.ok,
      action: (r) => act.decideCompany(c.id, d, r) });
  };
  const can = (from: string[]) => c && from.includes(c.status);
  return (
    <>
      <Dialog open={Boolean(id)} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={name} description={c ? `${c.legalName}, ${c.cnpj ?? "CNPJ não informado"}` : "Carregando a empresa…"}
        footerLead={c ? <StatusChip tone={tone(companyStatus(c.status).tone)}>{companyStatus(c.status).label}</StatusChip> : undefined}
        footer={c && <>
          {c.ownerId && onGo && <Button variant="ghost" icon={<ExternalLink />} onClick={() => { onClose(); onGo({ tab: "gateways", gw: c.ownerId! }); }}>Abrir a ficha</Button>}
          {can(["ativa"]) && <Button variant="danger-quiet" icon={<Lock />} onClick={() => decide("bloquear")}>Bloquear</Button>}
          {can(["bloqueada"]) && <Button variant="secondary" icon={<Unlock />} onClick={() => decide("desbloquear")}>Desbloquear</Button>}
          {can(["em_analise", "pendencia"]) && <Button variant="danger-quiet" icon={<X />} onClick={() => decide("reprovar")}>Reprovar</Button>}
          {can(["em_analise", "ativa"]) && <Button variant="secondary" onClick={() => decide("pendencia")}>Pedir correção</Button>}
          {can(["em_analise", "pendencia"]) && <Button variant="primary" icon={<Check />} onClick={() => decide("aprovar")}>Aprovar</Button>}
        </>}>
        {q.isError ? <ErrorState title="Não foi possível abrir a empresa." text={friendlyError(q.error)} onRetry={() => void q.refetch()} />
          : !c ? <Loading /> : (
            <div className="sa-detail">
              {c.statusReason && <p className="sa-reason"><b>Motivo da situação:</b> {c.statusReason}</p>}
              <dl className="sa-kv">
                <div><dt>Razão social</dt><dd>{c.legalName}</dd></div><div><dt>CNPJ</dt><dd>{c.cnpj ?? "—"}</dd></div>
                <div><dt>Conta na Sub</dt><dd>{c.account ?? "—"}</dd></div><div><dt>Segmento</dt><dd>{c.segment ?? "—"}</dd></div>
                <div><dt>Representante</dt><dd>{c.repName ?? "—"}{c.repCpf ? `, ${c.repCpf}` : ""}</dd></div><div><dt>Dono da conta</dt><dd>{c.ownerName ?? "—"}{c.ownerEmail ? `, ${c.ownerEmail}` : ""}</dd></div>
                <div><dt>Cidade</dt><dd>{c.city ? `${c.city}/${c.state ?? ""}` : "—"}</dd></div><div><dt>Volume mensal informado</dt><dd>{c.volumeBand?.replace(/_/g, " ") ?? "—"}</dd></div>
              </dl>
              <h3 className="sa-h3">Sócios</h3>
              {c.partnersList.length === 0 ? <p className="sa-muted">Nenhum sócio informado.</p> : (
                <ul className="sa-rows">{c.partnersList.map((p) => <li key={p.name + p.cpf}><b>{p.name}</b><span>{p.cpf ?? "CPF não informado"}{p.share !== null ? `, ${p.share.toLocaleString("pt-BR")}%` : ""}{p.representative ? ", representante" : ""}</span></li>)}</ul>
              )}
              <h3 className="sa-h3">Documentos</h3>
              {c.documents.length === 0 ? <p className="sa-muted">A gateway ainda não enviou documentos.</p> : (
                <ul className="sa-rows">
                  {c.documents.map((d) => {
                    const st = KYB_DOC_STATUS[d.status] ?? { label: d.status, tone: "neutral" as OpTone };
                    return (
                      <li key={d.id}>
                        <b>{KYB_DOC_LABEL[d.type] ?? d.type}{d.partner ? `, ${d.partner}` : ""}</b>
                        <span>{d.fileName ?? "arquivo"}, enviado em {day(d.at)}{d.reason ? `. ${d.reason}` : ""}</span>
                        <StatusChip tone={tone(st.tone)}>{st.label}</StatusChip>
                        <Button size="sm" variant="ghost" icon={<ExternalLink />} onClick={() => void openDoc(d.path)}>Abrir</Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {c.audit.length > 0 && <>
                <h3 className="sa-h3">Histórico</h3>
                <ul className="sa-rows sa-rows--small">{c.audit.slice(0, 8).map((a, i) => <li key={i}><b>{actionLabel(a.action)}</b><span>{when(a.at)}{a.by ? `, ${a.by}` : ""}{a.reason ? `: ${a.reason}` : ""}</span></li>)}</ul>
              </>}
            </div>
          )}
      </Dialog>
      {dialogs}
    </>
  );
}

const ACTION_LABEL: Record<string, string> = {
  "coinpag.empresa.aprovar": "Aprovada pela CoinPag", "coinpag.empresa.pendencia": "Correção pedida", "coinpag.empresa.reprovar": "Reprovada",
  "coinpag.empresa.bloquear": "Bloqueada pela CoinPag", "coinpag.empresa.desbloquear": "Desbloqueada", "coinpag.empresa.regras": "Limites e prazos mudados",
  "coinpag.subconta.analise": "Subconta analisada", "coinpag.subconta.bloqueio": "Subconta bloqueada", "coinpag.subconta.desbloqueio": "Subconta desbloqueada",
  "coinpag.liquidacao.retencao": "Liquidação retida", "coinpag.liquidacao.liberacao": "Liquidação liberada",
};
const actionLabel = (a: string) => ACTION_LABEL[a] ?? a.replace(/^coinpag\./, "").replace(/[._]/g, " ");

/* ═════════════ Subcontas ═════════════ */

const SUB_STATUS: Record<string, { label: string; tone: OpTone }> = {
  analise: { label: "Em análise", tone: "warn" }, ativa: { label: "Ativa", tone: "ok" }, bloqueada: { label: "Bloqueada", tone: "bad" }, encerrada: { label: "Encerrada", tone: "neutral" },
};
const KYC_LABEL: Record<string, string> = { pendente: "KYC pendente", basico: "KYC básico", aprovado: "KYC aprovado", recusado: "KYC recusado" };

export function SubaccountsAdmin({ onGo, companyId, embedded }: { onGo?: (to: OpLink) => void; companyId?: string; embedded?: boolean }) {
  const [status, setStatus] = useState("todas");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useSubAdminQuery("sub_admin_subaccounts_page", { _status: status, _search: search.trim() || null, _page: page, _page_size: PAGE, _company: companyId ?? null }, parseSubaccountsPage);
  const act = useSubAdminActions();
  const { run, dialogs } = useStaffAction();
  const s = q.data?.summary;
  return (
    <CnRoot area="admin" className="sa">
      {!embedded && <AdminPageHeader title="Subcontas" subtitle="As subcontas que as gateways abrem para os clientes delas. A CoinPag Sub analisa o KYC, ativa e bloqueia quando precisa; o bloqueio da CoinPag a gateway não tira." />}
      <Stats items={[
        { icon: Users, tone: "or", label: "Subcontas", value: s ? int(s.total) : "—", note: companyId ? "Em produção, desta gateway" : "Em produção, de todas as gateways" },
        { icon: FileText, tone: "warn", label: "Em análise", value: s ? int(s.analise) : "—", note: "Esperando o KYC" },
        { icon: Check, tone: "ok", label: "Ativas", value: s ? int(s.ativa) : "—" },
        { icon: Lock, tone: "bad", label: "Bloqueadas", value: s ? int(s.bloqueada) : "—", note: "Pela gateway ou pela CoinPag" },
      ]} />
      <ListCard
        head={<>
          <Pills label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
            { value: "todas", label: "Todas", count: s?.total ?? null }, { value: "analise", label: "Em análise", count: s?.analise ?? null },
            { value: "ativa", label: "Ativas", count: s?.ativa ?? null }, { value: "bloqueada", label: "Bloqueadas", count: s?.bloqueada ?? null },
          ]} />
          <SearchInput label="Buscar subconta" placeholder="Nome, sc_…, ID externo, e-mail ou CPF/CNPJ" size="sm" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sa-search" />
        </>}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="subcontas" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar as subcontas." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title="Nenhuma subconta aqui." text={search ? "Confira o que foi digitado." : "Quando uma gateway criar subcontas, elas aparecem aqui."} /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Subconta</th><th className="oc-h">{companyId ? "E-mail" : "Gateway"}</th><th className="oc-n oc-h">Saldo</th><th className="oc-n oc-h">Pix em 30 dias</th><th>Situação</th><th aria-label="Ações" /></tr></thead>
                  <tbody>
                    {q.data!.items.map((x) => {
                      const st = SUB_STATUS[x.status] ?? { label: x.status, tone: "neutral" as OpTone };
                      return (
                        <tr key={x.id}>
                          <td><div className="sa-two"><b>{x.name}</b><small>{x.ref ?? "—"}, {x.doc ?? "sem documento"}</small></div></td>
                          <td className="oc-h">{companyId ? <span className="sa-muted">{x.email ?? "—"}</span> : <GatewayLink c={x.company} onGo={onGo} />}</td>
                          <td className="oc-n oc-h"><div className="sa-two sa-two--end"><b>{brl(x.balance)}</b><small>{x.blocked > 0 ? `${brl(x.blocked)} bloqueados` : x.toSettle > 0 ? `${brl(x.toSettle)} a liberar` : ""}</small></div></td>
                          <td className="oc-n oc-h"><div className="sa-two sa-two--end"><b>{brl(x.volume30)}</b><small>{int(x.count30)} Pix{x.medOpen ? `, ${x.medOpen} MED` : ""}</small></div></td>
                          <td><div className="sa-two"><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip><small>{KYC_LABEL[x.kyc] ?? x.kyc}{x.blockOrigin === "coinpag" ? ", pela CoinPag" : x.blockOrigin === "cliente" ? ", pela gateway" : ""}</small></div></td>
                          <td>
                            <div className="sa-acts">
                              {x.status === "analise" && <Button size="sm" variant="primary" onClick={() => void run({ title: `Aprovar o KYC de ${x.name}?`, description: "A subconta fica ativa e passa a receber e enviar Pix.", confirmLabel: "Aprovar e ativar", presets: ["Documento e selfie conferidos"], confirmText: `Aprovar o KYC e ativar ${x.name}.`, ok: "Subconta ativa.", action: (r) => act.reviewSubaccount(x.id, "aprovado", [], true, r) })}>Aprovar</Button>}
                              {x.status === "analise" && <Button size="sm" variant="ghost" onClick={() => void run({ title: "Pedir documento?", description: "A subconta continua em análise; escreva o que falta (vira a pendência do KYC).", confirmLabel: "Pedir", presets: ["Selfie com documento", "Documento com foto legível"], confirmText: `Marcar pendência no KYC de ${x.name}.`, ok: "Pendência registrada.", action: (r) => act.reviewSubaccount(x.id, "pendente", [r], false, r) })}>Pendência</Button>}
                              {x.status === "ativa" && <Button size="sm" variant="danger-quiet" icon={<Lock />} onClick={() => void run({ title: `Bloquear ${x.name}?`, description: "Bloqueia os envios Pix da subconta. O bloqueio da CoinPag só a CoinPag tira.", confirmLabel: "Bloquear envios", danger: true, presets: ["Envios fora do padrão", "Suspeita de fraude em análise"], confirmText: `Bloquear os envios de ${x.name}.`, ok: "Subconta bloqueada.", action: (r) => act.blockSubaccount(x.id, true, "envios", r) })}>Bloquear</Button>}
                              {x.status === "bloqueada" && <Button size="sm" variant="secondary" icon={<Unlock />} onClick={() => void run({ title: `Desbloquear ${x.name}?`, description: "A subconta volta a operar.", confirmLabel: "Desbloquear", confirmText: `Desbloquear ${x.name}.`, ok: "Subconta desbloqueada.", action: (r) => act.blockSubaccount(x.id, false, null, r) })}>Desbloquear</Button>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
      </ListCard>
      {dialogs}
    </CnRoot>
  );
}

/* ═════════════ MED da Sub ═════════════ */

export function MedAdmin({ onGo }: { onGo?: (to: OpLink) => void }) {
  const [status, setStatus] = useState("abertas");
  const [page, setPage] = useState(1);
  const q = useSubAdminQuery("sub_admin_med_page", { _status: status, _page: page, _page_size: PAGE, _company: null }, parseMedPage);
  const s = q.data?.summary;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="MED da Sub" subtitle="Infrações do Mecanismo Especial de Devolução abertas pela instituição parceira contra Pix recebidos pelas gateways. O valor fica bloqueado até a decisão; a defesa é da gateway." />
      <Stats items={[
        { icon: ShieldAlert, tone: "bad", label: "Abertas", value: s ? int(s.abertas) : "—", note: s ? `${int(s.defesa)} com defesa enviada` : undefined },
        { icon: CalendarClock, tone: "warn", label: "Vencem em 24 h", value: s ? int(s.vencendo24h) : "—", note: "Prazo da defesa na Sub" },
        { icon: Wallet, tone: "neutral", label: "Bloqueado", value: s ? brl(s.bloqueado) : "—", note: "Nas contas das gateways" },
        { icon: Check, tone: "ok", label: "Decididas em 30 dias", value: s ? int(s.decididas30d) : "—" },
      ]} />
      <ListCard
        head={<Pills label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
          { value: "abertas", label: "Abertas", count: s?.abertas ?? null }, { value: "decididas", label: "Decididas" }, { value: "todas", label: "Todas" },
        ]} />}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="infrações" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar o MED." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title={status === "abertas" ? "Nenhuma infração aberta." : "Nenhuma infração aqui."} text="Quando a instituição parceira abrir um MED contra um Pix de uma gateway, ele aparece aqui." /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Infração</th><th className="oc-h">Gateway e subconta</th><th className="oc-n">Valor</th><th className="oc-h">Prazo</th><th>Situação</th></tr></thead>
                  <tbody>
                    {q.data!.items.map((m) => {
                      const st = MED_STATUS[m.status]; const dl = left(m.subDeadline);
                      return (
                        <tr key={m.id}>
                          <td><div className="sa-two"><b>{m.ref ?? "MED"}</b><small>{m.reason ?? "Sem motivo informado"}{m.e2e ? `, ${m.e2e.slice(0, 10)}…${m.e2e.slice(-4)}` : ""}</small></div></td>
                          <td className="oc-h"><div className="sa-two"><GatewayLink c={m.company} onGo={onGo} /><small>{m.subconta ? `${m.subconta.name} (${m.subconta.id})` : "Conta principal"}</small></div></td>
                          <td className="oc-n"><div className="sa-two sa-two--end"><b>{brl(m.amount)}</b><small>{m.blocked > 0 ? `${brl(m.blocked)} bloqueados` : m.refunded > 0 ? `${brl(m.refunded)} devolvidos` : ""}</small></div></td>
                          <td className="oc-h">{["aberta", "defesa"].includes(m.status) ? <span className="oc-dl" data-tone={dl.tone}>{dl.text}</span> : day(m.openedAt)}</td>
                          <td><div className="sa-two"><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip><small>{m.hasDefense ? "Com defesa" : ["aberta"].includes(m.status) ? "Sem defesa ainda" : ""}</small></div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
      </ListCard>
    </CnRoot>
  );
}

/* ═════════════ Liquidação: agenda e saldos ═════════════ */

const BUCKET_LABEL: Array<[keyof ReturnType<typeof parseSettlementsPage>["balances"], string]> = [
  ["disponivel", "Disponível"], ["a_liberar", "A liberar (D+N)"], ["reserva", "Reserva"], ["bloqueado_med", "Bloqueado por MED"],
  ["bloqueado_judicial", "Bloqueio judicial"], ["reservado_envio", "Reservado para envios"],
];

export function SettlementsAdmin({ onGo }: { onGo?: (to: OpLink) => void }) {
  const [status, setStatus] = useState("prevista");
  const [page, setPage] = useState(1);
  const q = useSubAdminQuery("sub_admin_settlements_page", { _status: status, _page: page, _page_size: PAGE, _company: null }, parseSettlementsPage);
  const act = useSubAdminActions();
  const { run, dialogs } = useStaffAction();
  const s = q.data?.summary;
  const b = q.data?.balances;
  const sumClients = b ? Object.values(b).reduce((a, v) => a + v, 0) : 0;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="Agenda de liquidação" subtitle="O que cada gateway tem a receber (prazo D+N e reserva), o que já foi liberado e as retenções cautelares da CoinPag. A soma dos saldos é o lado das gateways na conciliação." />
      <Stats items={[
        { icon: CalendarClock, tone: "warn", label: "A liberar", value: s ? brl(s.prevista) : "—", note: s ? `${int(s.previstaCount)} itens, próximo ${when(s.proximaAt)}` : undefined },
        { icon: Lock, tone: "bad", label: "Retido pela CoinPag", value: s ? brl(s.retida) : "—", note: s ? `${int(s.retidaCount)} itens` : undefined },
        { icon: Check, tone: "ok", label: "Liberado em 30 dias", value: s ? brl(s.liberada30d) : "—" },
        { icon: Wallet, tone: "neutral", label: "Saldos das gateways", value: b ? brl(sumClients) : "—", note: "Todos os baldes, em produção" },
      ]} />
      {b && (
        <section className="cn-card oc-pad sa-buckets" aria-label="Saldos das gateways por balde">
          <div className="oc-hd"><h3>Saldos das gateways</h3><p>Soma do livro-razão de todas as gateways e subcontas</p></div>
          <dl>{BUCKET_LABEL.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{brl(b[k])}</dd></div>)}</dl>
          <p className="sa-muted">A conferência com o saldo guardado na instituição parceira fica em Conciliação com a parceira, uma vez por dia.</p>
        </section>
      )}
      <ListCard
        head={<Pills label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
          { value: "prevista", label: "A liberar", count: s?.previstaCount ?? null }, { value: "retida", label: "Retidas", count: s?.retidaCount ?? null },
          { value: "liberada", label: "Liberadas" }, { value: "todas", label: "Todas" },
        ]} />}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="itens" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar a agenda." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title="Nada nesta situação." text="Com prazo D+N ou reserva definidos para uma gateway, cada Pix recebido entra aqui até ser liberado." /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Gateway e subconta</th><th className="oc-h">Tipo</th><th className="oc-n">Valor</th><th className="oc-h">Libera em</th><th>Situação</th><th aria-label="Ações" /></tr></thead>
                  <tbody>
                    {q.data!.items.map((x) => {
                      const st = SETTLEMENT_STATUS[x.status];
                      return (
                        <tr key={x.id}>
                          <td><div className="sa-two"><GatewayLink c={x.company} onGo={onGo} /><small>{x.subconta ? `${x.subconta.name} (${x.subconta.id})` : "Conta principal"}</small></div></td>
                          <td className="oc-h">{x.bucket === "reserva" ? "Reserva" : x.reason === "retencao_cautelar" ? "Retenção cautelar" : "Prazo D+N"}</td>
                          <td className="oc-n"><b className="oc-val">{brl(x.amount)}</b></td>
                          <td className="oc-h">{x.status === "liberada" ? `Liberado ${when(x.releasedAt)}` : x.status === "retida" ? "Sem data (retido)" : when(x.releaseAt)}</td>
                          <td><div className="sa-two"><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip>{x.holdReason && <small>{x.holdReason}</small>}</div></td>
                          <td>
                            {x.status === "prevista" && <Button size="sm" variant="danger-quiet" icon={<Lock />} onClick={() => void run({ title: "Reter este valor?", description: "O valor deixa de cair na data e fica retido até a CoinPag liberar. A gateway vê a retenção.", confirmLabel: "Reter", danger: true, presets: ["Análise de risco em andamento", "Pedido de bloqueio judicial"], confirmText: `Reter ${brl(x.amount)} de ${x.company.name}.`, ok: "Valor retido.", action: (r) => act.holdSettlement(x.id, true, r) })}>Reter</Button>}
                            {x.status === "retida" && <Button size="sm" variant="secondary" icon={<Unlock />} onClick={() => void run({ title: "Liberar a retenção?", description: "O valor volta para a agenda e cai no saldo na data prevista (ou na próxima liberação, se a data já passou).", confirmLabel: "Liberar", confirmText: `Liberar ${brl(x.amount)} de ${x.company.name}.`, ok: "Retenção liberada.", action: (r) => act.holdSettlement(x.id, false, r) })}>Liberar</Button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
      </ListCard>
      {dialogs}
    </CnRoot>
  );
}

/* ═════════════ Envios Pix e lotes ═════════════ */

export function TransfersAdmin({ onGo }: { onGo?: (to: OpLink) => void }) {
  const [status, setStatus] = useState("todos");
  const [page, setPage] = useState(1);
  const q = useSubAdminQuery("sub_admin_transfers_page", { _status: status, _page: page, _page_size: PAGE, _company: null }, parseTransfersPage);
  const s = q.data?.summary;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="Envios Pix e lotes" subtitle="Envios das gateways e das subcontas para chaves Pix, sozinhos ou em lote. A aprovação é da própria gateway (alçada dela); aqui a CoinPag acompanha o que sai e o que falhou." />
      <Stats items={[
        { icon: CalendarClock, tone: "warn", label: "Em aprovação", value: s ? int(s.aprovacao) : "—", note: "Esperando a alçada da gateway" },
        { icon: Layers, tone: "run", label: "Na fila e enviando", value: s ? int(s.andamento) : "—" },
        { icon: Check, tone: "ok", label: "Concluídos hoje", value: s ? brl(s.concluidosHojeValor) : "—", note: s ? `${int(s.concluidosHoje)} envios` : undefined },
        { icon: X, tone: "bad", label: "Falhas hoje", value: s ? int(s.falhasHoje) : "—", note: "O valor volta para o saldo" },
      ]} />
      <ListCard
        head={<Pills label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
          { value: "todos", label: "Todos" }, { value: "aprovacao", label: "Em aprovação", count: s?.aprovacao ?? null }, { value: "andamento", label: "Enviando", count: s?.andamento ?? null },
          { value: "concluidos", label: "Concluídos" }, { value: "falhas", label: "Falhas e cancelados" },
        ]} />}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="envios" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar os envios." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title="Nenhum envio aqui." text="Quando uma gateway enviar Pix pelo painel, pela API ou em lote, ele aparece aqui." /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Envio</th><th className="oc-h">Gateway e subconta</th><th className="oc-h">Para</th><th className="oc-n">Valor</th><th>Situação</th></tr></thead>
                  <tbody>
                    {q.data!.items.map((t) => {
                      const st = TRANSFER_STATUS[t.status] ?? { label: t.status, tone: "neutral" as OpTone };
                      return (
                        <tr key={t.id}>
                          <td><div className="sa-two"><b>{t.ref ?? "Envio"}</b><small>{when(t.createdAt)}{t.batch ? `, lote ${t.batch}` : t.origin === "api" ? ", pela API" : ""}</small></div></td>
                          <td className="oc-h"><div className="sa-two"><GatewayLink c={t.company} onGo={onGo} /><small>{t.subconta ? `${t.subconta.name} (${t.subconta.id})` : "Conta principal"}</small></div></td>
                          <td className="oc-h"><div className="sa-two"><b>{t.recipient ?? t.key ?? "—"}</b><small>{t.key && t.recipient ? `${t.keyType ?? "chave"} ${t.key}` : t.e2e ? `E2E ${t.e2e.slice(0, 10)}…` : ""}</small></div></td>
                          <td className="oc-n"><div className="sa-two sa-two--end"><b>{brl(t.amount)}</b><small>{t.fee > 0 ? `tarifa ${brl(t.fee)}` : ""}</small></div></td>
                          <td><div className="sa-two"><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip><small>{t.failure ?? (t.status === "aguardando_aprovacao" ? `${t.approvals.done} de ${t.approvals.required} aprovações` : "")}</small></div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
      </ListCard>
      {q.data && q.data.batches.length > 0 && (
        <ListCard head={<div className="oc-hd"><h3>Lotes recentes</h3><p>Os 20 últimos de todas as gateways</p></div>}>
          <table data-table="wide">
            <thead><tr><th>Lote</th><th className="oc-h">Gateway</th><th className="oc-h">Linhas</th><th className="oc-n">Total</th><th>Situação</th></tr></thead>
            <tbody>
              {q.data.batches.map((b) => {
                const st = BATCH_STATUS[b.status] ?? { label: b.status, tone: "neutral" as OpTone };
                return (
                  <tr key={b.id}>
                    <td><div className="sa-two"><b>{b.ref ?? "Lote"}</b><small>{b.fileName ?? ""}{b.fileName ? ", " : ""}{when(b.createdAt)}</small></div></td>
                    <td className="oc-h">{b.company}</td>
                    <td className="oc-h">{int(b.valid)} válidas{b.invalid ? `, ${int(b.invalid)} inválidas` : ""}</td>
                    <td className="oc-n"><b className="oc-val">{brl(b.total)}</b></td>
                    <td><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ListCard>
      )}
    </CnRoot>
  );
}

/* ═════════════ Limites, prazo e reserva por gateway ═════════════ */

const lim = (v: number | null) => (v === null ? "Sem limite definido" : brl(v));

export function LimitsAdmin({ onGo }: { onGo?: (to: OpLink) => void }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Company | null>(null);
  const q = useSubAdminQuery("sub_admin_companies_page", { _status: "ativa", _search: search.trim() || null, _page: page, _page_size: PAGE }, parseCompaniesPage);
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="Limites, prazo e reserva" subtitle="O que cada gateway ativa pode enviar por Pix, por dia e à noite, e em quanto tempo o que ela recebe fica disponível (D+N e reserva). Mudar vale para o que acontecer depois." />
      <ListCard
        head={<SearchInput label="Buscar gateway" placeholder="Razão social, e-mail, conta ou CNPJ" size="sm" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sa-search" />}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="gateways" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar as gateways." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title="Nenhuma gateway ativa." text="Os limites aparecem quando uma gateway for aprovada no KYB." /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Gateway</th><th className="oc-n oc-h">Por envio</th><th className="oc-n oc-h">Por dia</th><th className="oc-n oc-h">À noite</th><th className="oc-h">Liquidação</th><th aria-label="Ações" /></tr></thead>
                  <tbody>
                    {q.data!.items.map((c) => (
                      <tr key={c.id}>
                        <td><div className="sa-two"><GatewayLink c={{ name: c.tradeName || c.legalName, ownerId: c.ownerId }} onGo={onGo} /><small>{c.cnpj ?? ""}{c.account ? `, conta ${c.account}` : ""}</small></div></td>
                        <td className="oc-n oc-h">{lim(c.rules.perTx)}</td>
                        <td className="oc-n oc-h">{lim(c.rules.daily)}</td>
                        <td className="oc-n oc-h">{lim(c.rules.nightly)}</td>
                        <td className="oc-h">{rulesLine(c.rules)}</td>
                        <td><Button size="sm" variant="secondary" icon={<Gauge />} onClick={() => setEdit(c)}>Ajustar</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
      </ListCard>
      <RulesDialog company={edit} onClose={() => setEdit(null)} />
    </CnRoot>
  );
}

export const rulesLine = (r: CompanyRules) => `${r.settlementDays === 0 ? "Na hora (D+0)" : `D+${r.settlementDays}`}${r.reservePct > 0 ? `, reserva de ${r.reservePct.toLocaleString("pt-BR")}% por ${r.reserveDays} dias` : ", sem reserva"}`;

const parseMoney = (s: string): number | null | "erro" => {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : "erro";
};
const moneyText = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Ajustar limites, D+N e reserva de uma gateway (também aberto pela ficha). */
export function RulesDialog({ company, onClose }: { company: Pick<Company, "id" | "legalName" | "tradeName" | "rules"> | null; onClose: () => void }) {
  const act = useSubAdminActions();
  const { run, dialogs } = useStaffAction();
  const [f, setF] = useState<Record<string, string>>({});
  const [key, setKey] = useState<string | null>(null);
  if (company && key !== company.id) {
    setKey(company.id);
    setF({ perTx: moneyText(company.rules.perTx), daily: moneyText(company.rules.daily), nightly: moneyText(company.rules.nightly), days: String(company.rules.settlementDays), pct: String(company.rules.reservePct).replace(".", ","), rdays: String(company.rules.reserveDays) });
  }
  if (!company && key) setKey(null);
  const perTx = parseMoney(f.perTx ?? ""), daily = parseMoney(f.daily ?? ""), nightly = parseMoney(f.nightly ?? "");
  const days = Number(f.days), pct = Number((f.pct ?? "").replace(",", ".")), rdays = Number(f.rdays);
  const err = {
    perTx: perTx === "erro" ? "Valor maior que zero, ou em branco para não ter limite." : typeof perTx === "number" && typeof daily === "number" && perTx > daily ? "Não pode passar do limite do dia." : undefined,
    daily: daily === "erro" ? "Valor maior que zero, ou em branco para não ter limite." : undefined,
    nightly: nightly === "erro" ? "Valor maior que zero, ou em branco para não ter limite." : undefined,
    days: !Number.isInteger(days) || days < 0 || days > 60 ? "De 0 a 60 dias." : undefined,
    pct: !Number.isFinite(pct) || pct < 0 || pct > 50 ? "De 0 a 50%." : undefined,
    rdays: !Number.isInteger(rdays) || rdays < 0 || rdays > 180 ? "De 0 a 180 dias." : undefined,
  };
  const ok = Object.values(err).every((e) => !e);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !ok) return;
    const name = company.tradeName || company.legalName;
    void run({ title: `Mudar as regras de ${name}?`, description: "Limites valem para os próximos envios; prazo e reserva para os próximos Pix recebidos. A gateway vê as regras novas.", confirmLabel: "Salvar regras",
      presets: ["Revisão de risco", "Pedido de aumento aprovado", "Condição do contrato"], confirmText: `Salvar as regras de ${name}.`, ok: "Regras salvas.",
      action: async (r) => { await act.setRules(company.id, { limit_per_tx_cents: toCents(perTx as number | null), limit_daily_cents: toCents(daily as number | null), limit_nightly_cents: toCents(nightly as number | null), settlement_days: days, reserve_pct: pct, reserve_days: rdays }, r); onClose(); } });
  };
  const fld = (k: string, label: string, hint: string, money = true) => (
    <Field label={label} hint={hint} error={err[k as keyof typeof err]}>
      {(c) => <Input {...c} inputMode="decimal" value={f[k] ?? ""} {...(money ? { prefix: "R$" } : {})} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))} />}
    </Field>
  );
  return (
    <>
      <Dialog open={Boolean(company)} onOpenChange={(o) => { if (!o) onClose(); }} size="lg" title="Limites, prazo e reserva" description={company ? company.tradeName || company.legalName : undefined} onSubmit={save}
        footer={<><Button variant="ghost" type="button" onClick={onClose}>Cancelar</Button><Button variant="primary" type="submit" disabled={!ok}>Continuar</Button></>}>
        <div className="sa-form">
          <h3 className="sa-h3">Envios Pix</h3>
          <div className="sa-cols sa-cols--3">{fld("perTx", "Por envio", "Em branco = sem limite")}{fld("daily", "Por dia", "Soma dos envios do dia (São Paulo)")}{fld("nightly", "À noite", "Das 20h às 6h; a gateway pode usar menos")}</div>
          <h3 className="sa-h3">Liquidação do que ela recebe</h3>
          <div className="sa-cols sa-cols--3">{fld("days", "Prazo D+N", "Dias até cair no disponível", false)}{fld("pct", "Reserva (%)", "Parte de cada Pix que fica presa", false)}{fld("rdays", "Dias da reserva", "Quando a reserva é solta", false)}</div>
        </div>
      </Dialog>
      {dialogs}
    </>
  );
}

/* ═════════════ Conciliação com a instituição parceira ═════════════ */

export function ReconAdmin() {
  const q = useSubAdminQuery("sub_admin_reconciliations", { _days: 30 }, parseRecon);
  const d = q.data;
  const last = d?.days[0] ?? null;
  const n = d?.now;
  const expectedNow = n ? Math.round((n.clients + n.subFees + n.unidentified - n.transfersInFlight) * 100) / 100 : 0;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="Conciliação com a parceira" subtitle="Uma vez por dia o saldo da conta na instituição parceira é comparado com o que a Sub deve: a soma das caixinhas das gateways, as tarifas da Sub e o Pix sem dono, menos os envios que a parceira já aceitou." />
      {q.isError ? <ErrorState title="Não foi possível carregar a conciliação." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : !d ? <Loading /> : <>
          <Stats items={[
            { icon: Landmark, tone: last ? tone(RECON_STATUS[last.status].tone) : "neutral", label: "Última conferência", value: last ? RECON_STATUS[last.status].label : "Nenhuma ainda", note: last ? `${day(last.day)}, ${when(last.checkedAt)}` : "Roda uma vez por dia" },
            { icon: Wallet, tone: "neutral", label: "Saldo na parceira", value: last?.partnerTotal != null ? brl(last.partnerTotal) : "—", note: last?.partnerTotal != null ? `${brl(last.partnerBlocked ?? 0)} bloqueados lá` : "Sem leitura da parceira" },
            { icon: Building2, tone: "or", label: "O que a Sub deve agora", value: brl(expectedNow), note: `${brl(n!.clients)} das gateways` },
            { icon: TriangleAlert, tone: !last || !last.diff ? "ok" : last.status === "com_pendencias" ? "warn" : "bad", label: "Diferença", value: last?.diff != null ? brl(last.diff) : "—", note: n!.ledgerMismatches > 0 ? `${int(n!.ledgerMismatches)} caixinhas não batem com o razão` : "O razão fecha em todas as caixinhas" },
          ]} />
          <section className="cn-card oc-pad sa-buckets" aria-label="Agora">
            <div className="oc-hd"><h3>Agora</h3><p>Números do razão neste momento, sem esperar a conferência do dia</p></div>
            <dl>
              <div><dt>Caixinhas das gateways</dt><dd>{brl(n!.clients)}</dd></div>
              <div><dt>Tarifas da Sub</dt><dd>{brl(n!.subFees)}</dd></div>
              <div><dt>Pix sem dono</dt><dd>{brl(n!.unidentified)}</dd></div>
              <div><dt>Envios em andamento</dt><dd>{brl(n!.transfersInFlight)}</dd></div>
              <div><dt>Devoluções em andamento</dt><dd>{brl(n!.refundsInFlight)}</dd></div>
              <div><dt>Avisos da parceira na fila</dt><dd>{int(n!.pendingEvents)}</dd></div>
            </dl>
            <p className="sa-muted">{d.account
              ? `Conta na parceira ${d.account.status}${d.account.pixKey ? `, chave ${d.account.pixKey}` : ""}. Webhook ${d.account.webhookAt ? `cadastrado em ${day(d.account.webhookAt)}` : "ainda não cadastrado"}${d.account.lastError ? `. Último erro: ${d.account.lastError}` : ""}.`
              : "A conta na instituição parceira ainda não foi configurada: a conferência do dia faz só a parte interna (o razão contra as caixinhas)."}</p>
          </section>
          <ListCard head={<div className="oc-hd"><h3>Dias conferidos</h3><p>Últimos 30 dias</p></div>}>
            {d.days.length === 0 ? <div className="sa-pad"><EmptyState title="Nenhum dia conferido ainda." text="A conferência roda uma vez por dia; o primeiro dia aparece aqui depois da primeira rodada." /></div> : (
              <table data-table="wide">
                <thead><tr><th>Dia</th><th className="oc-n">Na parceira</th><th className="oc-n oc-h">A Sub deve</th><th className="oc-n">Diferença</th><th>Situação</th></tr></thead>
                <tbody>
                  {d.days.map((r) => {
                    const st = RECON_STATUS[r.status];
                    return (
                      <tr key={r.id}>
                        <td><div className="sa-two"><b>{day(r.day)}</b><small>{r.checks > 1 ? `${r.checks} conferências, última ${when(r.checkedAt)}` : when(r.checkedAt)}</small></div></td>
                        <td className="oc-n">{r.partnerTotal != null ? brl(r.partnerTotal) : "—"}</td>
                        <td className="oc-n oc-h">{brl(r.expected)}</td>
                        <td className="oc-n"><b className="oc-val">{r.diff != null ? brl(r.diff) : "—"}</b></td>
                        <td><div className="sa-two"><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip>{r.note && <small title={r.note}>{r.note}</small>}</div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </ListCard>
        </>}
    </CnRoot>
  );
}

/* ═════════════ Logs de API ═════════════ */

const httpTone = (s: number): OpTone => (s >= 500 ? "bad" : s >= 400 ? "warn" : "ok");

export function ApiLogsAdmin({ onGo }: { onGo?: (to: OpLink) => void }) {
  const [env, setEnv] = useState("producao");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useSubAdminQuery("sub_admin_api_logs_page", { _env: env, _status: status, _search: search.trim() || null, _company: null, _page: page, _page_size: PAGE }, parseApiLogs);
  const s = q.data?.summary;
  const c = q.data?.counts;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="Logs de API" subtitle="Cada chamada das gateways à API da Sub nos últimos 30 dias: rota, código de resposta, tempo, IP e a credencial usada. Os corpos ficam guardados mascarados e não aparecem aqui." />
      <Stats items={[
        { icon: Activity, tone: "or", label: "Chamadas em 24 h", value: s ? int(s.last24h) : "—", note: s ? `${int(s.companies24h)} ${s.companies24h === 1 ? "gateway" : "gateways"}` : undefined },
        { icon: Timer, tone: "neutral", label: "Tempo p95 em 24 h", value: s?.p95 != null ? `${int(s.p95)} ms` : "—" },
        { icon: TriangleAlert, tone: "warn", label: "Erros em 24 h", value: s ? int(s.errors24h) : "—", note: s ? `${int(s.c5_24h)} do servidor (5xx)` : undefined },
        { icon: Lock, tone: "bad", label: "IP não liberado em 24 h", value: s ? int(s.ipBlocked24h) : "—", note: "Chamadas recusadas pela lista de IPs" },
      ]} />
      <ListCard
        head={<>
          <Pills label="Ambiente" value={env} onChange={(v) => { setEnv(v); setPage(1); }} items={[{ value: "producao", label: "Produção" }, { value: "teste", label: "Teste" }, { value: "todos", label: "Os dois" }]} />
          <Pills label="Resposta" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
            { value: "all", label: "Todas", count: c?.all ?? null }, { value: "ok", label: "Deram certo", count: c?.ok ?? null }, { value: "4xx", label: "Recusadas (4xx)", count: c?.c4 ?? null }, { value: "5xx", label: "Erro nosso (5xx)", count: c?.c5 ?? null },
          ]} />
          <SearchInput label="Buscar chamada" placeholder="Rota, gateway, request id, erro ou IP" size="sm" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sa-search" />
        </>}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="chamadas" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar os logs." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title="Nenhuma chamada aqui." text={search ? "Confira o que foi digitado." : "Quando uma gateway chamar a API com uma credencial, a chamada aparece aqui."} /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Chamada</th><th className="oc-h">Gateway e credencial</th><th className="oc-n oc-h">Tempo</th><th className="oc-h">IP</th><th>Resposta</th></tr></thead>
                  <tbody>
                    {q.data!.items.map((l) => (
                      <tr key={l.id}>
                        <td><div className="sa-two"><b>{l.method} {l.route}</b><small>{when(l.at)}, {l.requestId}{env === "todos" ? `, ${l.env === "teste" ? "teste" : "produção"}` : ""}</small></div></td>
                        <td className="oc-h"><div className="sa-two"><GatewayLink c={l.company} onGo={onGo} /><small>{l.credential.name ?? "Sem credencial"}{l.credential.prefix ? `, ${l.credential.prefix}…` : ""}</small></div></td>
                        <td className="oc-n oc-h">{l.latency != null ? `${int(l.latency)} ms` : "—"}</td>
                        <td className="oc-h">{l.ip ?? "—"}</td>
                        <td><div className="sa-two"><StatusChip tone={tone(httpTone(l.status))}>{l.status}</StatusChip>{l.error && <small>{l.error.replace(/_/g, " ")}</small>}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
      </ListCard>
    </CnRoot>
  );
}

/* ═════════════ Transações Pix (cobranças) ═════════════ */

const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const short = (v: string | null, n = 10) => (v && v.length > n + 6 ? `${v.slice(0, n)}…${v.slice(-4)}` : v ?? "");

export function PixAdmin({ dateRange, onGo }: { dateRange: { from: Date; to: Date }; onGo?: (to: OpLink) => void }) {
  const [status, setStatus] = useState("todas");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const from = new Date(dateRange.from); from.setHours(0, 0, 0, 0);
  const to = endOfDay(dateRange.to);
  const q = useSubAdminQuery("sub_admin_pix_page", { _from: from.toISOString(), _to: to.toISOString(), _status: status, _search: search.trim() || null, _company: null, _page: page, _page_size: PAGE }, parsePixPage);
  const s = q.data?.summary;
  return (
    <CnRoot area="admin" className="sa">
      <AdminPageHeader title="Transações Pix" subtitle="As cobranças Pix de todas as gateways no período escolhido no topo, com a gateway, a subconta, o txid e o E2E de cada uma. Busque pelo código da cobrança, txid, E2E ou ID externo." />
      <Stats items={[
        { icon: Check, tone: "ok", label: "Recebido", value: s ? brl(s.pagasValor) : "—", note: s ? `${int(s.pagas)} ${s.pagas === 1 ? "cobrança paga" : "cobranças pagas"}, ${int(s.gateways)} ${s.gateways === 1 ? "gateway" : "gateways"}` : undefined },
        { icon: Wallet, tone: "or", label: "Tarifas da Sub", value: s ? brl(s.tarifas) : "—", note: "Das cobranças do período" },
        { icon: CalendarClock, tone: "warn", label: "Aguardando pagamento", value: s ? int(s.abertas) : "—", note: s ? `${int(s.semPagamento)} expiraram ou foram canceladas` : undefined },
        { icon: TriangleAlert, tone: s && s.semDono > 0 ? "bad" : "neutral", label: "Pix sem dono", value: s ? int(s.semDono) : "—", note: s ? (s.semDono > 0 ? `${brl(s.semDonoValor)} esperando a equipe` : "Todo Pix recebido achou a cobrança") : undefined },
      ]} />
      <ListCard
        head={<>
          <Pills label="Situação" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[
            { value: "todas", label: "Todas", count: s?.total ?? null }, { value: "pagas", label: "Pagas", count: s?.pagas ?? null }, { value: "abertas", label: "Aguardando", count: s?.abertas ?? null },
            { value: "devolvidas", label: "Devolvidas", count: s?.devolvidas ?? null }, { value: "sem_pagamento", label: "Sem pagamento", count: s?.semPagamento ?? null },
          ]} />
          <SearchInput label="Buscar cobrança" placeholder="cob_…, txid, E2E, ID externo, gateway ou pagador" size="sm" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sa-search" />
        </>}
        footer={q.data && q.data.total > PAGE ? <Pagination page={page} pageSize={PAGE} total={q.data.total} onPageChange={setPage} noun="cobranças" busy={q.isFetching} /> : undefined}>
        {q.isError ? <div className="sa-pad"><ErrorState title="Não foi possível carregar as transações." text={friendlyError(q.error)} onRetry={() => void q.refetch()} retrying={q.isFetching} /></div>
          : q.isPending ? <Loading />
            : q.data!.items.length === 0 ? <div className="sa-pad"><EmptyState title="Nenhuma cobrança aqui." text={search ? "Confira o que foi digitado." : "Neste período nenhuma gateway gerou cobrança Pix em produção."} /></div>
              : (
                <table data-table="wide">
                  <thead><tr><th>Cobrança</th><th className="oc-h">Gateway e subconta</th><th className="oc-h">Pagador</th><th className="oc-h">Chave e E2E</th><th className="oc-n">Valor</th><th>Situação</th></tr></thead>
                  <tbody>
                    {q.data!.items.map((c) => {
                      const st = CHARGE_STATUS[c.status] ?? { label: c.status, tone: "neutral" as OpTone };
                      return (
                        <tr key={c.id}>
                          <td><div className="sa-two"><b>{c.ref}</b><small>{when(c.createdAt)}{c.origin === "api" ? ", pela API" : ", pelo painel"}{c.externalId ? `, ${c.externalId}` : ""}</small></div></td>
                          <td className="oc-h"><div className="sa-two"><GatewayLink c={c.company} onGo={onGo} /><small>{c.subconta ? `${c.subconta.name} (${c.subconta.id})` : "Conta principal"}{c.split ? ", com split" : ""}</small></div></td>
                          <td className="oc-h"><div className="sa-two"><b>{c.payer ?? "—"}</b><small>{[c.payerDoc, c.payerBank].filter(Boolean).join(", ")}</small></div></td>
                          <td className="oc-h"><div className="sa-two"><b title={c.txid ?? undefined}>txid {short(c.txid)}</b><small title={c.e2e ?? undefined}>{c.e2e ? `E2E ${short(c.e2e)}` : "Sem E2E (não pago)"}</small></div></td>
                          <td className="oc-n"><div className="sa-two sa-two--end"><b>{brl(c.amount)}</b><small>{c.refunded > 0 ? `${brl(c.refunded)} devolvidos` : c.fee > 0 ? `tarifa ${brl(c.fee)}` : ""}</small></div></td>
                          <td><StatusChip tone={tone(st.tone)}>{st.label}</StatusChip></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
      </ListCard>
    </CnRoot>
  );
}

export { COMPANY_STATUS };
