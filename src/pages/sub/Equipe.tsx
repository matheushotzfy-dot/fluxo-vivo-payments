/**
 * Equipe e permissões (`/equipe`, docs/sub/especificacao.md §15): pessoas da empresa, papéis, alçada de aprovação,
 * 2FA, último acesso, convites e desativação. Site real: `useTeam.ts` (membros e convites da empresa no servidor,
 * cada mudança com senha recente e auditoria). Vitrine: dados de exemplo, mudanças só na tela. Regras em `teamModel.ts`.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Info, KeyRound, Mail, MoreHorizontal, RotateCw, Send, ShieldAlert, UserCheck, UserPlus, UserX, UsersRound, X } from "lucide-react";
import {
  Avatar, Button, Card, CardHead, ChoiceCard, CnRoot, DataTable, Dialog, Field, FilterBar, Grid, IconButton, Initials, Input, Note, Notice, PageHeader, SearchInput, Select, StatusChip, Who, type Column,
} from "@/components/kit";
import { Pills } from "@/components/integrations/devParts";
import { Seo } from "@/components/Seo";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { TeamMember, TeamRole } from "@/features/sub/ops/opsTypes";
import { ROLES, ROLE_ORDER, canDeactivate, inviteErrors, inviteLeft, type InviteErrors } from "@/features/sub/ops/teamModel";
import { fmtAgo, fmtDateTime, parseMoney } from "@/features/sub/ops/opsFormat";
import { KeyRows, PanelBlock, SidePanel } from "@/features/sub/ops/SidePanel";
import { NotYet, St } from "@/features/sub/ops/OpsParts";
import { SUB_REAL, subErrorMessage } from "@/features/sub/data/subRpc";
import { cancelInvite, inviteLink, inviteMember, renewInvite, setMemberActive, updateMember, useInvalidateTeam, useTeam } from "@/features/sub/data/useTeam";
import { CopyField, ErrorState } from "@/components/kit";
import "@/features/sub/ops/ops.css";
import "./equipe.css";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const displayName = (m: TeamMember) => m.name || m.email.split("@")[0]!;
type View = "todos" | "dinheiro" | "tfa";
/** O que cada papel pode, em linhas de sim ou não (painel do convite). */
const CAN_ROWS: Array<[string, (r: TeamRole) => boolean]> = [
  ["Ver saldo, extrato e relatórios", (r) => r !== "dev"],
  ["Criar transferências e lotes", (r) => r === "admin" || r === "financeiro" || r === "operador"],
  ["Devolver um Pix recebido", (r) => r === "admin" || r === "financeiro"],
  ["Aprovar envios na sua alçada", (r) => ROLES[r].approves],
  ["Ver chaves de API e webhooks", (r) => r === "admin" || r === "dev"],
  ["Mudar equipe e alçadas", (r) => r === "admin"],
];
const SHORT: Record<TeamRole, string> = { admin: "Tudo, menos remover o dono", financeiro: "Envios, lotes e devoluções", operador: "Cobranças, subcontas e MED", dev: "API, webhooks e logs", leitura: "Só consulta" };

