import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Info, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Avatar, BalanceAgenda, BalanceCard, Button, Card, Cell, CnRoot, DataTable, Icon, Money, MetricStrip, SearchInput,
  Segmented, Skeleton, StatusTag, Toolbar, ErrorState, formatBRL, type Column,
} from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { csvCell } from "@/features/admin-tools/toolsModel";
import { downloadCsv } from "@/features/admin-tools/toolsApi";
import { CommissionSheet, type CommissionTab } from "@/features/staff/commissions/CommissionSheet";
import {
  dayText, payoutFacts, pctText, sumLedger, type LedgerLine, type PayoutLine, type StaffSummary, type Sums,
} from "@/features/staff/commissions/commissionsModel";
import "@/features/staff/commissions/commissions.css";

interface Props { profiles: Tables<"profiles">[]; }

/** O servidor devolve no máximo 1000 linhas por consulta; somar só a primeira página daria saldo errado. */
async function fetchAllPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let i = 0; i < 200; i++) {
    const { data, error } = await page(i * size, i * size + size - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < size) return out;
  }
  throw new Error("Histórico grande demais para somar no painel");
}

type SortKey = "balance" | "accrued" | "clawbacks" | "paid" | "pct";
type RoleFilter = "all" | "manager" | "employee";
interface RawRow { user_id: string; role: "manager" | "employee"; base_pct: number; sums: Sums | undefined; pending: number; lastPaid: string | null }

/**
 * Comissões da equipe: quanto a plataforma deve a cada gerente (soma do extrato), o que ele gerou, perdeu em
 * estornos e já recebeu. A ficha de cada conta tem os movimentos, os pagamentos e os percentuais.
 *
 * Carrega uma vez ao abrir (e no "Atualizar"): a casca troca a lista de perfis a cada minuto e isso não pode
 * baixar o extrato inteiro de novo nem fazer a tela piscar. Os nomes vêm dos perfis na hora de mostrar.
 */
