import { safeNavigationUrl } from "@/lib/safeUrl";
import { useMemo, useRef, type ReactNode } from "react";
import { ExternalLink, MessageCircle, Undo2 } from "lucide-react";
import { Avatar, Button, CnRoot, CopyField, Dialog, Icon, IconChip, Money, StatusTag, formatBRL } from "@/components/kit";
import { TransactionTimeline, type TimelineFallbackStep } from "@/components/transactions/TransactionTimeline";
import type { Tables } from "@/integrations/supabase/types";
import { canRefundSale, fullDateTime, methodMeta, saleStatus, sellerReceives } from "@/components/sales/salesMeta";
import { trackingParams } from "./detailMeta";
import "./transactions.css";

type Transaction = Tables<"transactions">;

interface TransactionDetailPanelProps {
  /** `null` fecha o painel (a última venda fica na tela só durante a animação de saída). */
  tx: (Transaction & { buyer_ip?: string | null }) | null;
  products: Record<string, string>;
  onClose: () => void;
  onRefund?: (tx: Transaction) => void;
  variant?: "seller" | "admin";
  seller?: { full_name?: string | null; email?: string | null; nickname?: string | null } | null;
}

const SP = "America/Sao_Paulo";
const dayOnly = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: SP, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

function Rows({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="tx-block" aria-label={title}>
      <h3 className="tx-block-t">{title}</h3>
      <dl className="tx-rows">{children}</dl>
    </section>
  );
}

