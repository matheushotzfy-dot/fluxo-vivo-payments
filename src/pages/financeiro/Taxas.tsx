import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, Barcode, CalendarClock, CreditCard, Gauge, ShieldCheck } from "lucide-react";
import { useMyReserve } from "@/features/admin-reserve/useMyReserve";
import { fmtDays, fmtPct, sellerHold } from "@/features/admin-reserve/reserveModel";
import { useFees } from "@/hooks/useQueryData";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, Money, Notice, PageHeader, Skeleton, StatusTag } from "@/components/kit";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import "@/components/financeiro/financeiro.css";
import "./taxas.css";

type CustomFees = {
  pix_percentage: number | null;
  pix_fixed: number | null;
  card_percentage: number | null;
  card_fixed: number | null;
  boleto_percentage: number | null;
  boleto_fixed: number | null;
  withdrawal_fee: number | null;
};

const pctParts = (v: number) => {
  const [int, dec] = v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(",");
  return { int, dec };
};
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Linha "rótulo → valor" com fio entre as linhas (lista de limites e regras). */
function Line({ icon, label, note, value, loading }: { icon: ReactNode; label: string; note?: ReactNode; value: ReactNode; loading?: boolean }) {
  return (
    <li className="tx-line">
      <span className="cn-chipic" data-tone="neutral">{icon}</span>
      <span className="tx-line-t"><b>{label}</b>{note && <small>{note}</small>}</span>
      <span className="tx-line-v">{loading ? <Skeleton width={90} height={18} /> : value}</span>
    </li>
  );
}

/**
 * Taxas e limites da conta. A CoinPag Sub é só Pix: aqui aparecem a taxa do Pix recebido, a do saque (o único Pix
 * enviado que existe hoje), a reserva e o limite por cobrança. Cartão e boleto ainda têm linha no banco (herança da
 * gateway), então aparecem só como "Não disponível nesta conta", sem número.
 * A taxa de saque mostrada é a mesma que o gatilho do banco cobra (a combinada com a conta vence a da plataforma).
 */
