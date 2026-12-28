/**
 * Ficha da gateway cliente no site real: o mesmo formato do vitrine (`FichaData`) montado do que o banco já tem
 * (perfil, cadastro da empresa, `get_seller_360`, vendas e saques dos últimos 30 dias, MEDs, tarifas próprias e o
 * gerente da carteira). Conta Pix na parceira, subcontas, limite diário de saída e documentos do KYB (que só se leem
 * pela análise, com registro na auditoria) não aparecem aqui como número: a tela diz o que falta.
 * A parte pura (`buildFichaReal`) é testada em `src/test/admin-central.test.ts`.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { isApprovedTransaction } from "@/lib/utils";
import type { Seller360 } from "@/features/admin-finance/types";
import type { FichaData, OpTone } from "./types";
import { KYB_DOC_LABEL, KYB_DOC_STATUS, companyStatus, parseCompanyDetail, type CompanyDetail } from "./subAdminApi";

export interface FichaInputs {
  now: Date;
  profile: { user_id: string; full_name: string | null; email: string | null; account_status: string | null; balance_frozen: boolean | null; created_at: string; document_number_masked: string | null; document_type: string | null; seller_type: string | null };
  company: string | null;
  s360: Seller360 | null;
  txs: Array<{ id: string; amount: number; fee_amount: number | null; status: string; created_at: string; customer_name: string | null; payment_method: string | null }>;
  wds: Array<{ id: string; amount: number; status: string; created_at: string }>;
  meds: Array<{ id: string; amount: number; type: string; status: string; response_deadline: string | null; created_at: string }>;
  fees: { pix_percentage: number | null; pix_fixed: number | null; withdrawal_fee: number | null; max_ticket: number | null } | null;
  manager: string | null;
  /** A empresa na Sub (`sub_admin_company_detail`), quando a conta já pediu a conta de produção. */
  sub?: CompanyDetail | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (v: number) => v.toLocaleString("pt-BR");
const DAY = 86_400_000;
const OUT_PAID = new Set(["approved", "completed", "paid"]);
const STATUS: Record<string, { tone: OpTone; label: string }> = {
  approved: { tone: "ok", label: "Ativa" }, pending_review: { tone: "warn", label: "KYB em análise" }, pending: { tone: "neutral", label: "Sem documentos" },
  rejected: { tone: "bad", label: "KYB recusado" }, blocked: { tone: "bad", label: "Bloqueada" },
};
const RISK: Record<string, { label: string; tone: OpTone }> = { low: { label: "Baixo", tone: "ok" }, medium: { label: "Médio", tone: "warn" }, high: { label: "Alto", tone: "bad" } };

