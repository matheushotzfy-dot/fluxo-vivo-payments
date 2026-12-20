import { isValidElement, type ReactElement, type ReactNode } from "react";
import { MetricStrip, Meter, Money, Icon, type ChipTone, type MetricItem } from "@/components/kit";
import { Money as LegacyMoney } from "@/components/home/Money";
import { useScopeAttrs } from "./scope";

export interface StatCell {
  label: string;
  value: ReactNode;
  /** Linha de apoio abaixo do número. */
  sub?: ReactNode;
  /** A métrica principal da tela: cartão com o fundo que desce para azul claro. */
  featured?: boolean;
  /** Medidor de 0 a 100, para taxas. */
  meter?: number;
  loading?: boolean;
  /** Ícone da pastilha. Sem isso sai um pelo nome do número. */
  icon?: ReactNode;
  tone?: ChipTone;
}

/** Barra de 0 a 100. (`total` ficou por compatibilidade com quem chamava o medidor antigo.) */
export function Segments({ value }: { value: number; total?: number }) {
  return <Meter value={value} className="sui-meter" />;
}

/** Ícone e cor pelo assunto do número, para cada cartão sair com a sua pastilha (nunca cinza, nunca repetida em fila). */
const GUESS: Array<[RegExp, Parameters<typeof Icon>[0]["name"]]> = [
  [/fatur|receita|recebid|vendid|valor|saldo|ganh|comiss|desconto|lucro|líquid|bruto|total/i, "chart"],
  [/venda|pagament|pedido|compra/i, "bag"],
  [/ticket|preço|cupom|cupon|plano/i, "tag"],
  [/aprova|convers|taxa|risco|segur|ativo/i, "shield"],
  [/clique|visita|acesso|link|alcance/i, "arrow-up-right"],
  [/saque|retid|liberar|reserva/i, "wallet"],
  [/aluno|cliente|afiliad|parceir|assinant|pessoa|comprador/i, "user"],
  [/produto|curso|área|aula|módulo|peça/i, "box"],
  [/disput|med|chargeback|reembols|contest/i, "bell"],
  [/premia|meta|ranking|posição/i, "trophy"],
];
const TONES: ChipTone[] = ["blue", "sky", "amber", "teal", "coral", "navy"];
const iconFor = (label: string) => GUESS.find(([re]) => re.test(label))?.[1] ?? "chart";

const BRL = /^([−-])?\s*R\$\s?([\d.]+),(\d{2})$/;
/** Dinheiro vira `<Money>` do kit (R$ e centavos pequenos): texto "R$ 1.234,56" ou o `Money` antigo do Início. */
function asMoney(value: ReactNode): ReactNode {
  if (typeof value === "string") {
    const m = value.trim().match(BRL);
    if (!m) return value;
    const n = Number(`${m[2].replace(/\./g, "")}.${m[3]}`) * (m[1] ? -1 : 1);
    return <Money size="lg" value={n} />;
  }
  if (isValidElement(value) && value.type === LegacyMoney) {
    const p = (value as ReactElement<{ value: number; hidden?: boolean }>).props;
    return <Money size="lg" value={Number(p.value)} hidden={p.hidden} />;
  }
  return value;
}

/** Indicadores da tela: mosaico de cartões de número do kit (`MetricStrip`), cada um com a sua pastilha. */
export function StatBand({ cells, label }: { cells: StatCell[]; label: string }) {
  const used = new Set<string>();
  const items: MetricItem[] = cells.map((c, i) => {
    let name = iconFor(c.label);
    if (used.has(name) && !c.icon) name = (["chart", "bag", "tag", "shield", "user", "box"] as const).find((n) => !used.has(n)) ?? name;
    used.add(name);
    return {
      label: c.label,
      value: asMoney(c.value),
      featured: !!c.featured,
      loading: c.loading,
      icon: c.icon ?? <Icon name={name} />,
      tone: c.tone ?? TONES[i % TONES.length],
      foot: c.meter !== undefined
        ? <span className="flex w-full flex-col gap-2"><span>{c.sub}</span><Segments value={c.meter} /></span>
        : c.sub,
    };
  });
  return (
    <div {...useScopeAttrs()} className="sui-scope">
      <MetricStrip label={label} items={items} columns={cells.length === 3 ? 3 : 4} />
    </div>
  );
}