export default function Taxas() {
  const { user } = useAuth();
  const { data: fees = [], isLoading: feesLoading, isError: feesError, refetch: refetchFees } = useFees();
  const [custom, setCustom] = useState<CustomFees | null>(null);
  const [customLoading, setCustomLoading] = useState(true);
  const [customError, setCustomError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const reserve = useMyReserve(user?.id);
  // undefined = carregando, null = não deu para ler
  const [maxTicket, setMaxTicket] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    if (!user?.id) return;
    let ignore = false;
    setCustomError(false);
    setCustomLoading(true);
    supabase
      .from("custom_user_fees")
      .select("pix_percentage, pix_fixed, card_percentage, card_fixed, boleto_percentage, boleto_fixed, withdrawal_fee")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (ignore) return;
        setCustomLoading(false);
        if (error) { setCustomError(true); return; }
        setCustom(data ?? null);
      });
    return () => { ignore = true; };
  }, [user?.id, reloadKey]);

  // Valor máximo por cobrança: o limite da conta (individual, senão o da plataforma).
  useEffect(() => {
    if (!user?.id) return;
    let ignore = false;
    setMaxTicket(undefined);
    supabase.rpc("get_my_max_ticket" as never).then(({ data, error }) => {
      if (ignore) return;
      setMaxTicket(!error && typeof data === "number" && data > 0 ? data : null);
    });
    return () => { ignore = true; };
  }, [user?.id, reloadKey]);

  const platformFee = (exactName: string, def = 0) => {
    const f = fees.find((f) => f.name === exactName);
    return f ? Number(f.value) : def;
  };

  const pixPct = custom?.pix_percentage ?? platformFee("Taxa PIX", 0);
  const pixFixed = custom?.pix_fixed ?? platformFee("Taxa Fixa PIX", 0);
  const withdrawFee = custom?.withdrawal_fee ?? platformFee("Taxa de Saque", 5);
  const pixHold = reserve.data ? sellerHold(reserve.data, "pix") : null;

  const loading = feesLoading || customLoading;
  const failed = customError || feesError;
  const personalized = Boolean(custom);
  const p = pctParts(pixPct);

  return (
    <CnRoot area="seller">
      <main className="cn-page fn-page tx-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Taxas e limites"
          subtitle="Quanto custa cada Pix que entra, cada saque para a conta da empresa e até quanto a conta pode cobrar."
          status={!loading && !failed ? <StatusTag tone={personalized ? "ok" : "neutral"}>{personalized ? "Condição da sua conta" : "Padrão da plataforma"}</StatusTag> : undefined}
        />
        <SectionTabs section="money" className="flex min-w-0 cn-rise" />

        {failed && (
          <Notice tone="bad" title={customError ? "Não conseguimos carregar as taxas da sua conta" : "Não conseguimos carregar as taxas da plataforma"}
            actions={<Button size="sm" onClick={() => { setReloadKey((k) => k + 1); void refetchFees(); }}>Tentar de novo</Button>}>
            {customError ? "Os valores abaixo podem não ser os que a sua conta paga." : "Os valores abaixo podem estar incompletos."}
          </Notice>
        )}

        <section className="cn-grid tx-cards" aria-label="Taxas da conta">
          <Card as="article" className="cn-col-4 tx-card tx-card--main cn-rise" style={rise(1)} aria-labelledby="tx-in">
            <header className="tx-card-h">
              <span className="cn-chipic" data-size="lg"><ArrowDownLeft aria-hidden /></span>
              <div><h2 id="tx-in">Pix recebido</h2><p>Por cobrança paga</p></div>
            </header>
            {loading ? <Skeleton width={160} height={56} /> : (
              <p className="tx-big" aria-label={`${fmtPct(pixPct)} por cobrança paga`}>{p.int}<span>,{p.dec}%</span></p>
            )}
            {!loading && <p className="tx-plus">{pixFixed > 0 ? <>+ <Money value={pixFixed} /> fixo por cobrança</> : "sem valor fixo por cobrança"}</p>}
            <p className="tx-foot">Sai do valor recebido, antes de entrar no saldo.</p>
          </Card>

          <Card as="article" className="cn-col-4 tx-card cn-rise" style={rise(2)} aria-labelledby="tx-out">
            <header className="tx-card-h">
              <span className="cn-chipic" data-size="lg" data-tone="neutral"><ArrowUpRight aria-hidden /></span>
              <div><h2 id="tx-out">Saque (Pix enviado)</h2><p>Para a conta da empresa</p></div>
            </header>
            {loading ? <Skeleton width={160} height={56} /> : <p className="tx-big tx-big--money"><Money size="xl" value={withdrawFee} /></p>}
            {!loading && <p className="tx-plus">{personalized && custom?.withdrawal_fee != null ? "valor combinado com a sua conta" : "valor padrão da plataforma"}</p>}
            <p className="tx-foot">Fixo por pedido. Sai do valor pedido: você vê quanto chega antes de confirmar.</p>
          </Card>

          <Card as="article" className="cn-col-4 tx-card cn-rise" style={rise(3)} aria-labelledby="tx-res">
            <header className="tx-card-h">
              <span className="cn-chipic" data-size="lg" data-tone="neutral"><ShieldCheck aria-hidden /></span>
              <div><h2 id="tx-res">Reserva de risco</h2><p>Parte do Pix recebido</p></div>
            </header>
            {reserve.isLoading ? <Skeleton width={160} height={56} /> : !pixHold ? (
              <p className="tx-big tx-big--muted">—</p>
            ) : pixHold.active ? (
              <p className="tx-big">{pctParts(pixHold.pct).int}<span>,{pctParts(pixHold.pct).dec}%</span></p>
            ) : <p className="tx-big tx-big--text">Sem reserva</p>}
            {!reserve.isLoading && <p className="tx-plus">{!pixHold ? "não foi possível carregar" : pixHold.active ? `guardado por ${fmtDays(pixHold.days)}` : "nada fica guardado"}</p>}
            <p className="tx-foot">{pixHold?.active ? "Não é taxa: cai inteira no saldo quando o prazo termina." : "Se a equipe definir uma reserva, ela aparece aqui antes de valer."}</p>
          </Card>
        </section>

        <div className="cn-grid tx-bottom">
          <Card className="cn-col-7 tx-list cn-rise" style={rise(4)} aria-labelledby="tx-lim">
            <div className="tx-list-h">
              <div><h2 id="tx-lim" className="cn-sec-title">Limites e prazos</h2><p>O que vale hoje para a sua conta.</p></div>
              <Link to="/suporte?novo=payouts" className="cn-sec-link">Pedir aumento de limite</Link>
            </div>
            <ul>
              <Line icon={<Gauge aria-hidden />} label="Valor máximo por cobrança" note="Acima disso a cobrança é recusada."
                loading={maxTicket === undefined} value={maxTicket ? <Money value={maxTicket} /> : <span className="tx-muted">indisponível</span>} />
              <Line icon={<CalendarClock aria-hidden />} label="Pix recebido no saldo" note="Assim que o pagamento é confirmado."
                value={<b>Na hora</b>} />
              <Line icon={<ShieldCheck aria-hidden />} label="Reserva de risco" note={pixHold?.active ? "Volta ao saldo sozinha no fim do prazo." : "Nenhuma parte fica guardada."}
                loading={reserve.isLoading} value={!pixHold ? <span className="tx-muted">—</span> : pixHold.active ? <b>{fmtPct(pixHold.pct)} por {fmtDays(pixHold.days)}</b> : <b>Sem reserva</b>} />
            </ul>
          </Card>

          <Card className="cn-col-5 tx-list cn-rise" style={rise(5)} aria-labelledby="tx-other">
            <div className="tx-list-h">
              <div><h2 id="tx-other" className="cn-sec-title">Outras formas de pagamento</h2><p>A CoinPag Sub opera só com Pix.</p></div>
            </div>
            <ul>
              <Line icon={<CreditCard aria-hidden />} label="Cartão de crédito" value={<span className="cn-st">Não disponível nesta conta</span>} />
              <Line icon={<Barcode aria-hidden />} label="Boleto" value={<span className="cn-st">Não disponível nesta conta</span>} />
            </ul>
            <p className="tx-note">Precisa de outra condição? <Link to="/suporte?novo=payouts" className="cn-link">Fale com o seu gerente</Link>.</p>
          </Card>
        </div>
      </main>
    </CnRoot>
  );
}
