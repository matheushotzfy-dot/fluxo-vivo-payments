import { useEffect, useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, StickyNote, CreditCard, Landmark } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardHead, CnRoot, EmptyState, ErrorState, MetricStrip, SkeletonRows } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { friendlyError } from "@/lib/friendlyError";
import { uniqueChannelName } from "@/lib/realtime";
import { ExportPanel } from "./ExportPanel";
import { NotesPanel } from "./NotesPanel";
import { PausePanel } from "./PausePanel";
import { ToolsHistory } from "./ToolsHistory";
import { OVERVIEW_KEY, callRpc, useRefreshTools } from "./toolsApi";
import { SWITCH_COPY, heroStatus, parseTools, type Period } from "./toolsModel";
import "./tools.css";

/** Ferramentas de emergência e de apoio da equipe: pausar pagamentos e saques, exportar dados e anotar sobre sellers. Só administrador. */
export default function ToolsCenter({ isAdmin = true, dateRange }: { isAdmin?: boolean; dateRange: Period }) {
  if (!isAdmin) return <CnRoot area="admin"><Card pad><EmptyState title="As ferramentas são do administrador" text="Peça ao administrador para pausar operações, exportar dados ou registrar notas." /></Card></CnRoot>;
  return <CnRoot area="admin"><Center dateRange={dateRange} /></CnRoot>;
}

function Center({ dateRange }: { dateRange: Period }) {
  const refresh = useRefreshTools();
  const q = useQuery({
    queryKey: [...OVERVIEW_KEY],
    queryFn: async () => parseTools(await callRpc("get_admin_tools")),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  // outra pessoa da equipe pausou ou liberou: atualiza, mas espera a rajada passar
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(refresh, 800); };
    const ch = supabase.channel(uniqueChannelName("admin-tools-center"))
      .on("postgres_changes", { event: "*", schema: "public", table: "platform_settings" }, bump)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "seller_notes" }, bump)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = q.data;
  const status = useMemo(() => heroStatus(data, q.isError), [data, q.isError]);
  const loaded = !!data;
  const pending = q.isError ? "Indisponível" : "Carregando…";
  const n = (v: number) => (loaded ? v.toLocaleString("pt-BR") : "—");
  const pay = data?.switches.payments;
  const wd = data?.switches.withdrawals;

  return (
    <div className="tl">
      <AdminPageHeader title="Ferramentas" status={status}
        subtitle="Pause pagamentos ou saques numa emergência, exporte dados com registro na auditoria e deixe notas internas sobre as gateways." />

      <MetricStrip label="Resumo das ferramentas" columns={4} items={[
        { label: "Pagamentos", icon: <CreditCard />, tone: pay?.paused ? "coral" : "teal", featured: true, loading: q.isPending,
          value: loaded && pay ? (pay.paused ? SWITCH_COPY.payments.pausedWord : SWITCH_COPY.payments.openWord) : "—",
          foot: loaded ? (pay?.paused ? "nenhuma venda real é registrada" : "vendas reais liberadas") : pending },
        { label: "Saques", icon: <Landmark />, tone: wd?.paused ? "coral" : "teal", loading: q.isPending,
          value: loaded && wd ? (wd.paused ? SWITCH_COPY.withdrawals.pausedWord : SWITCH_COPY.withdrawals.openWord) : "—",
          foot: loaded ? (wd?.paused ? "novos pedidos bloqueados" : "pedidos liberados") : pending },
        { label: "Notas", icon: <StickyNote />, tone: "amber", loading: q.isPending, value: n(data?.program.notes ?? 0), foot: loaded ? "sobre gateways, só a equipe vê" : pending },
        { label: "Exportações", icon: <Download />, tone: "blue", loading: q.isPending, value: n(data?.program.exports30d ?? 0), foot: loaded ? "nos últimos 30 dias" : pending },
      ]} />

      {q.isError && !data ? (
        <Card pad><ErrorState title="Não foi possível carregar as ferramentas." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} /></Card>
      ) : q.isPending || !data ? (
        <Card pad aria-busy="true"><SkeletonRows rows={5} /><span className="cn-sr">Carregando as ferramentas…</span></Card>
      ) : (
        <>
          <section aria-label="Pausas de emergência" className="tl-sec">
            <div className="cn-section-head"><div><h2 className="cn-h2">Pausas de emergência</h2><p>Valem no banco na hora: não é só a tela que para.</p></div></div>
            <PausePanel data={data} onChanged={refresh} />
          </section>

          <div className="tl-pair">
            <Card className="tl-card">
              <CardHead title="Exportar dados" description="Pelo servidor, em páginas, com registro na auditoria. Sem CPF nem telefone de cliente." />
              <div className="tl-body"><ExportPanel period={dateRange} /></div>
            </Card>
            <Card className="tl-card">
              <CardHead title="Notas sobre gateways" description="Só a equipe vê. Não se edita nem se apaga." />
              <div className="tl-body"><NotesPanel /></div>
            </Card>
          </div>

          <Card className="tl-card">
            <CardHead title="Histórico" description="Toda pausa, nota e exportação é gravada na auditoria no momento em que acontece. Aqui ficam as últimas 25." />
            <div className="tl-body"><ToolsHistory history={data.history} /></div>
          </Card>
        </>
      )}
    </div>
  );
}
