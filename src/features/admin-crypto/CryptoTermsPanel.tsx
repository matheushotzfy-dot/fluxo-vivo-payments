import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Bitcoin, CalendarClock, Clock, Gauge, Pencil, Percent, Sparkles, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHead, ErrorState, Field, IconChip, Input, SkeletonRows, type ChipTone } from "@/components/kit";
import { ReasonDialog } from "@/features/admin-settings/ReasonDialog";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { quotePreview } from "@/features/crypto-withdraw/cryptoModel";
import { ADMIN_CRYPTO_KEY, useAdminCryptoTerms } from "./cryptoAdminApi";
import "./cryptoTerms.css";
import { cents, checkTermsDraft, pct, sameTerms, termsSummary, toTermsDraft, validity, type CryptoAdminState, type CryptoAdminTerms, type TermsDraft, type TermsErrors, type TermsKey } from "./cryptoAdminModel";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const usdt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PRESETS = ["Ajuste de mercado", "Ajuste de risco", "Acordo comercial"] as const;
/** Preço de mercado usado só no exemplo da tela. */
const SAMPLE_PRICE = 5.45;

/** O que um saque de R$ 1.000 vira com estas condições, com o USDT a R$ 5,45 no mercado. */
function Example({ t }: { t: CryptoAdminTerms }) {
  const rate = Math.round((SAMPLE_PRICE + t.spread) * 10000) / 10000;
  const p = quotePreview(1000, t.fee_pct, rate);
  return (
    <div className="ct-ex">
      <span className="ct-ex-ic" aria-hidden><Sparkles /></span>
      <p>
        Exemplo com o USDT a {cents(SAMPLE_PRICE)} na Binance: num saque de {brl(1000)}, a taxa é {brl(p.fee)}, a cotação mostrada ao seller é {cents(rate)} e ele recebe <b>{usdt(p.usdt)} USDT</b>.
      </p>
    </div>
  );
}

