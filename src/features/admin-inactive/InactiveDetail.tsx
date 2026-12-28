import { forwardRef } from "react";
import { Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, Icon, IconChip, Money, type ChipTone } from "@/components/kit";
import { activityDate, emailLink, type InactiveSeller } from "./model";

export interface InactiveDetailProps { seller: InactiveSeller | null; onRecord: () => void }

/** Ficha estável do inativo escolhido: há quanto tempo parou, o que fez por último, o histórico e o contato. Sem documentos nem carteira. */
export const InactiveDetail = forwardRef<HTMLElement, InactiveDetailProps>(function InactiveDetail({ seller, onRecord }, ref) {
  if (!seller) {
    return <aside ref={ref} aria-label="Detalhes da gateway" className="in-detail"><p className="in-empty-detail">Escolha uma gateway na lista para ver os detalhes.</p></aside>;
  }
  const email = seller.email, href = emailLink(email);
  const name = seller.full_name || "Sem nome";
  const copyEmail = async () => {
    if (!email) return;
    try { await navigator.clipboard.writeText(email); toast.success("E-mail copiado"); } catch { toast.error("Não foi possível copiar o e-mail"); }
  };
  const facts: { label: string; value: string | null; icon: JSX.Element; tone: ChipTone }[] = [
    { label: "Cadastro", value: seller.created_at, icon: <Icon name="user" />, tone: "slate" },
    { label: "Último login", value: seller.last_login_at, icon: <Icon name="arrow-right" />, tone: "sky" },
    { label: "Última tentativa de venda", value: seller.last_attempt_at, icon: <Icon name="bag" />, tone: "blue" },
    { label: "Última venda aprovada (criação)", value: seller.last_paid_created_at, icon: <Icon name="check" />, tone: "teal" },
  ];
  return (
    <aside ref={ref} aria-label="Detalhes da gateway" className="in-detail">
      <div className="in-detail-hero">
        <div className="in-detail-who">
          <Avatar name={name} size="lg" />
          <div className="min-w-0">
            <h2 className="in-detail-name">{name}</h2>
            <p className="in-detail-mail">{email || "Sem e-mail registrado"}</p>
          </div>
        </div>
        <p className="in-detail-days">
          <strong>{seller.days_since}</strong>
          <span><b>{seller.days_since === 1 ? "dia" : "dias"} sem atividade</b>última em {activityDate(seller.last_activity)}</span>
        </p>
      </div>
      <div className="in-detail-body">
        <section>
          <h3>Atividade (Brasília)</h3>
          <ul className="in-timeline">
            {facts.map((f) => (
              <li key={f.label}>
                <span><IconChip tone={f.tone} size="sm">{f.icon}</IconChip>{f.label}</span>
                <b data-empty={!f.value || undefined}>{activityDate(f.value)}</b>
              </li>
            ))}
          </ul>
          <p className="in-hint">Datas de venda são da criação da transação, não do pagamento.</p>
        </section>
        <section>
          <h3>Histórico</h3>
          <dl className="in-hist">
            <div><dt>Volume aprovado</dt><dd><Money value={seller.volume} /></dd></div>
            <div><dt>Taxas das vendas</dt><dd><Money value={seller.fees} /></dd></div>
            <div><dt>Vendas e tentativas</dt><dd>{seller.sales.toLocaleString("pt-BR")} de {seller.attempts.toLocaleString("pt-BR")}</dd></div>
            <div><dt>Ticket médio</dt><dd><Money value={seller.sales ? seller.volume / seller.sales : 0} /></dd></div>
          </dl>
        </section>
        <section>
          <h3>Observações registradas</h3>
          <p className="in-note" data-empty={!seller.admin_notes || undefined}>{seller.admin_notes || "Sem observações."}</p>
        </section>
        <section>
          <h3>Contato direto</h3>
          <div className="in-contact">
            {href ? <Button asChild size="sm" variant="soft" icon={<Mail />}><a href={href}>Escrever e-mail</a></Button> : <Button size="sm" variant="soft" disabled icon={<Mail />}>Sem e-mail válido</Button>}
            <Button size="sm" icon={<Copy />} disabled={!email} onClick={() => void copyEmail()} aria-label="Copiar e-mail">Copiar</Button>
          </div>
        </section>
        <Button variant="ink" block onClick={onRecord} iconEnd={<Icon name="arrow-up-right" size={16} />}>Ver a visão 360</Button>
      </div>
    </aside>
  );
});