export default function Equipe() {
  const { data, loading } = useOpsShowcase();
  const [localTeam, setTeam] = useState<TeamMember[] | null>(null);
  useEffect(() => { if (data && !localTeam) setTeam(data.team.members); }, [data, localTeam]);
  const server = useTeam();
  const invalidate = useInvalidateTeam();
  const team = SUB_REAL ? server.data?.members ?? null : localTeam;
  const canManage = SUB_REAL ? !!server.data?.canManage : true;
  /** Site real: grava no servidor e relê; vitrine: muda só na tela. */
  const run = async (real: () => Promise<unknown>, local: () => void, msg: string) => {
    if (!SUB_REAL) { local(); toast.success(msg); return; }
    try { await real(); await invalidate(); toast.success(msg); } catch (e) { toast.error(subErrorMessage(e)); }
  };
  const [openId, setOpenId] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [view, setView] = useState<View>("todos");
  const [q, setQ] = useState("");
  const [showRoles, setShowRoles] = useState(false);
  const sensitive = useSensitiveConfirm("Confirme sua senha");

  const list = team ?? [];
  const active = list.filter((m) => m.status === "ativo");
  const invites = list.filter((m) => m.status === "convidado");
  const tfa = active.filter((m) => m.twoFactor).length;
  const open = list.find((m) => m.id === openId) ?? null;
  const rows = useMemo(() => [...list].sort((a, b) => ["ativo", "convidado", "desativado"].indexOf(a.status) - ["ativo", "convidado", "desativado"].indexOf(b.status)), [list]);
  const update = (id: string, patch: Partial<TeamMember>) => setTeam((l) => (l ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)));

  if (SUB_REAL && server.isError && !server.data) {
    return (
      <CnRoot area="seller">
        <Seo title="Equipe e permissões | CoinPag Sub" description="Quem acessa e o que pode fazer." path="/equipe" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Equipe e permissões" subtitle="Várias pessoas da sua empresa no mesmo painel, cada uma só com o que precisa." />
          <Card><ErrorState title="Não conseguimos carregar a equipe" text={subErrorMessage(server.error)} onRetry={() => void server.refetch()} /></Card>
        </main>
      </CnRoot>
    );
  }

  if (!SUB_REAL && !data && !loading) {
    return (
      <CnRoot area="seller">
        <Seo title="Equipe e permissões | CoinPag Sub" description="Quem acessa e o que pode fazer." path="/equipe" noindex />
        <main className="cn-page op-page">
          <PageHeader className="cn-rise" title="Equipe e permissões" subtitle="Várias pessoas da sua empresa no mesmo painel, cada uma só com o que precisa." />
          <NotYet icon={<UsersRound />} lead="Hoje cada conta é de uma pessoa só. A equipe da empresa, com papéis e aprovação em duas etapas, ainda não existe no servidor."
            points={["Convite por e-mail, válido por 72 horas", "Papéis: Administrador, Financeiro, Operador, Desenvolvedor e Leitura", "Alçada: valor acima do qual um envio precisa de segunda aprovação", "2FA obrigatório e registro de quem fez o quê"]}
            now={[{ label: "Segurança da sua conta", to: "/perfil?tab=seguranca" }]} />
        </main>
      </CnRoot>
    );
  }

  const ownerTfa = active.some((m) => m.owner && m.twoFactor);
  const moneyRoles = (m: TeamMember) => ROLES[m.role].approves || m.role === "financeiro" || m.role === "operador";
  const people = rows.filter((m) => m.status !== "convidado");
  const viewCounts = { todos: people.length, dinheiro: people.filter((m) => m.status === "ativo" && moneyRoles(m)).length, tfa: active.filter((m) => !m.twoFactor).length };
  const term = q.trim().toLowerCase();
  const shownPeople = people.filter((m) => (view === "todos" || (view === "dinheiro" ? m.status === "ativo" && moneyRoles(m) : m.status === "ativo" && !m.twoFactor))
    && (!term || m.name.toLowerCase().includes(term) || m.email.toLowerCase().includes(term)));
  const rule = SUB_REAL ? server.data?.rule ?? { one: Infinity, two: Infinity } : data?.team.rule ?? { one: 0, two: 0 };

  const columns: Column<TeamMember>[] = [
    { key: "who", header: "Pessoa", primary: true, cell: (m) => (
      <Who lead={<Initials name={displayName(m)} tone={m.owner ? "or" : undefined} />} title={<>{m.name}{m.owner ? <span className="cn-mut" style={{ fontWeight: 400 }}> (dono)</span> : null}</>} sub={m.email} />
    ) },
    { key: "role", header: "Papel", cell: (m) => m.owner ? <StatusChip tone="or" plain>Dono</StatusChip> : <StatusChip plain>{ROLES[m.role].label}</StatusChip> },
    { key: "limit", header: "Aprova sozinha", cell: (m) => (
      <span className="eq-two"><b>{m.owner ? "Sem limite" : m.approvalLimit == null ? "Não aprova" : `Até ${brl(m.approvalLimit)}`}</b><small>{SHORT[m.role].toLowerCase()}</small></span>
    ) },
    { key: "status", header: "Situação", cell: (m) => (
      <span className="eq-two">
        <St tone={m.status === "ativo" ? "ok" : "neutral"}>{m.status === "ativo" ? "Ativo" : "Desativado"}</St>
        <small>{m.twoFactor ? "2FA ativo" : <span className="cn-tone-warn">2FA pendente</span>}{m.lastAccess ? `, ${fmtAgo(m.lastAccess)}` : ""}</small>
      </span>
    ) },
    { key: "act", header: <span className="cn-sr">Ações</span>, align: "end", cell: (m) => <IconButton label={`Abrir ${displayName(m)}`} size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpenId(m.id); }}><MoreHorizontal aria-hidden /></IconButton> },
  ];

  return (
    <CnRoot area="seller">
      <Seo title="Equipe e permissões | CoinPag Sub" description="Quem acessa e o que pode fazer." path="/equipe" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Equipe e permissões" subtitle="Cada pessoa só com o que precisa, e dinheiro saindo só com a aprovação certa."
          actions={canManage ? <Button variant="primary" icon={<UserPlus aria-hidden />} onClick={() => setInviting(true)} disabled={!team}>Convidar pessoa</Button> : undefined} />

        {active.some((m) => !m.twoFactor) && (
          <Note tone="warn" icon={ShieldAlert} className="cn-rise">
            <b>2FA é obrigatório.</b> {active.filter((m) => !m.twoFactor).map((m) => m.name).join(", ")} ainda não {active.filter((m) => !m.twoFactor).length === 1 ? "ativou" : "ativaram"} a verificação em duas etapas.{SUB_REAL ? " Peça para ativar em Conta da empresa, Segurança." : " Sem ela, a pessoa só vê; não envia nem aprova."}
          </Note>
        )}

        <Grid cols="main" className="cn-rise">
          <Card aria-label="Pessoas" className="eq-card">
            <FilterBar search={<SearchInput label="Buscar pessoa" placeholder="Nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} />}>
              <Pills<View> label="Filtrar pessoas" value={view} onChange={setView} items={[
                { value: "todos", label: "Todos", count: viewCounts.todos },
                { value: "dinheiro", label: "Podem mover dinheiro", count: viewCounts.dinheiro },
                { value: "tfa", label: "2FA pendente", count: viewCounts.tfa },
              ]} />
            </FilterBar>
            <DataTable className="eq-tbl" caption="Pessoas da equipe" columns={columns} rows={shownPeople} rowKey={(m) => m.id} loading={!team} skeletonRows={6} onRowClick={(m) => setOpenId(m.id)} selectedKey={openId}
              mobileRow={(m) => ({ lead: <Initials name={displayName(m)} tone={m.owner ? "or" : undefined} />, title: m.name, sub: `${m.owner ? "Dono" : ROLES[m.role].label}, ${m.owner ? "sem limite" : m.approvalLimit == null ? "não aprova" : `aprova até ${brl(m.approvalLimit)}`}`,
                value: <St tone={m.status === "ativo" ? (m.twoFactor ? "ok" : "warn") : "neutral"}>{m.status !== "ativo" ? "Desativado" : m.twoFactor ? "Ativo" : "2FA pendente"}</St> })}
              empty={people.length === 0
                ? { title: "Só você por aqui", text: "Convide sua equipe para dividir o trabalho e ligar a aprovação dupla.", actions: <Button variant="primary" icon={<UserPlus />} onClick={() => setInviting(true)}>Convidar pessoa</Button> }
                : { title: "Ninguém com esse filtro", text: "Troque o filtro ou limpe a busca." }} />
            <div className="cn-card-foot">
              <span>{people.length} {people.length === 1 ? "pessoa" : "pessoas"}{ownerTfa ? ", sempre pelo menos 1 dono com 2FA ativo" : ""}</span>
              <button type="button" className="cn-link" onClick={() => setShowRoles((v) => !v)}>{showRoles ? "Esconder os papéis" : "Ver o que cada papel pode"}</button>
            </div>
          </Card>

          <aside className="eq-side" aria-label="Regras e convites">
            <Card aria-label="Aprovação de envios">
              <CardHead title="Aprovação de envios" description="Vale para transferências e lotes" />
              <div className="cn-card-body">
                {!Number.isFinite(rule.one) && !Number.isFinite(rule.two) ? (
                  <p className="cn-small cn-mut">A empresa ainda não tem regra de aprovação: os envios não pedem aprovação de outra pessoa.</p>
                ) : (
                <ol className="eq-rule">
                  <li><b>0</b><span><strong>Até {brl(rule.one)}</strong><small>Sai direto, sem aprovação</small></span></li>
                  <li><b>1</b><span><strong>Acima de {brl(rule.one)}</strong><small>Precisa de 1 aprovador</small></span></li>
                  {Number.isFinite(rule.two) && <li><b>2</b><span><strong>Acima de {brl(rule.two)}</strong><small>Precisa de 2 aprovadores</small></span></li>}
                </ol>
                )}
                <Note icon={Info}>Quem cria o envio nunca aprova o próprio envio.</Note>
              </div>
            </Card>
            <Card aria-label="Convites pendentes">
              <CardHead title="Convites pendentes" description="Cada convite vale 72 horas" />
              <div className="cn-card-body">
                {invites.length === 0 ? <p className="cn-small cn-mut">Nenhum convite aberto.</p> : invites.map((m) => (
                  <div key={m.id} className="eq-inv">
                    <span className="cn-av" data-shape="sq" aria-hidden><Mail /></span>
                    <span className="eq-two min-w-0 flex-1"><b className="truncate">{m.email}</b><small>{ROLES[m.role].label}, {inviteLeft(m.expiresAt).toLowerCase()}</small></span>
                    <Button size="sm" onClick={() => setOpenId(m.id)}>Abrir</Button>
                  </div>
                ))}
              </div>
            </Card>
          </aside>
        </Grid>

        {showRoles && (
          <Card className="cn-rise" aria-label="Papéis">
            <CardHead title="O que cada papel pode" description="O papel define o que a pessoa vê e faz. A alçada define até quanto ela aprova." />
            <div className="eq-matrix" role="table" aria-label="Permissões por papel">
              <div role="row" className="eq-mx-h"><span role="columnheader" /> {ROLE_ORDER.map((r) => <span role="columnheader" key={r}>{ROLES[r].label}</span>)}</div>
              {CAN_ROWS.map(([label, fn]) => (
                <div role="row" key={label}><span role="rowheader">{label}</span>{ROLE_ORDER.map((r) => <span role="cell" key={r} data-on={fn(r) || undefined}>{fn(r) ? <Check aria-label="Pode" /> : <X aria-label="Não pode" />}</span>)}</div>
              ))}
            </div>
          </Card>
        )}
      </main>

      <MemberPanel m={open} team={list} canManage={canManage} onClose={() => setOpenId(null)}
        onChange={(m, patch, desc, msg) => sensitive.confirm(desc, () => run(async () => {
          if (m.status === "convidado") return renewInvite(m.id);
          if (patch.status === "desativado") return setMemberActive(m.id, false);
          if (patch.status === "ativo") return setMemberActive(m.id, true);
          return updateMember(m.id, patch.role ?? m.role, patch.approvalLimit === undefined ? m.approvalLimit : patch.approvalLimit);
        }, () => update(m.id, patch), msg))}
        onRemove={(m) => sensitive.confirm(`Cancelar o convite de ${m.email}.`, () => run(() => cancelInvite(m.id), () => { setTeam((l) => (l ?? []).filter((x) => x.id !== m.id)); }, "Convite cancelado.").then(() => setOpenId(null)))} />
      <InviteDialog open={inviting} onOpenChange={setInviting} team={list}
        onInvite={(m) => sensitive.confirm(`Convidar ${m.email} como ${ROLES[m.role].label}.`, () => run(() => inviteMember(m.email, m.role, m.approvalLimit), () => setTeam((l) => [...(l ?? []), m]),
          SUB_REAL ? `Convite criado para ${m.email}. Envie o link do convite (está no painel dele). Vale por 72 horas.` : `Convite enviado para ${m.email}. Vale por 72 horas.`).then(() => setInviting(false)))} />
      {sensitive.dialog}
    </CnRoot>
  );
}

