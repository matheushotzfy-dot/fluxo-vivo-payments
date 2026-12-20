import { Check, ChevronDown, TriangleAlert, WalletCards } from "lucide-react";
import type { ComponentType, CSSProperties } from "react";
import { Icon, type IconName } from "@/components/kit";
import type { CardFieldsProps } from "../paymentContract";
import { formatBRL, type InstallmentOption } from "../pricing";
import type { CheckoutMethod } from "../types";
import { SectionHead } from "./CustomerSection";

const METHODS: Record<CheckoutMethod, { title: string; text: string; icon: IconName }> = {
  pix: { title: "Pix", text: "Aprova na hora", icon: "pix" },
  credit_card: { title: "Cartão de crédito", text: "Até 12x", icon: "card" },
  boleto: { title: "Boleto", text: "Até 3 dias úteis", icon: "boleto" },
};

interface PaymentSectionProps {
  step: number;
  methods: CheckoutMethod[];
  method: CheckoutMethod;
  onMethod: (method: CheckoutMethod) => void;
  installments: number;
  installmentOptions: InstallmentOption[];
  onInstallments: (count: number) => void;
  CardFields?: ComponentType<CardFieldsProps>;
  onCardToken: (token: string | null) => void;
  processorAvailable: boolean;
  disabled: boolean;
}

function Ticks({ items }: { items: string[] }) {
  return (
    <ul className="ck-ticks">
      {items.map((item) => <li key={item}><span className="ck-tick" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>{item}</li>)}
    </ul>
  );
}

export function PaymentSection(props: PaymentSectionProps) {
  const { methods, method, onMethod, installments, installmentOptions, onInstallments, CardFields, onCardToken, processorAvailable, disabled } = props;
  const head = <SectionHead id="ck-h-pay" icon={<WalletCards size={19} />} title="Pagamento" sub={methods.length > 0 ? "Escolha como prefere pagar." : undefined} />;

  if (methods.length === 0) {
    return (
      <section className="ck-card" aria-labelledby="ck-h-pay">
        {head}
        <div className="ck-note" data-tone="warn" role="status">
          <TriangleAlert size={20} aria-hidden="true" />
          <div><strong>Nenhuma forma de pagamento ativa</strong><p>O vendedor ainda não liberou Pix, cartão nem boleto para este produto.</p></div>
        </div>
      </section>
    );
  }

  const index = Math.max(0, methods.indexOf(method));
  const thumb = { "--i": index, "--n": methods.length } as CSSProperties;

  return (
    <section className="ck-card" aria-labelledby="ck-h-pay">
      {head}

      <fieldset className="ck-fieldset">
        <legend className="ck-sr">Forma de pagamento</legend>
        <div className="ck-tabs" data-count={methods.length} style={thumb}>
          {methods.map((id) => {
            const item = METHODS[id];
            const checked = id === method;
            return (
              <label key={id} className="ck-tab" data-checked={checked} data-method={id}>
                <input type="radio" name="ck-method" value={id} checked={checked} onChange={() => onMethod(id)} disabled={disabled} />
                <Icon name={item.icon} size={22} />
                <span className="ck-tab-text">
                  <span className="ck-tab-title">{id === "credit_card" ? <>Cartão<span className="ck-sr"> de crédito</span></> : item.title}</span>
                  <span className="ck-tab-sub">{item.text}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="ck-method-body" key={method}>
        {method === "pix" && (
          <div className="ck-method-pix">
            <Ticks items={["O código Pix aparece na próxima tela, pronto para copiar.", "Você paga no app do seu banco e a confirmação chega em segundos."]} />
          </div>
        )}
        {method === "boleto" && (
          <Ticks items={["O boleto é gerado na próxima tela.", "O acesso é liberado depois que o banco confirmar o pagamento, em até 3 dias úteis."]} />
        )}
        {method === "credit_card" && (
          <div className="ck-fields">
            {CardFields ? <CardFields onToken={onCardToken} disabled={disabled} /> : processorAvailable && (
              <div className="ck-note" data-tone="warn" role="status">
                <TriangleAlert size={20} aria-hidden="true" />
                <div><strong>Cartão indisponível</strong><p>O pagamento por cartão ainda não está ativo neste checkout. Escolha outra forma de pagamento.</p></div>
              </div>
            )}
            <div className="ck-field">
              <label className="ck-label" htmlFor="ck-installments">Parcelas</label>
              <div className="ck-select-wrap">
                <select id="ck-installments" className="ck-input" value={installments} onChange={(event) => onInstallments(Number(event.target.value))} disabled={disabled}>
                  {installmentOptions.map((option) => (
                    <option key={option.count} value={option.count}>
                      {option.count === 1
                        ? `À vista, ${formatBRL(option.total)}`
                        : `${option.count}x de ${formatBRL(option.perInstallment)} (${formatBRL(option.total)} no total)`}
                    </option>
                  ))}
                </select>
                <ChevronDown size={18} aria-hidden="true" />
              </div>
              {installments > 1 && <p className="ck-msg">Parcelar tem acréscimo: o total passa de {formatBRL(installmentOptions[0].total)} para {formatBRL(installmentOptions[installments - 1].total)}.</p>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
