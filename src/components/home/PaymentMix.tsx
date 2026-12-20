import { Card, CardHead, Icon, IconChip, MixBar, RowList, type ChipTone, type IconName, type MixPart } from "@/components/kit";
import { pctText } from "./homeMath";

export interface PaymentMixProps {
  pix: { approved: number; total: number };
  card: { approved: number; total: number };
  boleto: { approved: number; total: number };
  loading: boolean;
  className?: string;
}

const ROWS: Array<{ key: "pix" | "card" | "boleto"; label: string; icon: IconName; tone: ChipTone; mix?: MixPart["tone"] }> = [
  { key: "pix", label: "Pix", icon: "pix", tone: "teal", mix: "teal" },
  { key: "card", label: "Cartão", icon: "card", tone: "blue" },
  { key: "boleto", label: "Boleto", icon: "boleto", tone: "amber", mix: "amber" },
];

/** Como te pagaram no período: a parte de cada forma nas vendas pagas e a aprovação de cada uma. */
export function PaymentMix(p: PaymentMixProps) {
  const paid = p.pix.approved + p.card.approved + p.boleto.approved;
  const rows = ROWS.filter((r) => p[r.key].total > 0);
  return (
    <Card pad className={p.className}>
      <CardHead title="Como te pagaram" description="Vendas pagas no período, por forma" />
      {p.loading ? (
        <div className="hm-mix-load" aria-hidden><span className="cn-skel" style={{ height: 14 }} /><span className="cn-skel" style={{ height: 120 }} /></div>
      ) : paid === 0 && rows.length === 0 ? (
        <p className="hm-mix-empty cn-small cn-muted">Sem cobranças no período. A divisão entre Pix, cartão e boleto aparece aqui.</p>
      ) : (
        <>
          <MixBar className="hm-mix-bar" label="Formas de pagamento das vendas pagas"
            parts={ROWS.filter((r) => p[r.key].approved > 0).map((r) => ({ key: r.label, value: p[r.key].approved, tone: r.mix }))} />
          <RowList className="hm-mix-rows" items={rows.map((r) => {
            const m = p[r.key];
            return {
              key: r.key,
              lead: <IconChip tone={r.tone}><Icon name={r.icon} /></IconChip>,
              title: r.label,
              sub: `${m.approved.toLocaleString("pt-BR")} ${m.approved === 1 ? "venda paga" : "vendas pagas"}`,
              end: `${pctText(m.approved, paid)}%`,
              endSub: `aprovação ${pctText(m.approved, m.total)}%`,
            };
          })} />
        </>
      )}
    </Card>
  );
}
