import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { History, KeyRound, Plus, RefreshCw, Snowflake, Sun } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Avatar, Button, CnRoot, ConfirmDialog, EmptyState, ErrorState, Icon, IconButton, Meter, MetricStrip, Segmented,
  SearchInput, Skeleton, StatusTag, Toolbar, Card, toneOf,
} from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StaffAssignment } from "@/features/staff/StaffAssignment";
import { logAdminAction } from "@/lib/auditLog";
import { functionErrorMessage } from "@/lib/functionError";
import { STAFF_PERMISSIONS, DEFAULT_STAFF_LIMITS } from "@/features/staff/staffPolicy";
import { StaffSheet, type SheetTab } from "@/features/staff/team/StaffSheet";
import { CreateStaffDialog } from "@/features/staff/team/CreateStaffDialog";
import { limitsText } from "@/features/staff/team/StaffParts";
import { knownPermissions, nameOf, pct, type StaffRow } from "@/features/staff/team/teamModel";
import { StaffPasswordDialog } from "./StaffPasswordDialog";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import "@/features/staff/team/team.css";

export { STAFF_PERMISSIONS };

interface Props {
  profiles: Tables<"profiles">[];
  onReload: () => void;
  role: "employee" | "manager";
  /** Cartão ao lado dos números (Gerentes põe ali o piso global de taxas). */
  aside?: ReactNode;
}

type SortKey = "name" | "pct" | "permissions" | "assigned";

/**
 * Funcionários e Gerentes: um cartão por pessoa (avatar, papel, carteira, comissão, situação) e a ficha com
 * permissões, pisos, carteira e histórico. As escritas são as de sempre: `admin_configure_staff` (ficha),
 * `admin-manage-staff` (congelar, senha) e `admin-create-staff` (conta nova).
 */