/** Configurações, saque em cripto: as condições que valem para todas as contas liberadas. */
export function CryptoTermsPanel() {
  const q = useAdminCryptoTerms();
  const [editing, setEditing] = useState(false);
  const d = q.data;
  const rows: { label: string; value: string; hint: string; icon: LucideIcon; tone: ChipTone }[] = d ? [
    { label: "Taxa de saque", value: pct(d.fee_pct), hint: "Sobre o valor pedido. É a única taxa que a gateway vê.", icon: Percent, tone: "blue" },
    { label: "Acréscimo na cotação", value: cents(d.spread), hint: "Somado ao preço do USDT na Binance. A gateway vê só a cotação final.", icon: ArrowRightLeft, tone: "sky" },
    { label: "Validade da cotação", value: validity(d.quote_seconds), hint: "Depois disso a gateway precisa pedir uma cotação nova.", icon: Clock, tone: "amber" },
    { label: "Mínimo por saque", value: `${usdt(d.min_usdt)} USDT`, hint: "Pedido que renderia menos que isso é recusado.", icon: Gauge, tone: "teal" },
    { label: "Primeiro saque", value: brl(d.first_limit), hint: "Teto do primeiro saque em cripto de cada conta.", icon: Sparkles, tone: "navy" },
    { label: "Limite por dia", value: brl(d.daily_limit), hint: "Soma dos pedidos pendentes e enviados no dia, por conta.", icon: CalendarClock, tone: "slate" },
  ] : [];

  return (
    <Card className="ct">
      <CardHead title={<span className="ct-title"><IconChip tone="teal" size="sm"><Bitcoin /></IconChip><span>Saque em cripto (USDT, rede TRON)</span></span>}
        description="Vem desligado para todo mundo: você liga conta por conta, na ficha da gateway. Estas condições valem para todas as contas liberadas e para os pedidos feitos depois da mudança; pedido já feito fica com a cotação que travou."
        action={d ? <Button size="sm" variant="soft" icon={<Pencil />} onClick={() => setEditing(true)}>Alterar condições</Button> : undefined} />
      <div className="ct-body">
        {!d ? (
          q.isError ? <ErrorState title="Não foi possível carregar as condições do saque em cripto." onRetry={() => void q.refetch()} retrying={q.isFetching} />
            : <div aria-busy="true"><SkeletonRows rows={3} /><span className="cn-sr">Carregando…</span></div>
        ) : (
          <>
            <dl className="ct-grid">
              {rows.map((r) => (
                <div key={r.label} className="ct-item">
                  <IconChip tone={r.tone} size="sm"><r.icon /></IconChip>
                  <dt>{r.label}</dt>
                  <dd className="ct-v cn-num">{r.value}</dd>
                  <dd className="ct-hint">{r.hint}</dd>
                </div>
              ))}
            </dl>
            <Example t={d} />
            <p className="ct-foot">
              {d.enabled_sellers === 0 ? "Nenhuma conta liberada." : d.enabled_sellers === 1 ? "1 conta liberada." : `${d.enabled_sellers} contas liberadas.`}
              {d.pending > 0 ? ` ${d.pending === 1 ? "1 pedido esperando" : `${d.pending} pedidos esperando`} o envio, na aba Saques.` : ""}
              {d.updated_by ? ` Última mudança por ${d.updated_by}${d.updated_at ? `, em ${new Date(d.updated_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}.` : ""}
            </p>
            <TermsDialog open={editing} current={d} onClose={() => setEditing(false)} />
          </>
        )}
      </div>
    </Card>
  );
}

const FIELDS: { key: TermsKey; label: string; decimal: boolean }[] = [
  { key: "fee_pct", label: "Taxa de saque (%)", decimal: true },
  { key: "spread", label: "Acréscimo na cotação (R$)", decimal: true },
  { key: "quote_seconds", label: "Validade da cotação (segundos)", decimal: false },
  { key: "min_usdt", label: "Mínimo por saque (USDT)", decimal: true },
  { key: "first_limit", label: "Limite do primeiro saque (R$)", decimal: true },
  { key: "daily_limit", label: "Limite por dia (R$)", decimal: true },
];

function TermsDialog({ open, current, onClose }: { open: boolean; current: CryptoAdminState; onClose: () => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<TermsDraft>(() => toTermsDraft(current));
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (open) { setDraft(toTermsDraft(current)); setTouched(false); } }, [open, current]);

  const checked = checkTermsDraft(draft);
  const errors: TermsErrors = "errors" in checked ? checked.errors : {};
  const terms = "terms" in checked ? checked.terms : null;
  const problem = !terms ? "Corrija os campos marcados." : sameTerms(terms, current) ? "Nada mudou nas condições." : null;

  return (
    <ReasonDialog open={open} onClose={onClose} icon={<Bitcoin className="h-5 w-5" />}
      title="Condições do saque em cripto" subtitle="Valem para todas as contas liberadas, nos pedidos feitos daqui para frente."
      confirmLabel="Salvar condições" reason="required" presets={PRESETS} extraProblem={problem} onTouched={() => setTouched(true)}
      confirmText={`Saque em cripto: ${terms ? termsSummary(terms) : ""}.`}
      onSubmit={async (reason) => {
        await callRpc("admin_set_crypto_terms", { _terms: terms, _reason: reason });
        toast.success("Condições do saque em cripto salvas.");
        await qc.invalidateQueries({ queryKey: ADMIN_CRYPTO_KEY });
      }}>
      <div className="cn-form-cols">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} error={touched ? errors[f.key] : undefined}>
            {(c) => (
              <Input {...c} className="cn-num" inputMode={f.decimal ? "decimal" : "numeric"} autoComplete="off" maxLength={10} value={draft[f.key]}
                onChange={(e) => setDraft((d) => ({ ...d, [f.key]: f.decimal ? e.target.value.replace(/[^\d.,]/g, "") : e.target.value.replace(/\D/g, "") }))} />
            )}
          </Field>
        ))}
      </div>
      {terms && <Example t={terms} />}
      {touched && problem && terms && <p role="alert" className="cn-error">{problem}</p>}
    </ReasonDialog>
  );
}