export function buildFichaReal(i: FichaInputs): FichaData {
  const p = i.profile;
  const name = i.company || p.full_name || p.email || "Conta sem nome";
  const since = new Date(p.created_at).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const status = p.balance_frozen ? { tone: "bad" as OpTone, label: "Saldo congelado" } : STATUS[p.account_status ?? "pending"] ?? { tone: "neutral" as OpTone, label: p.account_status ?? "—" };

  // Últimos 30 dias, por dia (0 = hoje).
  const start = new Date(i.now); start.setHours(0, 0, 0, 0);
  const dayIdx = (iso: string) => Math.floor((start.getTime() + DAY - new Date(iso).getTime()) / DAY);
  const dIn = Array.from({ length: 30 }, () => 0), dOut = Array.from({ length: 30 }, () => 0);
  let cnt = 0, fee = 0;
  for (const t of i.txs) {
    if (!isApprovedTransaction(t.status)) continue;
    const k = dayIdx(t.created_at); if (k < 0 || k > 29) continue;
    dIn[29 - k] = round2(dIn[29 - k]! + Number(t.amount || 0)); cnt++; fee += Number(t.fee_amount || 0);
  }
  for (const w of i.wds) {
    if (!OUT_PAID.has(w.status)) continue;
    const k = dayIdx(w.created_at); if (k < 0 || k > 29) continue;
    dOut[29 - k] = round2(dOut[29 - k]! + Number(w.amount || 0)); cnt++;
  }
  const labels = Array.from({ length: 30 }, (_, j) => new Date(start.getTime() - (29 - j) * DAY).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "").replace(" de ", " "));
  const vol30 = round2(dIn.reduce((a, b) => a + b, 0) + dOut.reduce((a, b) => a + b, 0));
  const paid30 = i.txs.filter((t) => isApprovedTransaction(t.status) && dayIdx(t.created_at) <= 29).length;
  const openMeds = i.meds.filter((m) => ["open", "in_review"].includes(m.status));
  const med30 = i.meds.filter((m) => (i.now.getTime() - new Date(m.created_at).getTime()) <= 30 * DAY).length;
  const medRate = paid30 > 0 ? round2((med30 / paid30) * 100) : null;
  const risk = i.s360 ? RISK[i.s360.risk_level] : undefined;
  const pixFee = i.fees && (i.fees.pix_percentage != null || i.fees.pix_fixed != null)
    ? `Própria: ${Number(i.fees.pix_percentage ?? 0).toLocaleString("pt-BR")}% + R$ ${brl(Number(i.fees.pix_fixed ?? 0))}`
    : "Tabela da plataforma";

  const alerts: FichaData["alerts"] = [];
  for (const m of openMeds.slice(0, 2)) {
    const h = m.response_deadline ? (new Date(m.response_deadline).getTime() - i.now.getTime()) / 3_600_000 : null;
    alerts.push({
      tone: h !== null && h < 24 ? "bad" : "warn", icon: "med",
      title: `${m.type === "pre_med_pix" ? "Pré-MED" : "MED"} de R$ ${brl(Number(m.amount || 0))}${h === null ? "" : h <= 0 ? ", prazo vencido" : h < 48 ? ` vence em ${Math.max(1, Math.round(h))}h` : ` vence em ${Math.round(h / 24)} dias`}`,
      sub: m.status === "in_review" ? "Em análise pela equipe" : "Aberto, esperando a defesa", to: "disputes",
    });
  }
  if (p.balance_frozen) alerts.push({ tone: "bad", icon: "shield", title: "Saldo congelado", sub: "Os saques desta gateway estão bloqueados", to: "financial" });
  if (p.account_status === "pending_review") alerts.push({ tone: "warn", icon: "kyb", title: "KYB esperando análise", sub: "Os documentos foram enviados", to: "info" });
  if (risk && i.s360!.risk_level !== "low") alerts.push({ tone: risk.tone, icon: "trend", title: `Risco ${risk.label.toLowerCase()} (${i.s360!.risk_score.toLocaleString("pt-BR")} pontos)`, sub: `Contestações ${i.s360!.chargeback_rate.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%, devoluções ${i.s360!.refund_rate.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`, to: "overview" });

  const recentTx = i.txs.slice(0, 5).map((t) => ({
    id: t.id, dir: "in" as const, title: "Pix recebido", sub: t.customer_name ? `de ${t.customer_name}` : "Cobrança", ref: t.id.slice(0, 8).toUpperCase(),
    tone: (isApprovedTransaction(t.status) ? "ok" : ["failed", "refused", "expired", "cancelled", "canceled"].includes(t.status) ? "bad" : "warn") as OpTone,
    status: isApprovedTransaction(t.status) ? "Concluído" : ["failed", "refused"].includes(t.status) ? "Falhou" : ["expired", "cancelled", "canceled"].includes(t.status) ? "Não pago" : "Pendente",
    at: t.created_at, amount: Number(t.amount || 0),
  }));
  const recentWd = i.wds.slice(0, 4).map((w) => ({
    id: w.id, dir: "out" as const, title: "Saque", sub: "Para a conta da gateway", ref: w.id.slice(0, 8).toUpperCase(),
    tone: (OUT_PAID.has(w.status) ? "ok" : w.status === "rejected" ? "bad" : "warn") as OpTone,
    status: OUT_PAID.has(w.status) ? "Concluído" : w.status === "rejected" ? "Recusado" : "Em aprovação",
    at: w.created_at, amount: -Number(w.amount || 0),
  }));
  const ops = [...recentTx, ...recentWd].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7);

  const held = i.s360 ? round2(i.s360.balance.held_disputes + i.s360.balance.retained) : null;
  const out: FichaData = {
    key: p.user_id, userId: p.user_id, legalName: name, shortName: i.company ? (p.full_name || name) : name, status,
    idLine: `${p.email ?? "Sem e-mail"}, cliente desde ${since}`,
    facts: [
      { label: p.document_type === "cpf" ? "CPF" : "CNPJ", value: p.document_number_masked || "Não informado" },
      { label: "Gerente responsável", value: i.manager ?? "Sem gerente", initials: i.manager ? i.manager.split(/\s+/).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") : undefined },
      { label: "Conta", value: "Conta Pix em implantação" },
      { label: "Tarifa do Pix", value: pixFee },
      { label: "Risco", value: risk ? `${risk.label}, ${i.s360!.risk_score.toLocaleString("pt-BR")} pontos` : "Sem análise", dot: risk?.tone ?? "neutral" },
    ],
    stats: {
      balance: { value: i.s360 ? i.s360.balance.available : null, note: held !== null && held > 0 ? `R$ ${brl(held)} retidos (MED e reserva)` : "Nada retido agora" },
      volume30: { value: vol30, delta: null, note: `${int(cnt)} ${cnt === 1 ? "operação" : "operações"}${i.txs.length >= 1000 ? " (últimas 1.000 cobranças)" : ""}` },
      medRate: { value: medRate, note: `${int(med30)} ${med30 === 1 ? "pedido" : "pedidos"} em 30 dias, ${int(openMeds.length)} ${openMeds.length === 1 ? "aberto" : "abertos"}` },
      revenue: { value: round2(fee), note: "tarifas das cobranças em 30 dias" },
    },
    daily: { labels, in: dIn, out: dOut },
    alerts,
    limit: null,
    ops,
    opsNote: "Cobranças e saques da conta",
    docs: null,
    note: null,
    counts: { med: openMeds.length },
  };
  return i.sub ? withCompany(out, i.sub) : out;
}

