import { usePlatformScope } from "./scope";
import { AlertTriangle, ChevronRight, Coins, CreditCard, IdCard, Receipt, Users } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Avatar, Button, Card, CardHead, EmptyState, IconChip, MetricStrip, Money, SkeletonRows, StatusTag } from "@/components/kit";
import { waitingLabel } from "@/features/kyc/kycReviewModel";
import { ROLE_LABEL, greeting, int, type Portfolio, type SectionId } from "./staffPanelModel";
import "./staffPanel.css";

/** "2 reembolsos"; zero some da frase. */
const plural = (n: number, one: string, many: string) => (n <= 0 ? "" : `${int(n)} ${n === 1 ? one : many}`);
const day = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

/** Início do painel da equipe: números da carteira no período, verificações esperando e os sellers que mais venderam. */
export function PortfolioSection({ data, loading, range, onOpenSeller, onGo, name = null }: {
  data: Portfolio | null;
  loading: boolean;
  range: { from: Date; to: Date };
  onOpenSeller: (id: string) => void;
  onGo: (id: SectionId) => void;
  /** Primeiro nome de quem entrou; com ele o título vira a saudação ("Boa tarde, Victor"). */
  name?: string | null;
}) {
  const platform = usePlatformScope();
  const m = data?.metrics;
  const pending = loading ? "Carregando…" : "Indisponível";
  const risk = m ? m.refunds + m.chargebacks + m.med : 0;
  const canReview = !!data && (data.flags.approveKyc || data.flags.rejectKyc);
  const top = (data?.sellers ?? []).filter((s) => s.sales > 0).slice(0, 5);
  const busy = loading && !data;

  return (
    <div className="stp">
      <AdminPageHeader
        title={name ? `${greeting()}, ${name}` : platform ? "Visão geral" : "Sua carteira"}
        subtitle={platform ? `Todas as gateways clientes da sub e o que fizeram de ${day(range.from)} a ${day(range.to)}. O que você pode abrir e fazer depende das permissões que o dono marcou para você.` : `Gateways ligadas a você e o que fizeram de ${day(range.from)} a ${day(range.to)}. Só conta o que aconteceu depois que cada gateway entrou na sua carteira.`}
        status={data ? { tone: "neutral", label: ROLE_LABEL[data.role] } : undefined}
      />

      <MetricStrip label="Resumo da carteira" columns={4} items={[
        { label: "Gateways", icon: <Users />, tone: "blue", loading: busy, value: m ? int(m.sellers) : "—", foot: m ? (m.kycPending > 0 ? `${int(m.kycPending)} esperando verificação` : platform ? "contas na plataforma" : "todos na carteira") : pending, onClick: data ? () => onGo("sellers") : undefined },
        { label: "Vendas pagas", icon: <CreditCard />, tone: "sky", loading: busy, value: m ? int(m.sales) : "—", foot: m ? (m.sales > 0 ? <>ticket médio <Money value={m.ticket} /></> : "nenhuma no período") : pending, onClick: data?.flags.viewTransactions ? () => onGo("vendas") : undefined },
        { label: "Volume pago", icon: <Receipt />, tone: "teal", featured: true, loading: busy, value: m ? <Money size="lg" value={m.volume} /> : "—", foot: m ? "valor bruto das cobranças pagas" : pending },
        { label: "Contestações", icon: <AlertTriangle />, tone: risk > 0 ? "amber" : "slate", loading: busy, value: m ? int(risk) : "—",
          foot: m ? (risk > 0 ? [plural(m.refunds, "reembolso", "reembolsos"), plural(m.chargebacks, "chargeback", "chargebacks"), plural(m.med, "MED", "MED")].filter(Boolean).join(", ") : "nenhuma no período") : pending },
      ]} />

      <div className="stp-split">
        <Card className="stp-card">
          <CardHead title="Verificações esperando"
            description={canReview ? `Gateways${platform ? "" : " da carteira"} que enviaram documentos. Abra para conferir e decidir.` : `Gateways${platform ? "" : " da carteira"} que enviaram documentos. Quem decide é o dono, a não ser que ele libere a verificação para você.`} />
          {!data ? (
            busy ? <SkeletonRows rows={3} className="stp-pad" /> : <p className="stp-note">{pending}</p>
          ) : data.kycQueue.length === 0 ? (
            <EmptyState className="stp-empty" title="Nenhuma verificação esperando" text={platform ? "Quando uma gateway enviar os documentos, ele aparece aqui." : "Quando uma gateway da carteira enviar os documentos, ele aparece aqui."} />
          ) : (
            <ul className="stp-rows">
              {data.kycQueue.map((k) => (
                <li key={k.id}>
                  <button type="button" onClick={() => onOpenSeller(k.id)} className="stp-row">
                    <IconChip tone="amber"><IdCard /></IconChip>
                    <span className="stp-row-main"><b>{k.name}</b><small>{k.email ?? "Sem e-mail"}</small></span>
                    <span className="stp-row-end"><StatusTag tone="warn" size="sm">{k.submittedAt ? `enviado ${waitingLabel(k.submittedAt)}` : "em análise"}</StatusTag></span>
                    <ChevronRight className="stp-row-go" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="stp-card">
          <CardHead title="Quem mais movimentou" description={platform ? "Volume pago no período, entre todas as gateways." : "Volume pago no período, entre as gateways da carteira."}
            action={data ? <Button size="sm" variant="soft" onClick={() => onGo("sellers")}>Ver todos</Button> : undefined} />
          {!data ? (
            busy ? <SkeletonRows rows={4} className="stp-pad" /> : <p className="stp-note">{pending}</p>
          ) : top.length === 0 ? (
            <EmptyState className="stp-empty" title="Sem vendas pagas no período" text={data.metrics.sellers === 0 ? (platform ? "Ainda não há gateways cadastradas." : "Sua carteira ainda não tem gateways. O dono é quem liga gateways a você.") : "Troque o período no topo para ver outros dias."} />
          ) : (
            <ol className="stp-rows">
              {top.map((s, i) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpenSeller(s.id)} className="stp-row">
                    <span className="stp-rank" data-top={i < 3 || undefined} aria-hidden>{i + 1}</span>
                    <Avatar shape="soft" name={s.name} size="sm" />
                    <span className="stp-row-main"><b>{s.name}</b><small>{int(s.sales)} {s.sales === 1 ? "venda" : "vendas"}</small></span>
                    <span className="stp-row-end"><Money value={s.volume} /></span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {data?.role === "manager" && (
        <Card className="stp-card stp-commission">
          <CardHead title="Sua comissão" description={data.commissionPct !== null ? `${data.commissionPct.toLocaleString("pt-BR")}% da tarifa das cobranças pagas da carteira.` : "O dono ainda não definiu o seu percentual de comissão."}
            action={<Button size="sm" variant="soft" icon={<Coins />} onClick={() => onGo("comissao")}>Abrir</Button>} />
          <dl className="stp-figures">
            <div><dt>Disponível</dt><dd><Money size="lg" value={data.metrics.commissionBalance} /></dd></div>
            <div><dt>Gerada no período</dt><dd><Money size="lg" value={data.metrics.commissionGenerated} /></dd></div>
            <div><dt>Estornada no período</dt><dd><Money size="lg" value={data.metrics.commissionReversed} tone={data.metrics.commissionReversed > 0 ? "bad" : undefined} /></dd></div>
          </dl>
        </Card>
      )}
    </div>
  );
}
