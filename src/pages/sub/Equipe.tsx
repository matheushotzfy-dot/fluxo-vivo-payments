/**
 * Equipe e permissões (`/equipe`, docs/sub/especificacao.md §15): pessoas da empresa, papéis, alçada de aprovação,
 * 2FA, último acesso, convites e desativação. Ainda não existe equipe por empresa no servidor (cada conta é uma
 * pessoa): o site real mostra "Em implantação"; o vitrine mostra a tela inteira. Regras em `teamModel.ts`.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { KeyRound, MailPlus, RotateCw, ShieldCheck, UserCheck, UserX, UsersRound } from "lucide-react";
import { Avatar, Button, Card, CnRoot, DataTable, Dialog, Field, Icon, Input, MetricStrip, Money, Notice, PageHeader, Select, type Column } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { TeamMember, TeamRole } from "@/features/sub/ops/opsTypes";
import { ROLES, ROLE_ORDER, canDeactivate, inviteErrors, inviteLeft, type InviteErrors } from "@/features/sub/ops/teamModel";
import { fmtAgo, fmtDateTime, parseMoney } from "@/features/sub/ops/opsFormat";
import { KeyRows, PanelBlock, SidePanel } from "@/features/sub/ops/SidePanel";
import { NotYet, St, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const displayName = (m: TeamMember) => m.name || m.email.split("@")[0]!;

export default function Equipe() {
  const { data, loading } = useOpsShowcase();
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  useEffect(() => { if (data && !team) setTeam(data.team.members); }, [data, team]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const sensitive = useSensitiveConfirm("Confirme sua senha");

  const list = team ?? [];
  const active = list.filter((m) => m.status === "ativo");
  const invites = list.filter((m) => m.status === "convidado");
  const tfa = active.filter((m) => m.twoFactor).length;
  const open = list.find((m) => m.id === openId) ?? null;
  const rows = useMemo(() => [...list].sort((a, b) => ["ativo", "convidado", "desativado"].indexOf(a.status) - ["ativo", "convidado", "desativado"].indexOf(b.status)), [list]);
  const update = (id: string, patch: Partial<TeamMember>) => setTeam((l) => (l ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)));

  if (!data && !loading) {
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

  const columns: Column<TeamMember>[] = [
    { key: "who", header: "Pessoa", primary: true, cell: (m) => (
      <span className="op-cell-lead"><Avatar name={displayName(m)} size="sm" />
        <span><b>{m.name || "Convite enviado"}{m.owner ? <span className="op-tag" data-tone="brand" style={{ marginLeft: 6 }}>Dono</span> : null}</b><small>{m.email}</small></span></span>
    ) },
    { key: "role", header: "Papel", mobileEnd: true, cell: (m) => <span className="op-tag">{ROLES[m.role].label}</span> },
    { key: "limit", header: "Alçada", align: "end", cell: (m) => m.owner ? <span className="op-muted">Sem limite</span> : m.approvalLimit == null ? <span className="op-muted">Não aprova</span> : <Money value={m.approvalLimit} /> },
    { key: "2fa", header: "2FA", hideOnMobile: true, cell: (m) => m.status === "convidado" ? <span className="op-muted">—</span> : <St tone={m.twoFactor ? "ok" : "warn"}>{m.twoFactor ? "Ativo" : "Pendente"}</St> },
    { key: "last", header: "Último acesso", hideOnMobile: true, cell: (m) => <span className="op-muted">{m.status === "convidado" ? inviteLeft(m.expiresAt) : fmtAgo(m.lastAccess)}</span> },
    { key: "status", header: "Situação", cell: (m) => <St tone={m.status === "ativo" ? "ok" : m.status === "convidado" ? "run" : "neutral"}>{m.status === "ativo" ? "Ativo" : m.status === "convidado" ? "Convidado" : "Desativado"}</St> },
  ];

  return (
    <CnRoot area="seller">
      <Seo title="Equipe e permissões | CoinPag Sub" description="Quem acessa e o que pode fazer." path="/equipe" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" stack title="Equipe e permissões" subtitle="Cada pessoa só com o que precisa, e dinheiro saindo só com a aprovação certa."
          actions={<Button variant="primary" icon={<MailPlus />} onClick={() => setInviting(true)} disabled={!team}>Convidar pessoa</Button>} />

        {active.some((m) => !m.twoFactor) && (
          <Notice tone="warn" className="cn-rise" title="2FA é obrigatório">
            {active.filter((m) => !m.twoFactor).map((m) => m.name).join(", ")} ainda não {active.filter((m) => !m.twoFactor).length === 1 ? "ativou" : "ativaram"} a verificação em duas etapas. Sem ela, a pessoa só vê; não envia nem aprova.
          </Notice>
        )}

        <MetricStrip className="cn-rise" label="Resumo da equipe" columns={4} items={[
          { label: "Pessoas ativas", icon: <UsersRound />, tone: "blue", loading: !team, value: String(active.length), foot: ((n) => n === 0 ? "nenhuma desativada" : n === 1 ? "1 desativada" : `${n} desativadas`)(list.filter((m) => m.status === "desativado").length) },
          { label: "Convites abertos", icon: <MailPlus />, tone: "sky", loading: !team, value: String(invites.length), foot: "valem 72 horas" },
          { label: "2FA ativo", icon: <ShieldCheck />, tone: "teal", loading: !team, value: <>{tfa}<sub> de {active.length}</sub></>, foot: "obrigatório para todos" },
          { label: "Aprovação dupla", icon: <Icon name="shield" />, tone: "amber", loading: !team, value: <Money size="lg" value={data?.team.rule.two ?? 0} />, foot: `acima disso, 2 aprovações; acima de ${brl(data?.team.rule.one ?? 0)}, 1` },
        ]} />

        <Card className="cn-rise" style={rise(3)} aria-label="Pessoas">
            <div className="op-card-h"><div><h2>Pessoas</h2><p>Toque numa pessoa para mudar papel, alçada ou desativar.</p></div></div>
            <DataTable className="op-tw-team" caption="Pessoas da equipe" columns={columns} rows={rows} rowKey={(m) => m.id} loading={!team} skeletonRows={6} onRowClick={(m) => setOpenId(m.id)} selectedKey={openId}
              empty={{ title: "Só você por aqui", text: "Convide sua equipe para dividir o trabalho e ligar a aprovação dupla.", actions: <Button variant="primary" icon={<MailPlus />} onClick={() => setInviting(true)}>Convidar pessoa</Button> }} />
        </Card>
        <div className="op-grid op-grid--2">
            <Card className="cn-rise" style={rise(4)} aria-label="Papéis">
              <div className="op-card-h"><div><h2>Papéis</h2><p>O que cada papel pode fazer.</p></div></div>
              <ul className="opeq-roles">
                {ROLE_ORDER.map((r) => <li key={r}><b>{ROLES[r].label}</b><span className="op-small">{list.filter((m) => m.role === r && m.status !== "desativado").length} {list.filter((m) => m.role === r && m.status !== "desativado").length === 1 ? "pessoa" : "pessoas"}</span><p>{ROLES[r].can}</p></li>)}
              </ul>
            </Card>
            <Card className="cn-rise" style={rise(5)} aria-label="Regra de aprovação">
              <div className="op-card-h"><div><h2>Regra de aprovação</h2><p>Quem cria um envio não aprova o mesmo envio.</p></div></div>
              <div className="op-card-b opeq-rule">
                <div><span>Até {brl(data?.team.rule.one ?? 0)}</span><b className="op-strong">Sai direto</b></div>
                <div><span>Acima de {brl(data?.team.rule.one ?? 0)}</span><b className="op-strong">1 aprovação</b></div>
                <div><span>Acima de {brl(data?.team.rule.two ?? 0)}</span><b className="op-strong">2 aprovações</b></div>
              </div>
            </Card>
        </div>
      </main>

      <MemberPanel m={open} team={list} onClose={() => setOpenId(null)}
        onChange={(m, patch, desc, msg) => sensitive.confirm(desc, async () => { update(m.id, patch); toast.success(msg); })}
        onRemove={(m) => sensitive.confirm(`Cancelar o convite de ${m.email}.`, async () => { setTeam((l) => (l ?? []).filter((x) => x.id !== m.id)); setOpenId(null); toast.success("Convite cancelado."); })} />
      <InviteDialog open={inviting} onOpenChange={setInviting} team={list}
        onInvite={(m) => sensitive.confirm(`Convidar ${m.email} como ${ROLES[m.role].label}.`, async () => { setTeam((l) => [...(l ?? []), m]); setInviting(false); toast.success(`Convite enviado para ${m.email}. Vale por 72 horas.`); })} />
      {sensitive.dialog}
    </CnRoot>
  );
}

function MemberPanel({ m: cur, team, onClose, onChange, onRemove }: {
  m: TeamMember | null; team: TeamMember[]; onClose: () => void;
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
      footer={m.status === "convidado" ? (
        <><Button size="sm" variant="ghost" onClick={() => onRemove(m)}>Cancelar convite</Button>
          <Button size="sm" icon={<RotateCw />} onClick={() => onChange(m, { invitedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString() }, `Reenviar o convite para ${m.email}.`, "Convite reenviado. Vale por mais 72 horas.")}>Reenviar convite</Button></>
      ) : m.status === "ativo" ? (
        <>{blocked ? <span className="op-foot-lead">{blocked}</span> : <Button size="sm" variant="danger-quiet" icon={<UserX />} onClick={() => onChange(m, { status: "desativado" }, `Desativar ${m.name}. A pessoa sai na hora de todos os aparelhos.`, `${m.name} desativado.`)}>Desativar</Button>}
          <Button size="sm" variant="primary" disabled={!changed || !!limitErr || m.owner} onClick={() => onChange(m, { role, approvalLimit: ROLES[role].approves ? limit : null }, `Mudar ${m.name} para ${ROLES[role].label}${ROLES[role].approves ? `, alçada de ${brl(limit ?? 0)}` : ""}. Os donos recebem um aviso por e-mail.`, "Permissões atualizadas.")}>Salvar</Button></>
      ) : (
        <Button size="sm" icon={<UserCheck />} onClick={() => onChange(m, { status: "ativo" }, `Reativar ${m.name}.`, `${m.name} reativado.`)}>Reativar</Button>
      )}>
      {m.status === "convidado" && <Notice tone="info" title={inviteLeft(m.expiresAt)}>Enviado em {fmtDateTime(m.invitedAt)}. A pessoa cria a senha e ativa o 2FA ao aceitar.</Notice>}
      <PanelBlock title="Acesso">
        <KeyRows rows={[
          { k: "Papel", v: ROLES[m.role].label },
          { k: "Pode", v: ROLES[m.role].can },
          { k: "Alçada", v: m.owner ? "Sem limite (dono)" : m.approvalLimit == null ? "Não aprova envios" : brl(m.approvalLimit) },
          m.status !== "convidado" && { k: "2FA", v: m.twoFactor ? "Ativo" : "Pendente" },
          m.status !== "convidado" && { k: "Último acesso", v: m.lastAccess ? fmtDateTime(m.lastAccess) : "Nunca" },
        ]} />
      </PanelBlock>
      {m.status === "ativo" && !m.owner && (
        <PanelBlock title="Mudar permissões">
          <div className="op-form">
            <Field label="Papel">{(c) => <Select {...c} value={role} onValueChange={(v) => setRole(v as TeamRole)} options={ROLE_ORDER.map((r) => ({ value: r, label: ROLES[r].label, hint: ROLES[r].approves ? "aprova envios" : undefined }))} />}</Field>
            {ROLES[role].approves && (
              <Field label="Alçada de aprovação" error={limitErr} hint="Valor máximo que esta pessoa aprova sozinha.">
                {(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))} />}
              </Field>
            )}
            {m.twoFactor && <Button size="sm" variant="ghost" icon={<KeyRound />} onClick={() => onChange(m, { twoFactor: false }, `Pedir que ${m.name} configure o 2FA de novo no próximo acesso.`, "No próximo acesso a pessoa configura o 2FA de novo.")}>Forçar novo 2FA</Button>}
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
  useEffect(() => { if (open) { setEmail(""); setRole(""); setRaw(""); setErrors({}); } }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" title="Convidar pessoa" description="O convite vale por 72 horas. A pessoa ativa o 2FA ao entrar."
      onSubmit={(e) => {
        e.preventDefault();
        const approvalLimit = parseMoney(raw);
        const errs = inviteErrors({ email, role, approvalLimit }, team);
        setErrors(errs);
        if (Object.keys(errs).length || !role) return;
        onInvite({ id: `tm_${Date.now()}`, name: "", email: email.trim().toLowerCase(), role, approvalLimit: ROLES[role].approves ? approvalLimit : null, twoFactor: false, lastAccess: null, status: "convidado",
          invitedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString() });
      }}
      footerLead="Pede a sua senha."
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" variant="primary" icon={<MailPlus />}>Enviar convite</Button></>}>
      <Field label="E-mail" error={errors.email}>{(c) => <Input {...c} type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: undefined })); }} placeholder="nome@suaempresa.com.br" />}</Field>
      <Field label="Papel" error={errors.role}>
        {() => (
          <div className="op-choice" role="group" aria-label="Papel" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
            {ROLE_ORDER.map((r) => <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); setErrors((x) => ({ ...x, role: undefined })); }}>{ROLES[r].label}<small>{ROLES[r].can}</small></button>)}
          </div>
        )}
      </Field>
      {role && ROLES[role].approves && (
        <Field label="Alçada de aprovação" error={errors.approvalLimit} hint="Valor máximo que a pessoa aprova sozinha. R$ 0,00 = cria envios mas não aprova.">
          {(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={raw} onChange={(e) => { setRaw(e.target.value.replace(/[^\d.,]/g, "")); setErrors((x) => ({ ...x, approvalLimit: undefined })); }} />}
        </Field>
      )}
    </Dialog>
  );
}