const lim = (v: number | null) => (v === null ? "sem limite" : `R$ ${brl(v)}`);

/** Põe por cima da ficha o que a Sub sabe da empresa: razão social, CNPJ, conta, situação do KYB, regras, saldo e documentos. */
export function withCompany(f: FichaData, c: CompanyDetail): FichaData {
  const st = companyStatus(c.status);
  const b = c.balances;
  const held = round2(b.a_liberar + b.reserva + b.bloqueado_med + b.bloqueado_judicial + b.reservado_envio);
  const r = c.rules;
  const sent = c.documents.filter((d) => d.status === "enviado").length;
  const facts = f.facts.filter((x) => !["CPF", "CNPJ", "Conta"].includes(x.label));
  return {
    ...f,
    companyId: c.id,
    legalName: c.legalName, shortName: c.tradeName || c.legalName, status: { tone: st.tone, label: st.label },
    facts: [
      { label: "CNPJ", value: c.cnpj ?? "Não informado" },
      ...(c.account ? [{ label: "Conta na Sub", value: c.account, copy: c.account }] : [{ label: "Conta na Sub", value: "Sai na aprovação do KYB" }]),
      ...facts,
      { label: "Limites do Pix", value: `${lim(r.perTx)} por envio, ${lim(r.daily)} por dia` },
      { label: "Liquidação", value: `${r.settlementDays === 0 ? "D+0" : `D+${r.settlementDays}`}${r.reservePct > 0 ? `, reserva de ${r.reservePct.toLocaleString("pt-BR")}% por ${r.reserveDays} dias` : ", sem reserva"}` },
    ],
    stats: { ...f.stats, balance: { value: b.disponivel, note: held > 0 ? `R$ ${brl(held)} a liberar, em reserva ou bloqueados` : "Nada preso agora" } },
    alerts: [
      ...(c.status === "em_analise" ? [{ tone: "warn" as OpTone, icon: "kyb" as const, title: "KYB esperando análise", sub: `${int(sent)} ${sent === 1 ? "documento enviado" : "documentos enviados"}`, to: "info" }] : []),
      ...(c.status === "pendencia" && c.statusReason ? [{ tone: "warn" as OpTone, icon: "kyb" as const, title: "Correção pedida no KYB", sub: c.statusReason, to: "info" }] : []),
      ...(c.status === "bloqueada" ? [{ tone: "bad" as OpTone, icon: "shield" as const, title: "Empresa bloqueada pela CoinPag", sub: c.statusReason ?? "Sem motivo registrado", to: "info" }] : []),
      ...f.alerts.filter((a) => a.icon !== "kyb"),
    ],
    docs: c.documents.length === 0 ? f.docs : {
      note: `${int(c.documents.filter((d) => d.status === "aprovado").length)} de ${int(c.documents.length)} aprovados`,
      items: c.documents.slice(0, 6).map((d) => {
        const ds = KYB_DOC_STATUS[d.status] ?? { label: d.status, tone: "neutral" as OpTone };
        return { icon: "kyb" as const, title: KYB_DOC_LABEL[d.type] ?? d.type, sub: d.partner ?? d.fileName ?? "", tone: ds.tone, status: ds.label };
      }),
    },
    counts: { ...f.counts, kyb: sent || undefined, subaccounts: c.subaccounts.total || undefined, med: Math.max(f.counts.med ?? 0, c.medOpen) },
  };
}