function Row({ label, children, tone }: { label: string; children: ReactNode; tone?: "warn" | "bad" | "ok" }) {
  return (
    <div className="tx-row" data-tone={tone}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Detalhe de uma venda: o recibo (valor, taxa e o que fica), o caminho dela, o cliente e a origem. Serve o seller e o admin (`variant`). */
export function TransactionDetailPanel({ tx, products, onClose, onRefund, variant = "seller", seller }: TransactionDetailPanelProps) {
  // guarda a última venda para o conteúdo não sumir enquanto o diálogo fecha
  const last = useRef(tx);
  if (tx) last.current = tx;
  const t = tx ?? last.current;
  const tracking = useMemo(() => trackingParams(t?.checkout_session_id), [t?.checkout_session_id]);
  if (!t) return null;

  const admin = variant === "admin";
  const name = t.customer_name || "Cliente";
  const product = t.product_id ? products[t.product_id] || "Produto removido" : "Venda avulsa";
  const status = saleStatus(t);
  const method = methodMeta(t.payment_method);
  const phoneDigits = (t.customer_phone ?? "").replace(/\D/g, "");
  const whatsapp = phoneDigits.length >= 10 ? `https://wa.me/${phoneDigits.startsWith("55") ? phoneDigits : `55${phoneDigits}`}` : null;
  const origin = /^https?:\/\//i.test(t.checkout_session_id ?? "") ? safeNavigationUrl(t.checkout_session_id) : null;
  const canRefund = !!onRefund && !admin && canRefundSale(t);
  const refunded = Number(t.refunded_amount ?? 0);
  const retained = Number(t.retained_amount ?? 0);
  const feePercent = Number(t.fee_percent_amount ?? 0);
  const feeFixed = Number(t.fee_fixed_amount ?? 0);
  const acquirerCost = Number(t.acquirer_fee_amount ?? 0);
  const receives = sellerReceives(t);
  // Sem eventos gravados, o caminho mostra só o que a própria venda registra: quando nasceu e onde está agora.
  const fallback: TimelineFallbackStep[] = [
    { key: "created", label: method.label === "Pix" ? "Pix gerado" : "Cobrança criada", at: t.created_at, tone: "primary", detail: product },
    status.tone === "ok" ? { key: "now", label: "Pagamento confirmado", tone: "success", detail: "Situação atual da venda" }
      : status.live ? { key: "now", label: "Aguardando o pagamento", tone: "warning", detail: t.pix_expires_at ? `O Pix vale até ${fullDateTime(t.pix_expires_at)}` : "Situação atual da venda" }
      : status.tone === "bad" ? { key: "now", label: status.label, tone: "destructive", detail: "Situação atual da venda" }
      : { key: "now", label: status.label, tone: status.tone === "warn" ? "warning" : "muted", detail: refunded > 0 ? `${formatBRL(refunded)} devolvidos ao cliente` : "Situação atual da venda" },
  ];

  return (
    <CnRoot area={admin ? "admin" : "seller"} className="contents">
      <Dialog
        open={!!tx}
        onOpenChange={(open) => { if (!open) onClose(); }}
        size="xl"
        className="tx-detail"
        title={name}
        description={[t.customer_email, fullDateTime(t.created_at)].filter(Boolean).join(" · ")}
        footerLead={t.is_simulated ? "Venda de teste: não entra no saldo nem nos totais." : undefined}
        footer={(
          <>
            {origin && <Button variant="ghost" asChild icon={<ExternalLink aria-hidden />}><a href={origin} target="_blank" rel="noopener noreferrer">Ver origem</a></Button>}
            {whatsapp && <Button asChild icon={<MessageCircle aria-hidden />}><a href={whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a></Button>}
            {canRefund
              ? <Button variant="danger" icon={<Undo2 aria-hidden />} onClick={() => onRefund?.(t)}>Reembolsar</Button>
              : !whatsapp && !origin && <Button variant="ghost" onClick={onClose}>Fechar</Button>}
          </>
        )}
      >
        <section className="tx-receipt" aria-label="Valores">
          <div className="tx-receipt-who">
            <Avatar name={name} shape="soft" size="lg" />
            <div className="min-w-0">
              <p className="tx-receipt-product">{product}</p>
              <p className="tx-receipt-meta">
                <span className="cn-pay"><IconChip tone={method.tone} size="sm"><Icon name={method.icon} /></IconChip>{method.label}</span>
                <StatusTag tone={status.tone} live={status.live}>{status.label}</StatusTag>
              </p>
            </div>
          </div>
          <div className="tx-sum">
            <div className="tx-sum-cell">
              <span className="tx-sum-l">Valor da venda</span>
              <Money size="xl" value={Number(t.amount)} />
            </div>
            <span className="tx-sum-op" aria-hidden>−</span>
            <div className="tx-sum-cell">
              <span className="tx-sum-l">Taxa</span>
              <Money size="md" value={Number(t.fee_amount ?? 0)} tone="bad" />
            </div>
            <span className="tx-sum-op" aria-hidden>=</span>
            <div className="tx-sum-cell" data-main>
              <span className="tx-sum-l">{receives === null ? "Líquido da venda" : refunded > 0 ? "Líquido antes do reembolso" : "Você recebe"}</span>
              <Money size="lg" value={Number(t.net_amount ?? 0)} tone={receives === null ? "muted" : "ok"} />
              {receives === null && <small>não entrou no saldo</small>}
            </div>
          </div>
        </section>

        <div className="tx-cols">
          <div className="tx-col">
            <Rows title="Venda">
              <Row label="Produto">{product}</Row>
              <Row label="Data">{fullDateTime(t.created_at)}</Row>
              {feePercent > 0 && <Row label="Taxa percentual">{formatBRL(feePercent)}</Row>}
              {feeFixed > 0 && <Row label="Taxa fixa">{formatBRL(feeFixed)}</Row>}
              {Number(t.discount_amount ?? 0) > 0 && <Row label="Desconto do cupom">− {formatBRL(Number(t.discount_amount))}</Row>}
              {refunded > 0 && <Row label="Já reembolsado" tone="warn">− {formatBRL(refunded)}</Row>}
              {retained > 0 && !t.retention_released && (
                <Row label="Retido" tone="warn">{formatBRL(retained)}{t.retained_until ? `, libera em ${dayOnly(t.retained_until)}` : ""}</Row>
              )}
              {admin && <Row label="Custo da adquirente">{formatBRL(acquirerCost)}</Row>}
              {admin && <Row label="Margem da taxa" tone="ok">{formatBRL(Number(t.fee_amount ?? 0) - acquirerCost)}</Row>}
            </Rows>
            <div className="tx-code">
              <span>Código da venda</span>
              <CopyField value={t.id} label="código da venda" />
            </div>

            <Rows title="Cliente">
              <Row label="Nome">{t.customer_name || "—"}</Row>
              <Row label="E-mail">{t.customer_email || "—"}</Row>
              <Row label="Telefone">{t.customer_phone || "—"}</Row>
              {t.customer_document && <Row label="CPF/CNPJ">{t.customer_document}</Row>}
              {admin && t.buyer_ip && <Row label="IP"><span className="cn-code">{t.buyer_ip}</span></Row>}
            </Rows>

            {admin && seller && (
              <Rows title="Seller">
                <Row label="Nome">{seller.full_name || seller.nickname || "—"}</Row>
                <Row label="E-mail">{seller.email || "—"}</Row>
                <Row label="ID"><span className="cn-code tx-break">{t.user_id}</span></Row>
              </Rows>
            )}

            {tracking.length > 0 && (
              <Rows title="Origem da venda">
                {tracking.map(([key, value]) => <Row key={key} label={key}>{value}</Row>)}
              </Rows>
            )}
          </div>

          <section className="tx-col tx-path" aria-label={admin ? "Auditoria" : "Caminho da venda"}>
            <h3 className="tx-block-t">{admin ? "Auditoria" : "Caminho da venda"}</h3>
            <TransactionTimeline transactionId={t.id} variant={variant} fallback={fallback} />
          </section>
        </div>
      </Dialog>
    </CnRoot>
  );
}