export default function AdminStaffCommissionsTab({ profiles }: Props) {
  const [raw, setRaw] = useState<RawRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sort, setSort] = useState<SortKey>("balance");
  const [sheet, setSheet] = useState<{ id: string; tab: CommissionTab } | null>(null);
  const loaded = useRef(false);

  const load = async () => {
    if (!loaded.current) setLoading(true);
    setLoadError(false);
    try {
      const roles = await supabase.from("user_roles").select("user_id, role").in("role", ["manager", "employee"]);
      if (roles.error) throw roles.error;
      const ur = (roles.data ?? []) as { user_id: string; role: string }[];
      const ids = ur.map((r) => r.user_id);
      if (ids.length === 0) { setRaw([]); return; }
      const [cfgRes, ledger, payouts] = await Promise.all([
        supabase.from("staff_commission_config").select("user_id, base_pct").in("user_id", ids),
        fetchAllPages<LedgerLine>((from, to) => supabase.from("staff_commissions_ledger").select("id, staff_user_id, type, amount, created_at").in("staff_user_id", ids).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to) as never),
        fetchAllPages<PayoutLine>((from, to) => supabase.from("staff_commission_payouts").select("id, staff_user_id, status, amount, processed_at").in("staff_user_id", ids).in("status", ["pending", "paid"]).order("id", { ascending: true }).range(from, to) as never),
      ]);
      if (cfgRes.error) throw cfgRes.error;
      const cfg = new Map(((cfgRes.data ?? []) as { user_id: string; base_pct: number }[]).map((c) => [c.user_id, Number(c.base_pct)]));
      const sums = sumLedger(ledger);
      const { pending, lastPaid } = payoutFacts(payouts);
      const list: RawRow[] = ur.map((r) => ({
        user_id: r.user_id, role: r.role === "manager" ? "manager" : "employee", base_pct: cfg.get(r.user_id) ?? 0,
        sums: sums.get(r.user_id), pending: pending.get(r.user_id) ?? 0, lastPaid: lastPaid.get(r.user_id) ?? null,
      }));
      // Só gerente ganha comissão (`resolve_commission_staff`). Funcionário entra apenas se tiver histórico antigo para acertar.
      setRaw(list.filter((r) => r.role === "manager" || (r.sums?.count ?? 0) > 0));
      loaded.current = true;
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const rows: StaffSummary[] = useMemo(() => raw.map((r) => {
    const p = profiles.find((x) => x.user_id === r.user_id);
    const s = r.sums;
    return {
      user_id: r.user_id, full_name: p?.full_name || p?.email || "Conta sem perfil", email: p?.email ?? "", role: r.role, base_pct: r.base_pct,
      accrued: s?.accrued ?? 0, clawbacks: s?.clawbacks ?? 0, paid: s?.paid ?? 0, balance: s?.balance ?? 0, pending: r.pending,
      last_payout_at: r.lastPaid, last_activity_at: s?.lastActivity || null, ledger_count: s?.count ?? 0,
    };
  }), [raw, profiles]);

  const filtered = useMemo(() => {
    let out = rows;
    if (roleFilter !== "all") out = out.filter((r) => r.role === roleFilter);
    const q = filter.trim().toLowerCase();
    if (q) out = out.filter((r) => r.full_name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q));
    return [...out].sort((a, b) => {
      switch (sort) {
        case "accrued": return b.accrued - a.accrued;
        case "clawbacks": return b.clawbacks - a.clawbacks;
        case "paid": return b.paid - a.paid;
        case "pct": return b.base_pct - a.base_pct;
        default: return b.balance - a.balance;
      }
    });
  }, [rows, filter, roleFilter, sort]);

  const totals = useMemo(() => ({
    balance: rows.reduce((s, r) => s + Math.max(r.balance, 0), 0),
    accrued: rows.reduce((s, r) => s + r.accrued, 0),
    clawbacks: rows.reduce((s, r) => s + r.clawbacks, 0),
    paid: rows.reduce((s, r) => s + r.paid, 0),
    pending: rows.reduce((s, r) => s + r.pending, 0),
    pendingCount: rows.filter((r) => r.pending > 0).length,
    withBalance: rows.filter((r) => r.balance > 0).length,
    staff: rows.filter((r) => r.role === "employee").length,
  }), [rows]);
  const ranking = useMemo(() => [...rows].filter((r) => r.balance > 0).sort((a, b) => b.balance - a.balance), [rows]);

  const exportCSV = () => {
    const head = ["Nome", "E-mail", "Função", "% da taxa", "Gerado", "Estornos", "Pago", "Pendente", "Saldo a pagar", "Último pagamento"];
    const body = filtered.map((r) => [
      r.full_name, r.email, r.role === "manager" ? "Gerente" : "Funcionário", r.base_pct, r.accrued, r.clawbacks, r.paid, r.pending, r.balance,
      r.last_payout_at ? new Date(r.last_payout_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "",
    ]);
    downloadCsv(`comissoes-equipe-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...body].map((line) => line.map(csvCell).join(";")).join("\n"));
  };

  const columns: Column<StaffSummary>[] = [
    {
      key: "conta", header: "Conta", primary: true,
      cell: (r) => <Cell lead={<Avatar name={r.full_name} shape="soft" />} main={r.full_name}
        sub={r.role === "employee" ? <StatusTag tone="neutral" size="sm" plain>Funcionário, histórico antigo</StatusTag> : r.email || "Sem e-mail no cadastro"} />,
    },
    { key: "pct", header: "% da taxa", align: "end", hideOnMobile: true, cell: (r) => <span className="cms-pct cn-num">{pctText(r.base_pct)}</span> },
    { key: "gerado", header: "Gerado", align: "end", hideOnMobile: true, cell: (r) => <Money value={r.accrued} /> },
    { key: "estornos", header: "Estornos", align: "end", hideOnMobile: true, cell: (r) => (r.clawbacks > 0 ? <Money value={-r.clawbacks} tone="bad" /> : <span className="cn-faint">nenhum</span>) },
    { key: "pago", header: "Pago", align: "end", label: "Pago", cell: (r) => <Money value={r.paid} tone={r.paid > 0 ? "default" : "muted"} /> },
    {
      key: "saldo", header: "Saldo a pagar", align: "end", mobileEnd: true,
      cell: (r) => (
        <span className="cms-bal">
          <Money value={r.balance} size="md" tone={r.balance > 0 ? "default" : "muted"} />
          {r.pending > 0 && <small><i aria-hidden />{"pendente "}<Money value={r.pending} /></small>}
        </span>
      ),
    },
    {
      key: "atividade", header: "Último pagamento", hideOnMobile: true,
      cell: (r) => <Cell main={r.last_payout_at ? `Pago em ${dayText(r.last_payout_at)}` : "Nunca pago"} sub={`${r.ledger_count} ${r.ledger_count === 1 ? "movimento" : "movimentos"}`} />,
    },
  ];

  const top = ranking[0];
  const open = (id: string, tab: CommissionTab = "ledger") => setSheet({ id, tab });
  const selected = sheet ? rows.find((r) => r.user_id === sheet.id) ?? null : null;

  return (
    <CnRoot area="admin">
      <div className="cms">
        <AdminPageHeader
          title="Comissões"
          subtitle="Só gerente ganha comissão: uma parte da taxa de cada venda paga da carteira dele. Reembolso e MED descontam sozinhos do saldo."
          actions={<>
            <Button icon={<RefreshCw />} onClick={() => void load()} busy={loading && loaded.current}>Atualizar</Button>
            <Button icon={<Download />} onClick={exportCSV} disabled={loading || loadError || filtered.length === 0}>Exportar CSV</Button>
          </>}
        />

        {loadError ? (
          <Card><ErrorState title="Não foi possível carregar as comissões." text="Os valores não foram confirmados: não os trate como zero." onRetry={() => void load()} /></Card>
        ) : (
          <>
            <div className="cn-grid cms-top">
              <BalanceCard className="cn-col-7 cn-rise"
                label="Saldo a pagar à equipe"
                amount={loading ? <Skeleton width={260} height={58} className="cms-skel-hero" /> : <Money size="hero" value={totals.balance} />}
                sub={loading ? undefined : (
                  <span>
                    {totals.withBalance === 0 ? "Ninguém com saldo agora" : <><b>{totals.withBalance} {totals.withBalance === 1 ? "conta" : "contas"}</b> com saldo</>}
                    {totals.pending > 0 && <>, <b className="cn-v">{formatBRL(totals.pending)}</b> pendentes</>}
                  </span>
                )}
                actions={top ? (
                  <>
                    <Button variant="white" size="lg" bubble icon={<Icon name="withdraw" />} onClick={() => open(top.user_id, "payouts")}>Pagar {firstName(top.full_name)}</Button>
                  </>
                ) : undefined}
                aside={ranking.length > 0 ? (
                  <BalanceAgenda title="Maiores saldos" total={`${ranking.length} ${ranking.length === 1 ? "conta" : "contas"}`}
                    items={ranking.slice(0, 3).map((r) => ({ key: r.user_id, weekday: "%", day: pctText(r.base_pct).replace("%", ""), label: firstName(r.full_name), value: formatBRL(r.balance) }))} />
                ) : undefined}
              />
              <MetricStrip className="cn-col-5" label="Resumo das comissões" columns={2} items={[
                { label: "Gerado", icon: <Icon name="chart" />, tone: "blue", value: <Money size="lg" value={totals.accrued} />, foot: "tudo que já entrou", loading },
                { label: "Estornos", icon: <Icon name="arrow-down" />, tone: "coral", value: <Money size="lg" value={totals.clawbacks} />, foot: "reembolso e MED", loading },
                { label: "Pago", icon: <Icon name="check" />, tone: "teal", value: <Money size="lg" value={totals.paid} />, foot: "efetivado à equipe", loading },
                { label: "Pendentes", icon: <Icon name="calendar" />, tone: "amber", value: <Money size="lg" value={totals.pending} />, foot: totals.pendingCount === 0 ? "nenhum pagamento esperando" : `${totals.pendingCount} ${totals.pendingCount === 1 ? "conta esperando" : "contas esperando"}`, loading },
              ]} />
            </div>

            <Card className="cms-board">
              <Toolbar end={<SearchInput label="Buscar conta" placeholder="Buscar por nome ou e-mail" value={filter} onChange={(e) => setFilter(e.target.value)} />}>
                <div className="cms-filters">
                  <Segmented label="Ordenar por" value={sort} onChange={(v) => setSort(v as SortKey)} items={[
                    { value: "balance", label: "Saldo" }, { value: "accrued", label: "Gerado" }, { value: "clawbacks", label: "Estornos" }, { value: "paid", label: "Pago" }, { value: "pct", label: "%" },
                  ]} />
                  {totals.staff > 0 && (
                    <Segmented label="Função" value={roleFilter} onChange={(v) => setRoleFilter(v as RoleFilter)} items={[
                      { value: "all", label: "Todos" }, { value: "manager", label: "Gerentes" }, { value: "employee", label: "Funcionários" },
                    ]} />
                  )}
                </div>
              </Toolbar>
              <DataTable caption="Comissões por conta" columns={columns} rows={filtered} rowKey={(r) => r.user_id} loading={loading} skeletonRows={4}
                onRowClick={(r) => open(r.user_id)} selectedKey={sheet?.id}
                empty={rows.length === 0
                  ? { title: "Nenhum gerente ainda", text: "Crie um gerente na aba Gerentes: a comissão dele aparece aqui a cada venda paga da carteira." }
                  : { title: "Nenhuma conta com esse filtro", text: "Limpe a busca ou troque a função." }} />
              {!loading && rows.length > 0 && (
                <p className="cms-foot"><Info aria-hidden />O saldo é a soma de todo o extrato de cada conta, como o servidor calcula. Pagamento pendente já sai do que dá para pagar.</p>
              )}
            </Card>
          </>
        )}

        <CommissionSheet row={selected} initialTab={sheet?.tab ?? "ledger"} profiles={profiles} onClose={() => setSheet(null)} onChanged={load} />
      </div>
    </CnRoot>
  );
}

const firstName = (name: string) => (name.includes("@") ? name.split("@")[0] : name.split(" ")[0]) || name;