export default function StaffManagementTab({ profiles, onReload, role, aside }: Props) {
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<SortKey>("name");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "frozen">("all");
  const [showCreate, setShowCreate] = useState(false);
  const [sheet, setSheet] = useState<{ id: string; tab: SheetTab } | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<StaffRow | null>(null);
  const [freezeTarget, setFreezeTarget] = useState<StaffRow | null>(null);
  const sensitive = useSensitiveConfirm();
  const [freezing, setFreezing] = useState<string | null>(null);
  const loaded = useRef(false);
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;

  const isManager = role === "manager";
  const heading = isManager ? "Gerentes" : "Funcionários";
  const noun = isManager ? "gerente" : "funcionário";

  const load = async () => {
    // Só a primeira carga mostra o esqueleto: a casca recarrega os perfis a cada minuto e a lista não pode piscar.
    if (!loaded.current) setLoading(true);
    setLoadError(false);
    const { data: ur, error: roleError } = await supabase.from("user_roles").select("user_id").eq("role", role);
    if (roleError) { setLoadError(true); setLoading(false); return; }
    const ids = (ur ?? []).map((r) => r.user_id);
    if (ids.length === 0) { setRows([]); setLoading(false); loaded.current = true; return; }

    const [{ data: cfg, error: cfgError }, { data: perms, error: permsError }, { data: assigns }, { data: limits, error: limitsError }] = await Promise.all([
      supabase.from("staff_commission_config").select("user_id, base_pct").in("user_id", ids),
      supabase.from("staff_permissions").select("user_id, permission_key").in("user_id", ids),
      isManager
        ? supabase.from("manager_seller_assignments").select("manager_user_id, seller_user_id, started_at").in("manager_user_id", ids).is("ended_at", null)
        : Promise.resolve({ data: [] as { manager_user_id: string; seller_user_id: string; started_at: string | null }[] }),
      supabase.from("staff_fee_limits").select("*").in("user_id", ids),
    ]);
    if (cfgError || permsError || limitsError) { setLoadError(true); setLoading(false); return; }

    const cfgMap = new Map((cfg ?? []).map((c) => [c.user_id, Number(c.base_pct)]));
    const permMap = new Map<string, string[]>();
    (perms ?? []).forEach((p) => { const arr = permMap.get(p.user_id) ?? []; arr.push(p.permission_key); permMap.set(p.user_id, arr); });
    const walletMap = new Map<string, StaffRow["sellers"]>();
    ((assigns ?? []) as { manager_user_id: string; seller_user_id?: string; started_at?: string | null }[]).forEach((a) => {
      const arr = walletMap.get(a.manager_user_id) ?? [];
      arr.push({ seller_user_id: a.seller_user_id ?? "", started_at: a.started_at ?? null });
      walletMap.set(a.manager_user_id, arr);
    });

    setRows(ids.map((uid) => {
      const p = profilesRef.current.find((x) => x.user_id === uid);
      const wallet = (walletMap.get(uid) ?? []).sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
      return {
        user_id: uid, email: p?.email ?? null, full_name: p?.full_name ?? null, frozen: !!p?.frozen,
        created_at: p?.created_at ?? new Date().toISOString(), pct: cfgMap.get(uid) ?? 0, permissions: permMap.get(uid) ?? [],
        assignedCount: wallet.length, sellers: wallet,
        limits: (limits?.find((l) => l.user_id === uid) as StaffRow["limits"] | undefined) ?? DEFAULT_STAFF_LIMITS,
      };
    }));
    loaded.current = true;
    setLoading(false);
  };

  useEffect(() => { void load(); }, [role, profiles]);

  const filtered = useMemo(() => {
    let out = rows;
    if (statusFilter !== "all") out = out.filter((r) => (statusFilter === "frozen" ? r.frozen : !r.frozen));
    const q = filter.trim().toLowerCase();
    if (q) out = out.filter((r) => (r.full_name ?? "").toLowerCase().includes(q) || (r.email ?? "").toLowerCase().includes(q));
    return [...out].sort((a, b) => {
      switch (sort) {
        case "pct": return b.pct - a.pct;
        case "permissions": return knownPermissions(b.permissions).length - knownPermissions(a.permissions).length;
        case "assigned": return b.assignedCount - a.assignedCount;
        default: return nameOf(a).localeCompare(nameOf(b));
      }
    });
  }, [rows, filter, sort, statusFilter]);

  // `admin-manage-staff` só congela/descongela com a senha do admin confirmada nos últimos 10 minutos.
  const freeze = (row: StaffRow) => sensitive.confirm(`${row.frozen ? "Descongelar" : "Congelar"} o acesso de ${nameOf(row)}.`, () => runFreeze(row));
  const runFreeze = async (row: StaffRow) => {
    const action = row.frozen ? "unfreeze" : "freeze";
    setFreezing(row.user_id);
    const { data, error } = await supabase.functions.invoke("admin-manage-staff", { body: { action, target_user_id: row.user_id } });
    setFreezing(null);
    if (error || (data as { error?: string })?.error) { toast.error(await functionErrorMessage(error, data, "Não foi possível alterar a conta.")); return; }
    setFreezeTarget(null);
    toast.success(row.frozen ? "Acesso descongelado." : "Acesso congelado.");
    await logAdminAction(action === "freeze" ? "freeze_staff" : "unfreeze_staff", "staff", row.user_id);
    void load();
    onReload?.();
  };
  // Congelar tira a pessoa do painel na hora: um toque sem querer não pode bastar. Descongelar é direto, como antes.
  const askFreeze = (row: StaffRow) => (row.frozen ? freeze(row) : setFreezeTarget(row));

  const active = rows.filter((r) => !r.frozen).length;
  const frozen = rows.length - active;
  const avgPct = rows.length ? rows.reduce((s, r) => s + r.pct, 0) / rows.length : 0;
  const totalAssigned = rows.reduce((s, r) => s + r.assignedCount, 0);
  const sellerName = (id: string) => { const p = profiles.find((x) => x.user_id === id); return p?.full_name || p?.email || "Conta fora da lista carregada"; };
  const sheetRow = sheet ? rows.find((r) => r.user_id === sheet.id) ?? null : null;

  const metrics = [
    { label: "Ativas", icon: <Icon name="user" />, tone: "teal" as const, value: String(active), foot: active === 1 ? "conta entrando no painel" : "contas entrando no painel" },
    { label: "Congeladas", icon: <Snowflake />, tone: "sky" as const, value: String(frozen), foot: "acesso suspenso" },
    ...(isManager
      ? [
        { label: "Comissão média", icon: <Icon name="chart" />, tone: "blue" as const, value: <>{avgPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}<sub>%</sub></>, foot: "da taxa de cada venda" },
        { label: "Gateways em carteira", icon: <Icon name="bag" />, tone: "amber" as const, value: String(totalAssigned), foot: "vínculos ativos" },
      ]
      : [{ label: "Permissões", icon: <Icon name="shield" />, tone: "blue" as const, value: String(STAFF_PERMISSIONS.length), foot: "ações que você liga conta a conta" }]),
  ];

  return (
    <CnRoot area="admin">
      <div className="eqp">
        <AdminPageHeader
          title={heading}
          subtitle={isManager
            ? "Cada gerente cuida só das gateways da própria carteira, com as permissões ligadas aqui, e ganha uma parte da taxa das vendas deles."
            : "Funcionários atendem todas as gateways da plataforma, cada um só com as permissões ligadas aqui. Não têm carteira nem comissão."}
          status={{ tone: rows.length ? "success" : "neutral", label: `${rows.length} ${rows.length === 1 ? "conta" : "contas"}`, pulse: rows.length > 0 }}
          actions={<>
            <Button icon={<RefreshCw />} onClick={() => void load()}>Atualizar</Button>
            <Button variant="primary" icon={<Plus />} onClick={() => setShowCreate(true)}>{isManager ? "Novo gerente" : "Novo funcionário"}</Button>
          </>}
        />

        <div className="cn-grid">
          <MetricStrip className={aside ? "cn-col-8" : undefined} label={`Resumo de ${heading.toLowerCase()}`} columns={aside ? 2 : metrics.length} items={metrics} />
          {aside && <div className="cn-col-4 eqp-aside">{aside}</div>}
        </div>

        <Card className="eqp-board">
          <Toolbar end={<SearchInput label="Buscar conta" placeholder="Buscar por nome ou e-mail" value={filter} onChange={(e) => setFilter(e.target.value)} />}>
            <div className="eqp-filters">
              <Segmented label="Situação" value={statusFilter} onChange={(v) => setStatusFilter(v as typeof statusFilter)}
                items={[{ value: "all", label: "Todas" }, { value: "active", label: "Ativas" }, { value: "frozen", label: "Congeladas" }]} />
              <Segmented label="Ordenar por" value={sort} onChange={(v) => setSort(v as SortKey)}
                items={[{ value: "name", label: "Nome" }, ...(isManager ? [{ value: "pct" as const, label: "Comissão" }, { value: "assigned" as const, label: "Carteira" }] : []), { value: "permissions", label: "Permissões" }]} />
            </div>
          </Toolbar>

          {loading ? (
            <div className="eqp-people" aria-busy="true" aria-label="Carregando contas">{[0, 1, 2].map((i) => <Skeleton key={i} height={250} className="eqp-skel" />)}</div>
          ) : loadError ? (
            <ErrorState title="Não foi possível carregar a equipe." text="Isso não quer dizer que não existam contas." onRetry={() => void load()} />
          ) : filtered.length === 0 ? (
            <EmptyState center title={rows.length === 0 ? "Nenhuma conta ainda" : "Nenhuma conta com esses filtros"}
              text={rows.length === 0 ? `Crie o primeiro ${noun} para ele entrar no painel da equipe.` : "Limpe a busca ou troque a situação."}
              actions={rows.length === 0 ? <Button variant="soft" icon={<Plus />} onClick={() => setShowCreate(true)}>{isManager ? "Novo gerente" : "Novo funcionário"}</Button> : undefined} />
          ) : (
            <ul className="eqp-people" aria-label={heading}>
              {filtered.map((row, i) => {
                const n = knownPermissions(row.permissions).length;
                return (
                  <li key={row.user_id} className="eqp-person cn-rise" data-tone={toneOf(nameOf(row))} style={{ "--d": Math.min(i, 8) } as React.CSSProperties} data-frozen={row.frozen || undefined}>
                    <div className="eqp-person-top">
                      <Avatar name={nameOf(row)} size="lg" shape="soft" />
                      {row.frozen ? <StatusTag tone="info">Congelada</StatusTag> : <StatusTag tone="ok">Ativa</StatusTag>}
                    </div>
                    <button type="button" className="eqp-person-name" onClick={() => setSheet({ id: row.user_id, tab: "permissoes" })}>
                      <b>{nameOf(row)}</b>
                      <small>{row.full_name ? row.email : "Perfil fora da lista carregada"}</small>
                    </button>
                    <dl className="eqp-person-facts">
                      {isManager ? (
                        <>
                          <div><dt>Comissão</dt><dd className="cn-num">{pct(row.pct)}</dd></div>
                          <div><dt>Carteira</dt><dd className="cn-num">{row.assignedCount} <small>{row.assignedCount === 1 ? "gateway" : "gateways"}</small></dd></div>
                        </>
                      ) : (
                        <div className="eqp-wide"><dt>Alcance</dt><dd>Todas as gateways</dd></div>
                      )}
                    </dl>
                    <div className="eqp-person-perms">
                      <div className="eqp-person-perms-head">
                        <span>Permissões</span>
                        <b className="cn-num" data-zero={n === 0 || undefined}>{n === 0 ? "nenhuma ligada" : `${n} de ${STAFF_PERMISSIONS.length}`}</b>
                      </div>
                      <Meter value={(n / STAFF_PERMISSIONS.length) * 100} tone={n === 0 ? "warn" : undefined} label={`${n} de ${STAFF_PERMISSIONS.length} permissões ligadas`} />
                    </div>
                    <p className="eqp-person-floor">Piso: {limitsText(row.limits)}</p>
                    <div className="eqp-person-foot">
                      <Button size="sm" variant="soft" onClick={() => setSheet({ id: row.user_id, tab: "permissoes" })}
                        aria-label={`Abrir a ficha de ${nameOf(row)}`}>Abrir ficha</Button>
                      <span className="eqp-person-tools">
                        <IconButton size="sm" variant="outline" label="Histórico" onClick={() => setSheet({ id: row.user_id, tab: "historico" })}><History /></IconButton>
                        <IconButton size="sm" variant="outline" label="Trocar senha" onClick={() => setPasswordTarget(row)}><KeyRound /></IconButton>
                        <IconButton size="sm" variant="outline" busy={freezing === row.user_id} label={row.frozen ? "Descongelar acesso" : "Congelar acesso"} onClick={() => askFreeze(row)}>
                          {row.frozen ? <Sun /> : <Snowflake />}
                        </IconButton>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {isManager && <StaffAssignment staff={rows} sellers={profiles} />}

        <CreateStaffDialog open={showCreate} onOpenChange={setShowCreate} role={role} onCreated={() => { void load(); onReload?.(); }} />
        <StaffSheet row={sheetRow} role={role} initialTab={sheet?.tab ?? "permissoes"} sellerName={sellerName} onClose={() => setSheet(null)} onSaved={() => void load()} />
        <StaffPasswordDialog target={passwordTarget} onClose={() => setPasswordTarget(null)} />
        <ConfirmDialog open={!!freezeTarget} onOpenChange={(o) => { if (!o) setFreezeTarget(null); }} tone="danger" busy={!!freezing}
          title={`Congelar o acesso de ${freezeTarget ? nameOf(freezeTarget) : "esta conta"}?`}
          description="A pessoa sai do painel da equipe e não entra de novo até você descongelar. Carteira, permissões e comissão já ganha continuam como estão."
          confirmLabel="Congelar acesso" cancelLabel="Voltar" onConfirm={() => { const t = freezeTarget; setFreezeTarget(null); if (t) freeze(t); }} />
        {sensitive.dialog}
      </div>
    </CnRoot>
  );
}
