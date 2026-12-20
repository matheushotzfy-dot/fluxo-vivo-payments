import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useFees } from "@/hooks/useQueryData";
import { Button, Card, CardFoot, CardHead, Icon, IconChip, Notice, RowList, Skeleton, StatusTag, formatBRL, type ChipTone, type IconName } from "@/components/kit";
import { useCardReleaseDays, useCustomFees } from "./useAccountData";
import { useMyReserve } from "@/features/admin-reserve/useMyReserve";
import { fmtDays, fmtPct, sellerHold, type ReserveMethod } from "@/features/admin-reserve/reserveModel";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/**
 * Resumo das taxas desta conta. A conta completa (com prazos) fica em Taxas e prazos; aqui a regra é a mesma:
 * valor combinado com a conta ganha do padrão da plataforma.
 */
export function FeesPanel() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const platform = useFees();
  const custom = useCustomFees(user?.id);
  const cardDays = useCardReleaseDays(user?.id).data;
  const reserve = useMyReserve(user?.id).data;
  /** "Retém 5% por 14 dias", só quando há retenção de verdade para essa forma de pagamento. */
  const hold = (m: ReserveMethod) => { const h = reserve ? sellerHold(reserve, m) : null; return h?.active ? `Retém ${fmtPct(h.pct)} por ${fmtDays(h.days)}` : undefined; };

  const loading = platform.isLoading || custom.isLoading;
  const failed = platform.isError || custom.isError;
  const base = (name: string, def = 0) => { const f = platform.data?.find((x) => x.name === name); return f ? Number(f.value) : def; };
  const c = custom.data;

  const rows: { key: string; label: string; icon: IconName; tone: ChipTone; value: string; extra?: string; off?: boolean; release?: string; hold?: string }[] = [
    { key: "pix", label: "Pix", icon: "pix", tone: "teal", off: profile?.pix_enabled === false, release: "Cai na hora", hold: hold("pix"), value: pct(c?.pix_percentage ?? base("Taxa PIX")), extra: formatBRL(c?.pix_fixed ?? base("Taxa Fixa PIX")) },
    { key: "card", label: "Cartão", icon: "card", tone: "blue", off: profile?.credit_card_enabled === false, release: cardDays ? `Cai em ${cardDays} ${cardDays === 1 ? "dia" : "dias"}` : undefined, hold: hold("card"), value: pct(c?.card_percentage ?? base("Taxa Cartão")), extra: formatBRL(c?.card_fixed ?? base("Taxa Fixa Cartão")) },
    { key: "boleto", label: "Boleto", icon: "boleto", tone: "amber", off: profile?.boleto_enabled === false, release: "Cai 1 dia depois de compensar", hold: hold("boleto"), value: pct(c?.boleto_percentage ?? base("Taxa Boleto Percentual")), extra: formatBRL(c?.boleto_fixed ?? base("Taxa Fixa Boleto", base("Taxa Boleto"))) },
    { key: "withdraw", label: "Saque", icon: "withdraw", tone: "navy", release: "Cobrado a cada saque", value: formatBRL(c?.withdrawal_fee ?? base("Taxa de Saque", 5)) },
  ];

  return (
    <Card as="section" aria-labelledby="account-fees" className="pf-fees">
      <CardHead
        title={<span id="account-fees">Suas taxas</span>}
        description="O que você paga em cada venda e em cada saque."
        action={!loading && !failed ? <StatusTag tone={c ? "info" : "neutral"} size="sm">{c ? "Personalizadas" : "Padrão"}</StatusTag> : undefined}
      />
      <div className="cn-card-body">
        {failed ? (
          <Notice tone="bad" title="Não conseguimos carregar suas taxas" actions={<Button size="sm" onClick={() => { void platform.refetch(); void custom.refetch(); }}>Tentar de novo</Button>} />
        ) : (
          <RowList
            className="pf-fees-list"
            items={rows.map((r) => ({
              key: r.key,
              lead: <IconChip tone={r.off ? "slate" : r.tone}><Icon name={r.icon} /></IconChip>,
              title: r.label,
              sub: r.off ? "Desativado na sua conta" : [r.release, r.hold].filter(Boolean).join(" · ") || undefined,
              end: loading ? <Skeleton width={70} height={16} /> : r.off ? <span className="pf-muted">—</span> : <span className="cn-num pf-fee">{r.value}</span>,
              endSub: !loading && !r.off && r.extra ? `+ ${r.extra}` : undefined,
            }))}
          />
        )}
      </div>
      <CardFoot className="pf-foot pf-foot--start">
        <Button asChild variant="soft" size="sm" iconEnd={<Icon name="arrow-right" size={15} />}><Link to="/financeiro/taxas">Taxas, prazos e retenção</Link></Button>
      </CardFoot>
    </Card>
  );
}
