import { useMemo, useState } from "react";
import { CalendarClock, CalendarDays, CircleCheck, Lock, Sunrise } from "lucide-react";
import { CnRoot, Money, PageHeader } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { Facts, ImplNote, ListCard, MoList, NUM, Pills, SidePanel, St, SummaryCards, Who, brl, fmtData, type MoRow } from "@/components/sub-money/parts";
import { AGENDA_MOTIVO, AGENDA_STATUS, agendaPorDia, diaSP, totaisAgenda } from "@/features/sub/agendaModel";
import { useAgenda } from "@/features/sub/useSubMoney";
import type { AgendaItem } from "@/features/sub/moneyTypes";

const WD = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" });
const DM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });
const MON = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", month: "short" });
const fromKey = (k: string) => new Date(`${k}T12:00:00-03:00`);
function diaLabel(k: string): string {
  const today = diaSP(new Date());
  const tomorrow = diaSP(new Date(Date.now() + 86_400_000));
  if (k === today) return "Hoje";
  if (k === tomorrow) return "Amanhã";
  const d = fromKey(k);
  const w = WD.format(d).replace(".", "");
  return `${w.charAt(0).toUpperCase()}${w.slice(1)}, ${DM.format(d).replace(".", "")}`;
}

/** Liquidação: a agenda do que cai no saldo e quando, o que está retido e o que já foi liberado. */
export default function Liquidacao() {
  const { hidden } = usePrivacyMode();
  const q = useAgenda();
  const vitrine = q.source === "vitrine";
  const [aba, setAba] = useState<"agenda" | "liberados">("agenda");
  const [open, setOpen] = useState<AgendaItem | null>(null);
  const itens = q.data?.itens ?? [];
  const totais = useMemo(() => totaisAgenda(itens), [itens]);
  const dias = useMemo(() => agendaPorDia(itens), [itens]);
  const liberados = useMemo(() => itens.filter((i) => i.status === "liberada" || i.status === "usada_med").sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")), [itens]);
  const loading = q.loading || (!q.data && !q.error);

  // Próximos 14 dias para o calendário.
  const cal = useMemo(() => {
    const map = new Map(dias.filter((d) => d.dia).map((d) => [d.dia!, d.total]));
    const out = Array.from({ length: 14 }, (_, i) => { const k = diaSP(new Date(Date.now() + i * 86_400_000)); return { k, v: map.get(k) ?? 0 }; });
    const max = Math.max(1, ...out.map((x) => x.v));
    return out.map((x) => ({ ...x, h: x.v / max }));
  }, [dias]);

  const row = (it: AgendaItem): MoRow => {
    const s = AGENDA_STATUS[it.status];
    return {
      key: it.id, onOpen: () => setOpen(it),
      lead: <Who icon={<span className="cn-chipic" data-round data-tone={it.status === "retida" ? "warn" : it.status === "liberada" ? "ok" : it.status === "usada_med" ? "bad" : undefined} aria-hidden>{it.status === "retida" ? <Lock /> : <CalendarClock />}</span>}
        title={<span className="cn-v">{hidden ? "••••" : it.origem}</span>} sub={AGENDA_MOTIVO[it.motivo]} />,
      mid: [<span key="s">{it.subconta?.id ?? "Principal"}</span>, <span key="d" className="cn-num">{it.data ? fmtData(it.data) : "Sem data"}</span>],
      status: <St tone={s.tone}>{s.label}</St>,
      end: <span className="cn-v">{hidden ? "••••" : brl(it.valor, false).replace("R$ ", "")}</span>,
    };
  };

  return (
    <CnRoot area="seller" as="main" className="cn-page mo-page" hideValues={hidden}>
      <Seo title="Liquidação | CoinPag Sub" description="Quando cada valor recebido fica disponível no saldo." path="/liquidacao" noindex />
      <PageHeader stack title="Liquidação" subtitle="Quando cada valor recebido fica disponível no saldo, e o que está retido." />

      <SummaryCards loading={loading} error={q.error && !q.data} onRetry={q.refetch} items={[
        { key: "h", label: "A liberar hoje", icon: Sunrise, value: <Money size="lg" value={totais.hoje} hidden={hidden} />, foot: totais.hoje === 0 && dias[0]?.dia ? `Próxima: ${diaLabel(dias[0].dia).toLowerCase()}` : vitrine ? "Às 06:00, todo dia" : "Pela reserva da conta" },
        { key: "7", label: "Próximos 7 dias", icon: CalendarDays, tone: "neutral", value: <Money size="lg" value={totais.d7} hidden={hidden} />, foot: "Contando hoje" },
        { key: "30", label: "Próximos 30 dias", icon: CalendarClock, tone: "neutral", value: <Money size="lg" value={totais.d30} hidden={hidden} />, foot: totais.semData > 0 ? <span className="cn-v">+ {brl(totais.semData, hidden)} sem data</span> : "Tudo com data" },
        { key: "r", label: "Retido", icon: Lock, tone: "warn", value: <Money size="lg" value={totais.retido} hidden={hidden} />, foot: vitrine ? "Em análise pela CoinPag Sub" : "Retenção cautelar: em implantação" },
      ]} />

      {!loading && !q.error && (
        <section className="lq-cal cn-card" aria-label="Próximos 14 dias">
          <div className="mo-card-hd"><div><h2 className="mo-card-t">Próximos 14 dias</h2><p className="mo-card-s">Quanto cai no saldo disponível em cada dia</p></div></div>
          <ol className="lq-days">
            {cal.map((d) => (
              <li key={d.k} data-on={d.v > 0 || undefined} data-today={d.k === cal[0]!.k || undefined}>
                <span className="lq-wd">{d.k === cal[0]!.k ? "Hoje" : WD.format(fromKey(d.k)).replace(".", "")}</span>
                <span className="lq-dn">{d.k.slice(8)}</span>
                <span className="lq-bar" aria-hidden><i style={{ height: `${Math.max(d.v > 0 ? 8 : 0, d.h * 100)}%` }} /></span>
                <span className="lq-v cn-v cn-num">{d.v > 0 ? (hidden ? "••••" : d.v >= 1e3 ? `${(d.v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : NUM.format(Math.round(d.v))) : "—"}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <ListCard
        title={aba === "agenda" ? "Agenda" : "Liberados nos últimos 30 dias"}
        sub={aba === "agenda" ? (q.data?.capped ? "Mostrando parte dos valores: a conta tem muitos itens presos." : "Previstos e retidos, por dia") : "O que já caiu no saldo"}
        tools={vitrine ? <Pills label="Mostrar" value={aba} onChange={setAba} items={[{ value: "agenda", label: "A liberar" }, { value: "liberados", label: "Liberados", count: liberados.length }]} /> : undefined}
        foot={!vitrine ? <p className="cn-small cn-muted">Valores vêm da reserva de cada Pix recebido (o dia em que cada parte sai). Agenda por subconta e histórico de liberações: em implantação.</p> : undefined}
      >
        {aba === "agenda" ? (
          loading || q.error || dias.length === 0 ? (
            <MoList caption="Agenda" head={[]} cols="1fr" rows={[]} loading={loading} error={q.error && !q.data} onRetry={q.refetch}
              empty={<><span className="cn-chipic" data-tone="ok" aria-hidden><CircleCheck /></span><p><b>Nada a liberar.</b></p><p className="cn-muted">Seus recebimentos ficam disponíveis na hora.</p></>} />
          ) : (
            <div className="lq-groups">
              {dias.map((d) => (
                <section key={d.dia ?? "sem"} className="lq-group" aria-label={d.dia ? diaLabel(d.dia) : "Sem data definida"}>
                  <header className="lq-gh">
                    <span className="lq-gd" aria-hidden>{d.dia ? <><b>{d.dia.slice(8)}</b><small>{MON.format(fromKey(d.dia)).replace(".", "")}</small></> : <Lock />}</span>
                    <span className="lq-gt"><b>{d.dia ? diaLabel(d.dia) : "Sem data definida"}</b><small>{NUM.format(d.itens.length)} {d.itens.length === 1 ? "item" : "itens"}{d.dia && vitrine ? ", às 06:00" : ""}</small></span>
                    <b className="lq-gv cn-v cn-num">{brl(d.total, hidden)}</b>
                  </header>
                  <MoList caption={`Itens de ${d.dia ? diaLabel(d.dia) : "sem data"}`} head={["Origem", "Subconta", "Data", "Situação", "Valor (R$)"]}
                    cols="minmax(220px,1.6fr) 100px 110px 210px 130px" rows={d.itens.slice(0, 50).map(row)} empty={null} className="lq-list" />
                </section>
              ))}
            </div>
          )
        ) : (
          <MoList caption="Liberados" head={["Origem", "Subconta", "Data", "Situação", "Valor (R$)"]} cols="minmax(220px,1.6fr) 100px 110px 210px 130px"
            rows={liberados.map(row)} empty={<><p><b>Nada liberado nos últimos 30 dias.</b></p></>} />
        )}
      </ListCard>

      {!vitrine && !loading && (
        <ImplNote title="Política de liberação por subconta">
          Reserva por subconta, prazo D+N para cliente novo e retenção cautelar com motivo entram junto com as subcontas. Hoje vale a reserva da conta, que você vê em Taxas.
        </ImplNote>
      )}

      <SidePanel open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} title={open ? AGENDA_STATUS[open.status].label : ""} description={open?.data ? `Previsto para ${fmtData(open.data)}` : "Sem data definida"}>
        {open && (
          <>
            <div className="mo-dhero">
              <div className="mo-dhero-top"><span className="cn-chipic" aria-hidden><CalendarClock /></span><St tone={AGENDA_STATUS[open.status].tone}>{AGENDA_STATUS[open.status].label}</St></div>
              <span className="mo-dhero-v cn-v">{brl(open.valor, hidden)}</span>
              <p>{open.origem}</p>
            </div>
            <Facts items={[
              { label: "Motivo", value: AGENDA_MOTIVO[open.motivo] },
              { label: "Subconta", value: open.subconta ? `${open.subconta.nome} (${open.subconta.id})` : "Conta principal" },
              { label: "Data", value: open.data ? fmtData(open.data) : "Sem data definida" },
              open.qtd ? { label: "Cobranças somadas", value: NUM.format(open.qtd) } : null,
              { label: "ID", value: open.id, mono: true },
            ]} />
            {open.status === "retida" && <p className="cn-small cn-muted">A data fica suspensa enquanto a equipe CoinPag Sub analisa. Você recebe um aviso quando liberar.</p>}
            {open.status === "usada_med" && <p className="cn-small cn-muted">Esta reserva cobriu uma devolução por MED. Veja em MED.</p>}
          </>
        )}
      </SidePanel>
    </CnRoot>
  );
}
