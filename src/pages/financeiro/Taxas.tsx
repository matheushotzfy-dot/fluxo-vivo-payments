import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMyReserve } from "@/features/admin-reserve/useMyReserve";
import { fmtDays, fmtPct, sellerHold, type ReserveMethod } from "@/features/admin-reserve/reserveModel";
import { useFees } from "@/hooks/useQueryData";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, CnRoot, FeatureCard, Icon, IconChip, Money, Notice, PageHeader, RowList, Skeleton, StatusTag, formatBRL, type ChipTone, type IconName } from "@/components/kit";
import { SectionTabs } from "@/components/seller-ui/SectionTabs";
import "@/components/financeiro/financeiro.css";

type CustomFees = {
  pix_percentage: number | null;
  pix_fixed: number | null;
  card_percentage: number | null;
  card_fixed: number | null;
  boleto_percentage: number | null;
  boleto_fixed: number | null;
  transaction_percentage: number | null;
  transaction_fixed: number | null;
  withdrawal_fee: number | null;
};

interface Method {
  key: ReserveMethod;
  label: string;
  sub: string;
  icon: IconName;
  tone: ChipTone;
  percent: number;
  fixed: number;
  release: { value: string | null; note: string };
}

const pctParts = (v: number) => {
  const [int, dec] = v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(",");
  return { int, dec };
};
const rise = (d: number) => ({ "--d": d }) as CSSProperties;

/** Linha "rótulo → valor" de dentro do cartão de cada forma de pagamento. */
function FeeRow({ icon, label, value, note, loading }: { icon: ReactNode; label: string; value: ReactNode; note?: ReactNode; loading?: boolean }) {
  return (
    <div className="fn-fee-row">
      <span className="fn-fee-row-ic" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="fn-fee-row-l">{label}</p>
        {loading ? <Skeleton width={90} height={18} style={{ marginTop: 4 }} /> : <p className="fn-fee-row-v">{value}</p>}
        {note && !loading && <p className="fn-fee-row-n">{note}</p>}
      </div>
    </div>
  );
}

