import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { Activity, BarChart3, ChevronLeft, ChevronRight, Filter, Layers, Plus, Target, Trash2, Zap, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useExpenses, useMonthRevenue, useInvalidateAll } from "@/hooks/useQueryData";
import {
  Button, Card, CardHead, Cell, CnRoot, ConfirmDialog, DataTable, Dialog, EmptyState, Field, Icon, IconButton, IconChip, Input, MetricStrip,
  Money, PageHeader, Pagination, SearchInput, Segmented, Select, Toolbar, formatBRL, type ChipTone, type Column,
} from "@/components/kit";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { spDayKey } from "@/components/financeiro/saquesModel";
import "@/components/financeiro/financeiro.css";

const CATEGORIES: { value: string; label: string; tone: ChipTone; icon: LucideIcon }[] = [
  { value: "anuncios", label: "Anúncios", tone: "coral", icon: Target },
  { value: "ferramentas", label: "Ferramentas", tone: "blue", icon: Layers },
  { value: "equipe", label: "Equipe", tone: "navy", icon: Activity },
  { value: "infra", label: "Infraestrutura", tone: "amber", icon: Zap },
  { value: "conteudo", label: "Conteúdo", tone: "teal", icon: BarChart3 },
  { value: "outros", label: "Outros", tone: "slate", icon: Filter },
];
const catOf = (v: string) => CATEGORIES.find((c) => c.value === v) ?? CATEGORIES[5];

const PAGE_SIZE = 10;
type Expense = { id: string; user_id: string; category: string; description: string | null; amount: number; expense_date: string; created_at: string };
type SortKey = "date" | "amount";

/** Hoje no horário de Brasília (antes, depois das 21h o gasto nascia com a data de amanhã). */
const todaySP = () => spDayKey(new Date());
/** "2026-12" + 1 = "2027-01". */
const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const blankForm = () => ({ category: "anuncios", description: "", amount: "", expense_date: todaySP() });
const rise = (d: number) => ({ "--d": d }) as CSSProperties;
const shortDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

