import { Icon, IconChip, Money, type ChipTone, type IconName } from "@/components/kit";
import { CHAPTERS, SALE } from "./siteData";
import { ExampleTag, Facts, SectionHead } from "./Facts";
import { INERT } from "./HeroScene";

const LEDGER: { key: string; icon: IconName; tone: ChipTone; title: string; sub: string; value: number }[] = [
  { key: "sale", icon: "pix", tone: "teal", title: "Venda aprovada", sub: `${SALE.product}, Pix`, value: SALE.price },
  { key: "fee", icon: "tag", tone: "slate", title: "Taxa da venda", sub: "Por venda aprovada", value: -SALE.fee },
  { key: "split", icon: "user", tone: "sky", title: "Parte do coprodutor", sub: `${SALE.partnerPct}% do líquido`, value: -SALE.partner },
  { key: "payout", icon: "withdraw", tone: "blue", title: "Saque por Pix", sub: "Pedido com a sua senha", value: -1500 },
];

/** Celular do painel com a folha de saque aberta e, ao lado, o extrato: um lançamento por movimentação. */
export function PayoutSection() {
  return (
    <section id="saque" className="ld-sec ld-pay" aria-labelledby="ld-pay-title">
      <div className="ld-pay-visual">
        <div className="ld-app" aria-hidden {...INERT}>
          <div className="ld-phone-notch" />
          <div className="ld-app-screen">
            <div className="ld-app-top">
              <span className="cn-brand-tile ld-app-tile"><svg viewBox="0 0 40 40" width="26" height="26"><g transform="rotate(45 20 20)"><rect x="7.5" y="7.5" width="11.5" height="11.5" rx="3.6" fill="#fff" /><rect x="21" y="7.5" width="11.5" height="11.5" rx="5.75" fill="#57C7FF" /><rect x="7.5" y="21" width="11.5" height="11.5" rx="3.6" fill="#3478FF" /><rect x="21" y="21" width="11.5" height="11.5" rx="3.6" fill="#fff" opacity=".92" /></g></svg></span>
              <div><b>Financeiro</b><small>Saldo e saques</small></div>
            </div>
            <div className="ld-app-bal">
              <small>Disponível para saque</small>
              <Money size="xl" value={4280.9} />
            </div>
            <div className="ld-app-sheet">
              <span className="ld-app-grab" />
              <b className="ld-app-h">Sacar por Pix</b>
              <div className="ld-app-amount"><Money size="lg" value={1500} /></div>
              <div className="ld-app-line"><Icon name="pix" size={16} /><span>Chave e-mail</span><b>ana@exemplo.com</b></div>
              <div className="ld-app-pass"><small>Confirme sua senha</small><span>••••••••</span></div>
              <span className="ld-app-btn">Pedir saque</span>
            </div>
          </div>
          <nav className="cn-tabbar ld-app-bar" data-static>
            <span className="cn-tabbar-item"><Icon name="home" />Início</span>
            <span className="cn-tabbar-item"><Icon name="bag" />Vendas</span>
            <span className="cn-tabbar-item cn-tabbar-fab"><em><Icon name="pix" /></em><span>Cobrar</span></span>
            <span className="cn-tabbar-item" data-active><Icon name="wallet" />Financeiro</span>
            <span className="cn-tabbar-item"><Icon name="dots" />Mais</span>
          </nav>
        </div>

        <div className="ld-ledger" aria-label="Exemplo de extrato">
          <div className="ld-ledger-h"><b>Extrato</b><ExampleTag /></div>
          <ul>
            {LEDGER.map((l) => (
              <li key={l.key}>
                <IconChip tone={l.tone} size="sm"><Icon name={l.icon} /></IconChip>
                <span><b>{l.title}</b><small>{l.sub}</small></span>
                <Money size="sm" value={l.value} signed tone={l.value > 0 ? "ok" : "default"} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="ld-pay-copy">
        <SectionHead id="ld-pay-title" title={CHAPTERS.payout.title} lead={CHAPTERS.payout.lead} />
        <Facts items={CHAPTERS.payout.facts} label="Regras de saldo e saque" />
      </div>
    </section>
  );
}