export default function Taxas() {
  const { user } = useAuth();
  const { data: fees = [], isLoading: feesLoading, isError: feesError, refetch: refetchFees } = useFees();
  const [custom, setCustom] = useState<CustomFees | null>(null);
  const [customLoading, setCustomLoading] = useState(true);
  const [customError, setCustomError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const reserve = useMyReserve(user?.id);
  // undefined = carregando, null = não deu para ler
  const [cardDays, setCardDays] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    if (!user?.id) return;
    let ignore = false;
    setCustomError(false);
    setCustomLoading(true);
    supabase
      .from("custom_user_fees")
      .select("pix_percentage, pix_fixed, card_percentage, card_fixed, boleto_percentage, boleto_fixed, transaction_percentage, transaction_fixed, withdrawal_fee")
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

  // Prazo do cartão: o que vale para a sua conta (ajuste individual, senão o da plataforma).
  useEffect(() => {
    if (!user?.id) return;
    let ignore = false;
    setCardDays(undefined);
    supabase.rpc("get_my_card_release_days" as never).then(({ data, error }) => {
      if (ignore) return;
      setCardDays(!error && typeof data === "number" ? data : null);
    });
    return () => { ignore = true; };
  }, [user?.id, reloadKey]);

  const platformFee = (exactName: string, def = 0) => {
    const f = fees.find((f) => f.name === exactName);
    return f ? Number(f.value) : def;
  };

  const methods: Method[] = [
    { key: "pix", label: "Pix", sub: "O cliente paga na hora", icon: "pix", tone: "teal", percent: custom?.pix_percentage ?? platformFee("Taxa PIX", 0), fixed: custom?.pix_fixed ?? platformFee("Taxa Fixa PIX", 0), release: { value: "Na hora", note: "Assim que o pagamento é aprovado" } },
    {
      key: "card", label: "Cartão", sub: "Crédito em até 12x", icon: "card", tone: "blue",
      percent: custom?.card_percentage ?? platformFee("Taxa Cartão", 0), fixed: custom?.card_fixed ?? platformFee("Taxa Fixa Cartão", 0),
      release: { value: cardDays ? `D+${cardDays}` : null, note: cardDays === null ? "Não foi possível carregar o prazo" : "Contado a partir da venda" },
    },
    {
      key: "boleto", label: "Boleto", sub: "Compensa em até 3 dias úteis", icon: "boleto", tone: "amber",
      percent: custom?.boleto_percentage ?? platformFee("Taxa Boleto Percentual", 0), fixed: custom?.boleto_fixed ?? platformFee("Taxa Fixa Boleto", platformFee("Taxa Boleto", 0)),
      release: { value: "D+1", note: "Depois da compensação" },
    },
  ];
  const withdrawFee = custom?.withdrawal_fee ?? platformFee("Taxa de Saque", 5);

  const loading = feesLoading || customLoading;
  const failed = customError || feesError;
  const personalized = Boolean(custom);

  return (
    <CnRoot area="seller">
      <main className="cn-page fn-page">
        <PageHeader
          className="cn-rise"
          stack
          title="Taxas e prazos"
          subtitle={<>O que você paga em cada venda, quando o dinheiro fica disponível e <b>quanto custa sacar</b>.</>}
          status={!loading && !failed ? <StatusTag tone={personalized ? "ok" : "neutral"}>{personalized ? "Taxas da sua conta" : "Padrão da plataforma"}</StatusTag> : undefined}
        />
        <SectionTabs section="money" className="flex min-w-0 cn-rise" />

        {failed && (
          <Notice tone="bad" title={customError ? "Não conseguimos carregar as taxas da sua conta" : "Não conseguimos carregar as taxas da plataforma"}
            actions={<Button size="sm" onClick={() => { setReloadKey((k) => k + 1); void refetchFees(); }}>Tentar de novo</Button>}>
            {customError ? "Os valores abaixo podem não ser os que você paga." : "Os valores abaixo podem estar incompletos."}
          </Notice>
        )}

        <section className="cn-grid fn-fees" aria-label="Taxas por forma de pagamento">
          {methods.map((m, i) => {
            const p = pctParts(m.percent);
            const hold = reserve.data ? sellerHold(reserve.data, m.key) : null;
            return (
              <Card as="article" key={m.key} className="cn-col-4 fn-fee cn-rise" data-tone={m.tone} style={rise(i + 1)} aria-labelledby={`fn-fee-${m.key}`}>
                <span className="fn-fee-mark" aria-hidden><Icon name={m.icon} size={160} /></span>
                <header className="fn-fee-head">
                  <IconChip tone={m.tone} size="lg"><Icon name={m.icon} /></IconChip>
                  <div className="min-w-0">
                    <h2 id={`fn-fee-${m.key}`} className="cn-h2">{m.label}</h2>
                    <p className="cn-small cn-muted">{m.sub}</p>
                  </div>
                </header>

                <div className="fn-fee-n">
                  {loading ? <Skeleton width={150} height={54} /> : (
                    <p className="fn-fee-pct" aria-label={`${fmtPct(m.percent)} por venda`}>{p.int}<span>,{p.dec}%</span></p>
                  )}
                  {!loading && <p className="fn-fee-plus">{m.fixed > 0 ? <>+ <Money value={m.fixed} /> por venda</> : "sem taxa fixa por venda"}</p>}
                </div>

                <div className="fn-fee-rows">
                  <FeeRow icon={<Icon name="calendar" size={18} />} label="Dinheiro disponível" loading={m.key === "card" && cardDays === undefined}
                    value={m.release.value ?? "—"} note={m.release.note} />
                  <FeeRow icon={<Icon name="shield" size={18} />} label="Retenção" loading={reserve.isLoading}
                    value={!hold ? "—" : hold.active ? <>{fmtPct(hold.pct)} <small>por {fmtDays(hold.days)}</small></> : "Sem retenção"}
                    note={!hold ? "Não foi possível carregar a retenção" : hold.active ? "Essa parte de cada venda cai no saldo depois do prazo" : "Nada fica guardado além do prazo acima"} />
                </div>
              </Card>
            );
          })}
        </section>

        <div className="cn-grid fn-fees-foot">
          <FeatureCard
            className="cn-col-5 fn-fee-wd cn-rise"
            title="Taxa de saque"
            description="Valor fixo de cada pedido de saque por Pix. Sai do valor que você pede."
            action={<Button size="sm" variant="soft" asChild><Link to="/financeiro/saques">Ir para saques</Link></Button>}
          >
            <div className="fn-fee-wd-n">
              {loading ? <Skeleton width={140} height={46} style={{ opacity: .3 }} /> : <Money size="xl" value={withdrawFee} />}
              <span><b>por saque</b>{personalized && custom?.withdrawal_fee != null ? "taxa combinada com a sua conta" : "taxa padrão da plataforma"}</span>
            </div>
          </FeatureCard>

          <Card pad className="cn-col-7 fn-howto cn-rise" aria-labelledby="fn-howto-h">
            <h2 id="fn-howto-h" className="cn-h2">Como o custo é calculado</h2>
            <RowList items={[
              { key: "pct", lead: <IconChip tone="blue"><Icon name="tag" /></IconChip>, title: "Percentual mais a taxa fixa", sub: "É o que você paga em cada venda, somado." },
              { key: "rel", lead: <IconChip tone="sky"><Icon name="calendar" /></IconChip>, title: "O prazo conta a partir da venda", sub: "Depois dele o valor aparece em Disponível para saque." },
              { key: "res", lead: <IconChip tone="teal"><Icon name="shield" /></IconChip>, title: "Retenção é uma parte guardada", sub: "Ela cai no saldo sozinha quando o prazo da retenção termina." },
            ]} />
            <p className="fn-howto-foot">
              Vende mais de {formatBRL(100000)} por mês? <Link to="/suporte" className="cn-link">Fale com o suporte</Link> e peça uma proposta.
            </p>
          </Card>
        </div>
      </main>
    </CnRoot>
  );
}