export default function ControleGastos() {
  const { user } = useAuth();
  const expensesQ = useExpenses();
  const expenses = useMemo(() => (expensesQ.data ?? []) as Expense[], [expensesQ.data]);
  const invalidateAll = useInvalidateAll();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filterCat, setFilterCat] = useState("all");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [page, setPage] = useState(1);
  const [filterMonth, setFilterMonth] = useState(() => todaySP().slice(0, 7));

  const filtered = useMemo(() => expenses.filter((e) => {
    const matchCat = filterCat === "all" || e.category === filterCat;
    const matchMonth = e.expense_date.startsWith(filterMonth);
    const matchSearch = !search || (e.description || "").toLowerCase().includes(search.toLowerCase());
    return matchCat && matchMonth && matchSearch;
  }), [expenses, filterCat, filterMonth, search]);

  // Agregado no servidor: funciona com qualquer volume de vendas. Falha não vira receita zero.
  const revenueQ = useMonthRevenue(filterMonth);
  const revenueKnown = !!revenueQ.data;
  const monthRevenue = revenueQ.data?.revenue ?? 0;
  const monthTxCount = revenueQ.data?.count ?? 0;
  const totalExpenses = filtered.reduce((a, e) => a + Number(e.amount), 0);
  const lucro = monthRevenue - totalExpenses;
  const margin = monthRevenue > 0 ? (lucro / monthRevenue) * 100 : 0;
  const avgDaily = useMemo(() => totalExpenses / (new Set(filtered.map((e) => e.expense_date)).size || 1), [filtered, totalExpenses]);

  const byCategory = useMemo(() => {
    const map: Record<string, { total: number; count: number }> = {};
    filtered.forEach((e) => {
      map[e.category] ??= { total: 0, count: 0 };
      map[e.category].total += Number(e.amount);
      map[e.category].count += 1;
    });
    return CATEGORIES.map((c) => {
      const entry = map[c.value] || { total: 0, count: 0 };
      return { ...c, ...entry, pct: totalExpenses > 0 ? (entry.total / totalExpenses) * 100 : 0 };
    }).sort((a, b) => b.total - a.total);
  }, [filtered, totalExpenses]);

  const sortedList = useMemo(() => {
    const list = [...filtered];
    if (sortKey === "amount") list.sort((a, b) => Number(b.amount) - Number(a.amount));
    else list.sort((a, b) => b.expense_date.localeCompare(a.expense_date));
    return list;
  }, [filtered, sortKey]);
  const pageItems = sortedList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amount = parseBRL(form.amount);
    if (!(amount > 0)) { setFormError("Digite o valor do gasto."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expense_date)) { setFormError("Escolha a data do gasto."); return; }
    setSaving(true);
    const { error } = await supabase.from("expenses").insert({
      user_id: user.id, category: form.category, description: form.description || null, amount, expense_date: form.expense_date,
    });
    setSaving(false);
    if (error) { setFormError("Não foi possível registrar o gasto. Tente de novo."); return; }
    toast.success("Gasto registrado");
    setDialogOpen(false);
    setForm(blankForm());
    invalidateAll(["expenses"]);
  }, [user, form, invalidateAll]);

  const confirmDelete = async () => {
    if (!user || !toDelete) return;
    setDeleting(true);
    const { error } = await supabase.from("expenses").delete().eq("id", toDelete.id).eq("user_id", user.id);
    setDeleting(false);
    if (error) { toast.error("Não foi possível remover o gasto"); return; }
    toast.success("Gasto removido");
    setToDelete(null);
    invalidateAll(["expenses"]);
  };

  const [y, m] = filterMonth.split("-");
  const monthLabel = /^\d{4}-\d{2}$/.test(filterMonth) ? new Date(Number(y), Number(m) - 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : "";
  const unknown = <span className="fn-dash">—</span>;

  const columns: Column<Expense>[] = [
    {
      key: "desc", header: "Gasto", primary: true,
      cell: (exp) => {
        const cat = catOf(exp.category);
        return <Cell lead={<IconChip tone={cat.tone}><cat.icon aria-hidden /></IconChip>} main={exp.description || <span className="cn-faint">Sem descrição</span>}
          sub={<>{cat.label}<span className="fn-gdate-m">, {shortDate(exp.expense_date)}</span></>} />;
      },
    },
    { key: "date", header: "Data", hideOnMobile: true, cell: (exp) => <span className="fn-when"><b>{shortDate(exp.expense_date)}</b></span> },
    { key: "amount", header: "Valor", align: "end", mobileEnd: true, cell: (exp) => <Money value={-Number(exp.amount)} tone="bad" /> },
    {
      key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, width: "60px",
      cell: (exp) => <IconButton label="Remover gasto" variant="outline" size="sm" className="fn-rm" onClick={() => setToDelete(exp)}><Trash2 aria-hidden /></IconButton>,
    },
  ];

  return (
    <CnRoot area="seller">
      <main className="cn-page fn-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Controle de gastos"
          subtitle={<>O que você gastou para vender em <b>{monthLabel || "cada mês"}</b>, por categoria, e quanto sobrou.</>}
          actions={<Button variant="primary" icon={<Plus aria-hidden />} onClick={() => { setForm(blankForm()); setFormError(null); setDialogOpen(true); }}>Registrar gasto</Button>}
        />

        <div className="fn-gfilters cn-rise">
          <div className="fn-month" role="group" aria-label="Mês">
            <button type="button" className="fn-month-step" aria-label="Mês anterior" onClick={() => { setFilterMonth((v) => shiftMonth(v, -1)); setPage(1); }}>
              <ChevronLeft aria-hidden />
            </button>
            <span className="fn-month-label" aria-live="polite"><Icon name="calendar" size={17} />{monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}</span>
            <button type="button" className="fn-month-step" aria-label="Próximo mês" disabled={filterMonth >= todaySP().slice(0, 7)}
              onClick={() => { setFilterMonth((v) => shiftMonth(v, 1)); setPage(1); }}>
              <ChevronRight aria-hidden />
            </button>
          </div>
          <Select aria-label="Categoria" value={filterCat} onValueChange={(v) => { setFilterCat(v); setPage(1); }} className="fn-catsel"
            options={[{ value: "all", label: "Todas as categorias" }, ...CATEGORIES.map((c) => ({ value: c.value, label: c.label }))]} />
        </div>

        <MetricStrip
          className="cn-rise"
          label="Resumo do mês"
          columns={4}
          items={[
            {
              label: "Lucro do mês", icon: <Icon name="chart" />, tone: "blue", loading: revenueQ.isPending,
              value: revenueKnown ? <Money size="lg" value={lucro} tone={lucro < 0 ? "bad" : "default"} /> : unknown,
              foot: revenueQ.isError ? <button type="button" className="cn-link" onClick={() => void revenueQ.refetch()}>Receita não carregou, tentar de novo</button> : lucro >= 0 ? "receita menos gastos" : "os gastos passaram da receita",
            },
            {
              label: "Receita do mês", icon: <Icon name="wallet" />, tone: "teal", loading: revenueQ.isPending,
              value: revenueKnown ? <Money size="lg" value={monthRevenue} /> : unknown,
              foot: revenueKnown ? `${monthTxCount} ${monthTxCount === 1 ? "venda" : "vendas"} no mês` : "não carregou",
            },
            {
              label: "Gastos", icon: <Icon name="tag" />, tone: "coral", loading: expensesQ.isPending,
              value: <Money size="lg" value={totalExpenses} />,
              foot: `${filtered.length} ${filtered.length === 1 ? "lançamento" : "lançamentos"}, ${formatBRL(avgDaily)} por dia com gasto`,
            },
            {
              label: "Margem", icon: <Icon name="shield" />, tone: "amber", loading: revenueQ.isPending,
              value: revenueKnown ? <>{margin.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}<sub>%</sub></> : unknown,
              foot: !revenueKnown ? "não carregou" : margin >= 30 ? "saudável" : margin >= 0 ? "moderada" : "negativa",
            },
          ]}
        />

        <div className="cn-grid fn-gastos">
          <Card className="cn-col-5 cn-rise" style={rise(2)} aria-labelledby="fn-cat-h">
            <CardHead title={<span id="fn-cat-h">Gastos por categoria</span>} description={`${byCategory.filter((c) => c.total > 0).length} categorias com gasto no mês`} />
            {totalExpenses === 0 ? (
              <EmptyState title="Sem gastos no período" text="Os gastos de cada categoria aparecem aqui." />
            ) : (
              <ul className="fn-cats">
                {byCategory.map((c) => (
                  <li key={c.value} data-empty={c.total === 0 || undefined}>
                    <IconChip tone={c.tone} size="sm"><c.icon aria-hidden /></IconChip>
                    <div className="fn-cat-main">
                      <p><b>{c.label}</b><Money value={c.total} /></p>
                      <span className="fn-catbar" data-tone={c.tone} aria-hidden><i style={{ width: `${c.pct}%` }} /></span>
                      <small>{c.count} {c.count === 1 ? "lançamento" : "lançamentos"}, {c.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="cn-col-7 fn-history cn-rise" style={rise(3)} aria-label="Histórico de lançamentos">
            <CardHead title="Histórico de lançamentos" description={`${filtered.length} ${filtered.length === 1 ? "registro" : "registros"} no mês`} />
            <Toolbar end={<SearchInput label="Buscar gasto" placeholder="Buscar pela descrição" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />}>
              <Segmented label="Ordenar" value={sortKey} onChange={(v) => { setSortKey(v); setPage(1); }} items={[{ value: "date", label: "Mais recentes" }, { value: "amount", label: "Maiores" }]} />
            </Toolbar>
            <DataTable
              className="fn-gtable"
              caption="Gastos do mês"
              columns={columns}
              rows={pageItems}
              rowKey={(e) => e.id}
              loading={expensesQ.isPending}
              skeletonRows={4}
              error={expensesQ.isError ? { title: "Não deu para carregar os gastos", onRetry: () => void expensesQ.refetch(), retrying: expensesQ.isFetching } : null}
              empty={{ title: "Nenhum gasto registrado", text: "Registre o primeiro para ver o lucro do mês.", actions: <Button variant="soft" icon={<Plus aria-hidden />} onClick={() => { setForm(blankForm()); setFormError(null); setDialogOpen(true); }}>Registrar gasto</Button> }}
            />
            {sortedList.length > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={sortedList.length} noun="gastos" onPageChange={setPage} />}
          </Card>
        </div>
      </main>

      <Dialog
        open={dialogOpen}
        onOpenChange={(o) => { if (!saving) setDialogOpen(o); }}
        title="Registrar gasto"
        description="Entra nas contas do mês da data escolhida."
        size="md"
        busy={saving}
        error={formError}
        onSubmit={(e) => void handleSubmit(e)}
        footer={<>
          <Button variant="ghost" disabled={saving} onClick={() => setDialogOpen(false)}>Cancelar</Button>
          <Button type="submit" variant="primary" busy={saving}>Registrar gasto</Button>
        </>}
      >
        <div className="cn-field">
          <span className="cn-label" id="fn-g-cat">Categoria</span>
          <div role="radiogroup" aria-labelledby="fn-g-cat" className="cn-chips">
            {CATEGORIES.map((c) => {
              const on = form.category === c.value;
              return (
                <button key={c.value} type="button" role="radio" aria-checked={on} aria-pressed={on} className="cn-chip fn-typechip" onClick={() => setForm({ ...form, category: c.value })}>
                  <c.icon aria-hidden />{c.label}
                </button>
              );
            })}
          </div>
        </div>
        <Field label="Descrição" optional>
          {(c) => <Input {...c} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Ex.: Campanha do lançamento" />}
        </Field>
        <div className="cn-form-cols">
          <Field label="Valor">
            {(c) => <Input {...c} money prefix="R$" inputMode="numeric" placeholder="0,00" value={form.amount} onChange={(e) => { setForm({ ...form, amount: maskBRL(e.target.value) }); setFormError(null); }} />}
          </Field>
          <Field label="Data">
            {(c) => <Input {...c} type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />}
          </Field>
        </div>
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}
        tone="danger"
        title="Excluir este gasto?"
        description="Ele sai do seu controle de gastos e deixa de entrar nas contas do mês."
        confirmLabel="Excluir gasto"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
      />
    </CnRoot>
  );
}
