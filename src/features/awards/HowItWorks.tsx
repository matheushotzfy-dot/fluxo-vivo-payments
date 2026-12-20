import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardHead, Icon, IconChip, type ChipTone, type IconName } from "@/components/kit";

const HOW: { title: string; text: string; icon: IconName; tone: ChipTone; support?: boolean }[] = [
  { title: "O que conta", icon: "chart", tone: "blue", text: "O valor líquido das suas vendas aprovadas, já descontadas as taxas. Vendas de teste não entram na conta." },
  { title: "Como pedir", icon: "box", tone: "amber", text: "Quando uma peça é liberada, o botão de resgate aparece nela. Você informa o endereço, revisa e confirma. Cada peça pode ser pedida uma vez por conta." },
  { title: "Acompanhamento", icon: "bell", tone: "teal", text: "Cada mudança de etapa chega como notificação, e o rastreio aparece em Seus resgates assim que a equipe informar." },
  { title: "Endereço errado?", icon: "support", tone: "coral", support: true, text: "Depois do pedido, só o suporte consegue alterar o endereço. Fale com a gente antes do envio." },
];

/** Regras do programa, em lista que abre e fecha (a primeira já aberta). */
export function HowItWorks({ className }: { className?: string }) {
  return (
    <Card id="como-funciona" className={`aw-how ${className ?? ""}`} aria-labelledby="como-funciona-titulo">
      <CardHead title={<span id="como-funciona-titulo">Como funciona</span>} description="As regras valem para todas as peças." />
      <div className="aw-how-list">
        {HOW.map((item, i) => (
          <details key={item.title} className="aw-how-item" open={i === 0}>
            <summary>
              <IconChip tone={item.tone} size="sm"><Icon name={item.icon} /></IconChip>
              <span className="aw-how-t">{item.title}</span>
              <ChevronDown className="aw-how-chev" aria-hidden />
            </summary>
            <p>
              {item.text}
              {item.support && <> <Link to="/suporte" className="cn-link">Abrir o suporte</Link></>}
            </p>
          </details>
        ))}
      </div>
    </Card>
  );
}