/** Lê a ficha de uma gateway (só administrador). */
export function useFichaReal(userId: string | null, enabled: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-gateway-ficha", user?.id, userId], enabled: enabled && Boolean(user) && Boolean(userId), staleTime: 30_000, retry: 1,
    queryFn: async ({ signal }): Promise<FichaData> => {
      const now = new Date();
      const since30 = new Date(now.getTime() - 31 * DAY).toISOString();
      const [prof, comp, s360, txs, wds, meds, fees, asg, sub] = await Promise.all([
        supabase.from("profiles").select("user_id, full_name, email, account_status, balance_frozen, created_at, document_number_masked, document_type, seller_type").eq("user_id", userId!).abortSignal(signal).maybeSingle(),
        supabase.from("seller_signup_info").select("company_name").eq("user_id", userId!).abortSignal(signal).maybeSingle(),
        supabase.rpc("get_seller_360", { _user_id: userId! }).abortSignal(signal),
        supabase.from("transactions").select("id, amount, fee_amount, status, created_at, customer_name, payment_method").eq("user_id", userId!).eq("is_simulated", false).gte("created_at", since30).order("created_at", { ascending: false }).limit(1000).abortSignal(signal),
        supabase.from("withdrawals").select("id, amount, status, created_at").eq("user_id", userId!).gte("created_at", since30).order("created_at", { ascending: false }).limit(500).abortSignal(signal),
        supabase.from("disputes").select("id, amount, type, status, response_deadline, created_at").eq("seller_user_id", userId!).in("type", ["medpix", "pre_med_pix"]).order("created_at", { ascending: false }).limit(200).abortSignal(signal),
        supabase.from("custom_user_fees").select("pix_percentage, pix_fixed, withdrawal_fee, max_ticket").eq("user_id", userId!).abortSignal(signal).maybeSingle(),
        supabase.from("manager_seller_assignments").select("manager_user_id").eq("seller_user_id", userId!).is("ended_at", null).abortSignal(signal).maybeSingle(),
        supabase.rpc("sub_admin_company_detail" as never, { _id: userId! } as never).abortSignal(signal),
      ]);
      if (prof.error) throw prof.error;
      if (!prof.data) throw new Error("Gateway não encontrada.");
      for (const r of [txs, wds, meds]) if (r.error) throw r.error;
      let manager: string | null = null;
      if (asg.data?.manager_user_id) {
        const { data } = await supabase.from("profiles").select("full_name, email").eq("user_id", asg.data.manager_user_id).abortSignal(signal).maybeSingle();
        manager = data?.full_name || data?.email || null;
      }
      return buildFichaReal({
        now, profile: prof.data, company: comp.data?.company_name ?? null, s360: s360.error ? null : (s360.data as unknown as Seller360),
        txs: (txs.data ?? []) as FichaInputs["txs"], wds: (wds.data ?? []) as FichaInputs["wds"], meds: (meds.data ?? []) as FichaInputs["meds"],
        fees: fees.error ? null : (fees.data as FichaInputs["fees"]), manager,
        // Sem a função ou sem empresa na Sub, a ficha fica com o que a conta tem (não derruba a tela).
        sub: sub.error ? null : parseCompanyDetail(sub.data),
      });
    },
  });
}