function MemberPanel({ m: cur, team, canManage = true, onClose, onChange, onRemove }: {
  m: TeamMember | null; team: TeamMember[]; canManage?: boolean; onClose: () => void;
  onChange: (m: TeamMember, patch: Partial<TeamMember>, desc: string, msg: string) => void; onRemove: (m: TeamMember) => void;
}) {
  const [last, setLast] = useState<TeamMember | null>(cur);
  if (cur && cur !== last) setLast(cur);
  const m = cur ?? last;
  const [role, setRole] = useState<TeamRole>("leitura");
  const [raw, setRaw] = useState("");
  useEffect(() => { if (cur) { setRole(cur.role); setRaw(cur.approvalLimit == null ? "" : cur.approvalLimit.toLocaleString("pt-BR", { minimumFractionDigits: 2 })); } }, [cur]);
  if (!m) return null;
  const blocked = canDeactivate(m, team);
  const limit = parseMoney(raw);
  const changed = role !== m.role || (ROLES[role].approves && limit !== m.approvalLimit);
  const limitErr = ROLES[role].approves && (limit == null || limit < 0) ? "Informe a alçada (pode ser R$ 0,00)." : null;

  return (
    <SidePanel open={!!cur} onOpenChange={(o) => { if (!o) onClose(); }} lead={<Avatar name={displayName(m)} />} title={m.name || m.email} subtitle={m.email}
      status={<St tone={m.status === "ativo" ? "ok" : m.status === "convidado" ? "run" : "neutral"}>{m.status === "ativo" ? "Ativo" : m.status === "convidado" ? "Convidado" : "Desativado"}</St>}
      footer={!canManage ? undefined : m.status === "convidado" ? (
        <><Button size="sm" variant="ghost" onClick={() => onRemove(m)}>Cancelar convite</Button>
          <Button size="sm" icon={<RotateCw />} onClick={() => onChange(m, { invitedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString() }, `Reenviar o convite para ${m.email}.`, "Convite reenviado. Vale por mais 72 horas.")}>Reenviar convite</Button></>
      ) : m.status === "ativo" ? (
        <>{blocked ? <span className="op-foot-lead">{blocked}</span> : <Button size="sm" variant="danger-quiet" icon={<UserX />} onClick={() => onChange(m, { status: "desativado" }, `Desativar ${m.name}. A pessoa sai na hora de todos os aparelhos.`, `${m.name} desativado.`)}>Desativar</Button>}
          <Button size="sm" variant="primary" disabled={!changed || !!limitErr || m.owner} onClick={() => onChange(m, { role, approvalLimit: ROLES[role].approves ? limit : null }, `Mudar ${m.name} para ${ROLES[role].label}${ROLES[role].approves ? `, alçada de ${brl(limit ?? 0)}` : ""}. Os donos recebem um aviso por e-mail.`, "Permissões atualizadas.")}>Salvar</Button></>
      ) : (
        <Button size="sm" icon={<UserCheck />} onClick={() => onChange(m, { status: "ativo" }, `Reativar ${m.name}.`, `${m.name} reativado.`)}>Reativar</Button>
      )}>
      {m.status === "convidado" && (SUB_REAL ? (
        <Notice tone="info" title={inviteLeft(m.expiresAt)}>Criado em {fmtDateTime(m.invitedAt)}. O e-mail ainda não sai sozinho: mande este link para a pessoa. Ela cria o acesso com este e-mail e entra na equipe ao confirmar o e-mail.
          <CopyField value={inviteLink(m.email)} label="Link do convite" /></Notice>
      ) : <Notice tone="info" title={inviteLeft(m.expiresAt)}>Enviado em {fmtDateTime(m.invitedAt)}. A pessoa cria a senha e ativa o 2FA ao aceitar.</Notice>)}
      <PanelBlock title="Acesso">
        <KeyRows rows={[
          { k: "Papel", v: ROLES[m.role].label },
          { k: "Pode", v: ROLES[m.role].can },
          { k: "Alçada", v: m.owner ? "Sem limite (dono)" : m.approvalLimit == null ? "Não aprova envios" : brl(m.approvalLimit) },
          m.status !== "convidado" && { k: "2FA", v: m.twoFactor ? "Ativo" : "Pendente" },
          m.status !== "convidado" && { k: "Último acesso", v: m.lastAccess ? fmtDateTime(m.lastAccess) : "Nunca" },
        ]} />
      </PanelBlock>
      {m.status === "ativo" && !m.owner && canManage && (
        <PanelBlock title="Mudar permissões">
          <div className="op-form">
            <Field label="Papel">{(c) => <Select {...c} value={role} onValueChange={(v) => setRole(v as TeamRole)} options={ROLE_ORDER.map((r) => ({ value: r, label: ROLES[r].label, hint: ROLES[r].approves ? "aprova envios" : undefined }))} />}</Field>
            {ROLES[role].approves && (
              <Field label="Alçada de aprovação" error={limitErr} hint="Valor máximo que esta pessoa aprova sozinha.">
                {(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}
              </Field>
            )}
            {m.twoFactor && !SUB_REAL && <Button size="sm" variant="ghost" icon={<KeyRound />} onClick={() => onChange(m, { twoFactor: false }, `Pedir que ${m.name} configure o 2FA de novo no próximo acesso.`, "No próximo acesso a pessoa configura o 2FA de novo.")}>Forçar novo 2FA</Button>}
          </div>
        </PanelBlock>
      )}
    </SidePanel>
  );
}

function InviteDialog({ open, onOpenChange, team, onInvite }: { open: boolean; onOpenChange: (o: boolean) => void; team: TeamMember[]; onInvite: (m: TeamMember) => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole | "">("");
  const [raw, setRaw] = useState("");
  const [errors, setErrors] = useState<InviteErrors>({});
  useEffect(() => { if (open) { setEmail(""); setRole("financeiro"); setRaw(""); setErrors({}); } }, [open]);
  const shown: TeamRole = role || "financeiro";
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="xl" title="Convidar pessoa" description={SUB_REAL ? "Você manda o link do convite; a pessoa cria o acesso com este e-mail e entra na equipe ao confirmar o e-mail." : "Ela recebe um e-mail, cria a senha e liga o 2FA antes do primeiro acesso."}
      onSubmit={(e) => {
        e.preventDefault();
        const approvalLimit = role && ROLES[role].approves ? parseMoney(raw) : null;
        const errs = inviteErrors({ email, role, approvalLimit }, team);
        setErrors(errs);
        if (Object.keys(errs).length || !role) return;
        onInvite({ id: `tm_${Date.now()}`, name: "", email: email.trim().toLowerCase(), role, approvalLimit: ROLES[role].approves ? approvalLimit : null, twoFactor: false, lastAccess: null, status: "convidado",
          invitedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString() });
      }}
      footerLead="O convite vale 72 horas e pede a sua senha"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" variant="primary" icon={<Send aria-hidden />}>Enviar convite</Button></>}>
      <div className="eq-inv-grid">
        <div className="eq-inv-form">
          <Field label="E-mail de trabalho" error={errors.email}>{(c) => <Input {...c} type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: undefined })); }} placeholder="nome@suaempresa.com.br" />}</Field>
          <Field label="Papel" error={errors.role}>
            {() => (
              <div className="eq-roles" role="radiogroup" aria-label="Papel">
                {ROLE_ORDER.map((r) => <ChoiceCard key={r} title={ROLES[r].label} sub={SHORT[r]} checked={role === r} onSelect={() => { setRole(r); setErrors((x) => ({ ...x, role: undefined })); }} />)}
              </div>
            )}
          </Field>
          {role && ROLES[role].approves ? (
            <Field label="Pode aprovar sozinha até" error={errors.approvalLimit} hint="Acima disso, o envio pede outra aprovação. R$ 0,00 = cria envios mas não aprova.">
              {(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => { setRaw(e.target.value.replace(/[^\d.,]/g, "")); setErrors((x) => ({ ...x, approvalLimit: undefined })); }} />}
            </Field>
          ) : role ? <p className="cn-small cn-mut">{ROLES[role].label} não aprova envios.</p> : null}
        </div>
        <div className="eq-can" aria-live="polite">
          <b>O que {/^[AEIOU]/.test(ROLES[shown].label) ? "o" : "o"} {ROLES[shown].label} pode</b>
          <ul>{CAN_ROWS.map(([label, fn]) => <li key={label} data-on={fn(shown) || undefined}>{fn(shown) ? <Check aria-hidden /> : <X aria-hidden />}{label}</li>)}</ul>
          <p>{ROLES[shown].can}.</p>
        </div>
      </div>
    </Dialog>
  );
}
