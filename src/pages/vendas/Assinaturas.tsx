import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProducts } from "@/hooks/useQueryData";
import { CalendarClock, Plus, Repeat, Users } from "lucide-react";
import { toast } from "sonner";
import { friendlyError } from "@/lib/friendlyError";
import { Seo } from "@/components/Seo";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import { Button, Card, CnRoot, ErrorState, Icon, MetricStrip, Money, Notice, PageHeader, SearchInput, Segmented } from "@/components/kit";
import "@/components/subscriptions/subscriptions.css";
import { PlansGrid } from "@/components/subscriptions/PlansGrid";
import { SubscribersLedger } from "@/components/subscriptions/SubscribersLedger";
import { NewPlanDialog } from "@/components/subscriptions/NewPlanDialog";
import { estimatedMonthly, planErrorMessage, trialDays, validatePlan } from "@/components/subscriptions/planMeta";
import { parseBRL } from "@/components/seller-ui/money";
import { isHeldPlan, type Plan, type PlanFormValues, type Subscription } from "@/components/subscriptions/types";

type TabId = "plans" | "subscribers";
const PLANS_LIMIT = 200;
const SUBS_LIMIT = 1000;

export default function Assinaturas() {
  const { user } = useAuth();
  const { data: products } = useProducts();
  const [tab, setTab] = useState<TabId>("plans");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState("");

  const [failed, setFailed] = useState(false);
  const [subsTotal, setSubsTotal] = useState(0);
  const request = useRef(0);

  // Leituras com teto: a tela mostra as mais recentes e avisa quando há mais do que carregou.
  const fetchData = useCallback(async () => {
    if (!user?.id) return;
    const id = ++request.current;
    setLoading(true);
    const [plansRes, subsRes] = await Promise.all([
      supabase.from("subscription_plans").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(PLANS_LIMIT),
      supabase.from("subscriptions").select("*", { count: "exact" }).eq("seller_user_id", user.id).order("created_at", { ascending: false }).limit(SUBS_LIMIT),
    ]);
    if (id !== request.current) return;
    if (plansRes.error || subsRes.error) {
      console.error("[Assinaturas] falha ao carregar:", plansRes.error ?? subsRes.error);
      setFailed(true);
    } else {
      setFailed(false);
      setPlans((plansRes.data ?? []) as Plan[]);
      setSubs((subsRes.data ?? []) as Subscription[]);
      setSubsTotal(subsRes.count ?? subsRes.data?.length ?? 0);
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { void fetchData(); }, [fetchData]);

  const handleCreate = async (v: PlanFormValues): Promise<boolean> => {
    const problem = Object.values(validatePlan(v))[0];
    if (problem) { toast.error(problem); return false; }
    const price = parseBRL(v.price);

    const { error } = await supabase.from("subscription_plans").insert({
      user_id: user!.id,
      name: v.name.trim(),
      description: v.description.trim() || null,
      price,
      interval: v.interval,
      trial_days: trialDays(v.trial),
      product_id: v.product && v.product !== "none" ? v.product : null,
    });
    if (error) { toast.error(planErrorMessage(error, friendlyError(error))); return false; }
    toast.success("Plano criado!");
    setShowCreate(false);
    await fetchData();
    return true;
  };

  const togglePlan = async (plan: Plan) => {
    if (!user) return;
    if (isHeldPlan(plan)) { toast.error("A equipe pausou este plano. Fale com o suporte para liberar."); return; }
    const { error } = await supabase.from("subscription_plans").update({ is_active: !plan.is_active }).eq("id", plan.id).eq("user_id", user.id);
    if (error) { toast.error(planErrorMessage(error, "Não foi possível mudar o plano. Nada foi alterado.")); void fetchData(); return; }
    toast.success(plan.is_active ? "Plano pausado" : "Plano ativado");
    void fetchData();
  };

  const activeSubs = subs.filter(s => s.status === "active" || s.status === "trialing");
  const trialingCount = subs.filter(s => s.status === "trialing").length;
  const pastDueCount = subs.filter(s => s.status === "past_due").length;
  const canceledCount = subs.filter(s => s.status === "canceled").length;
  const activePlans = plans.filter(p => p.is_active && !isHeldPlan(p)).length;
  const orphanSubsCount = subs.filter(s => !plans.some(p => p.id === s.plan_id)).length;

  const monthly = estimatedMonthly(subs, plans);

  const q = search.trim().toLowerCase();
  const shownPlans = plans.filter((p) => p.name.toLowerCase().includes(q));
  const shownSubs = subs.filter((x) => x.subscriber_email.toLowerCase().includes(q) || (x.subscriber_name || "").toLowerCase().includes(q));
  const payingCount = activeSubs.length - trialingCount;
  const firstLoad = loading && plans.length === 0 && subs.length === 0;

  return (
    <CnRoot area="seller">
      <Seo title="Assinaturas | CoinPag" description="Planos recorrentes e assinantes." path="/vendas/assinaturas" noindex />
      <main className="cn-page sb-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Assinaturas"
          subtitle="Monte os planos de cobrança recorrente e acompanhe quem assina cada um."
          actions={<Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setShowCreate(true)}>Novo plano</Button>}
        />
        <SectionTabs section="sales" className="sb-nav cn-rise" />

        <Notice tone="info" title="As assinaturas ainda não cobram sozinhas.">
          Você já pode montar os planos; a cobrança de cada ciclo começa junto com o processamento de pagamentos da plataforma.
        </Notice>

        {failed && !loading && plans.length === 0 && subs.length === 0 ? (
          <Card><ErrorState title="Não foi possível carregar seus planos e assinantes." onRetry={() => void fetchData()} /></Card>
        ) : (
          <>
            {failed && (
              <Notice tone="warn" actions={<Button size="sm" onClick={() => void fetchData()}>Tentar de novo</Button>}>Não conseguimos atualizar agora. O que está na tela pode estar desatualizado.</Notice>
            )}
            <div className="cn-rise" style={{ "--d": 1 } as CSSProperties}>
              <MetricStrip
                label="Resumo das assinaturas"
                columns={4}
                items={[
                  { label: "Receita mensal estimada", icon: <Icon name="chart" />, tone: "blue", loading: firstLoad, value: <Money size="lg" value={monthly} />, foot: "pelo preço dos planos com assinatura ativa" },
                  { label: "Assinantes", icon: <Users aria-hidden />, tone: "teal", loading: firstLoad, value: String(activeSubs.length), foot: `${payingCount} ${payingCount === 1 ? "ativo" : "ativos"}, ${trialingCount} em teste` },
                  { label: "Planos no ar", icon: <Repeat aria-hidden />, tone: "sky", loading: firstLoad, value: String(activePlans), foot: `de ${plans.length} ${plans.length === 1 ? "plano criado" : "planos criados"}` },
                  { label: "Atrasadas", icon: <CalendarClock aria-hidden />, tone: "amber", loading: firstLoad, value: String(pastDueCount), foot: `${canceledCount} ${canceledCount === 1 ? "cancelada" : "canceladas"} até hoje` },
                ]}
              />
            </div>

            {orphanSubsCount > 0 && (
              <Notice tone="warn">{orphanSubsCount} {orphanSubsCount === 1 ? "assinatura está ligada" : "assinaturas estão ligadas"} a um plano que não existe mais.</Notice>
            )}

            <div className="sb-bar">
              <Segmented<TabId>
                label="Ver planos ou assinantes"
                value={tab}
                onChange={(t) => { setTab(t); setSearch(""); }}
                items={[{ value: "plans", label: "Planos", count: plans.length }, { value: "subscribers", label: "Assinantes", count: subsTotal || subs.length }]}
              />
              <SearchInput label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tab === "plans" ? "Buscar plano" : "Nome ou e-mail do assinante"} className="sb-search" />
            </div>

            {tab === "plans" ? (
              <PlansGrid plans={shownPlans} subs={subs} loading={firstLoad} searching={q !== "" && plans.length > 0} onToggle={togglePlan} onCreate={() => setShowCreate(true)} />
            ) : (
              <SubscribersLedger subs={shownSubs} plans={plans} loading={firstLoad} searching={q !== "" && subs.length > 0} onSeePlans={() => setTab("plans")} />
            )}
            {subsTotal > subs.length && (
              <p className="sb-cap">Mostrando as {subs.length.toLocaleString("pt-BR")} assinaturas mais recentes de {subsTotal.toLocaleString("pt-BR")}. Os números do resumo contam só as que aparecem aqui.</p>
            )}
          </>
        )}
      </main>

      <NewPlanDialog open={showCreate} onOpenChange={setShowCreate} products={products ?? []} onCreate={handleCreate} />
    </CnRoot>
  );
}
