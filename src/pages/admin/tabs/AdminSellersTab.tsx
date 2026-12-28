import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import {
  Activity, AlertTriangle, Ban, BarChart3, CalendarClock, CheckCircle2, CreditCard, DollarSign, Edit, Eye, FileText, Globe, Key, LogIn,
  MessageSquareText, Package, Plus, Shield, ShoppingCart, Snowflake, Trash2, Unlock, UserX, Wallet, XCircle, type LucideIcon,
} from "lucide-react";
import {
  Avatar, Button, Cell, CnRoot, DataTable, Field, FormSection, Icon, IconChip, Input, Menu, MenuItem, MenuSeparator, MetricStrip, MixBar, Money,
  Notice, RowList, Segmented, Select, SkeletonRows, StatusTag, Textarea, ToggleRow, type Column, type MixPart,
} from "@/components/kit";
import { SellerReserveCard } from "@/features/admin-reserve/SellerReserveCard";
import { SellerCryptoCard } from "@/features/admin-crypto/SellerCryptoCard";
import { SellersDirectory, sellerStatus } from "@/features/admin-finance/SellersDirectory";
import { BalanceAdjustCard } from "@/features/admin-finance/BalanceAdjustCard";
import { useKycDecision } from "@/features/admin-finance/useKycDecision";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { REFERRAL_OPTIONS, REVENUE_OPTIONS, SEGMENT_OPTIONS } from "@/features/auth/authModel";
import { PayMethod, SellerWithdrawalsSection, txStatus } from "@/features/admin-finance/SellerDetailSections";
import { Seller360Panel } from "@/features/admin-finance/Seller360Panel";
import { SellerNotesSection } from "@/features/admin-tools/SellerNotesSection";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { logAdminAction } from "@/lib/auditLog";
import { SellerKycDocs } from "@/features/kyc/SellerKycDocs";
import { isApprovedTransaction } from "@/lib/utils";
import { functionErrorMessage } from "@/lib/functionError";
import { friendlyError } from "@/lib/friendlyError";
import { displayPixKey } from "@/lib/financial-input";
import { dateKey } from "@/features/admin-finance/overviewModel";
import { formatPhone } from "@/features/kyc/kycReviewModel";
import { statusInfo as disputeStatus, typeLabel as disputeTypeLabel } from "@/features/admin-disputes/disputesModel";
import { SellerDialog as SellerReleaseDialog } from "@/features/admin-settings/ReleasePanel";
import { ReasonDialog } from "@/features/admin-settings/ReasonDialog";
import { callRpc } from "@/features/admin-settings/settingsApi";
import { REASON_PRESETS, releaseLabel } from "@/features/admin-settings/settingsModel";
import { SellerSheetFrame, type SellerIdentity, type SheetGroup } from "@/features/admin-sellers/SellerSheetFrame";
import { DisputeDecisionDialog, FactGrid, SheetCard, WithdrawalBlockCard, type DisputeToDecide } from "@/features/admin-sellers/SellerSheetParts";
import { useAsk } from "@/features/admin-sellers/useAsk";
import {
  EMPTY_FEES, FEE_LIMITS, blacklistDocType, checkSellerFees, feeDraftFrom, feesChangeText, maskTail, refundableOf, sameFees,
  type FeeDraft, type FeeErrors, type FeeKey,
} from "@/features/admin-sellers/sellerSheetModel";
import "@/features/admin-sellers/sellers.css";
import { GatewayFicha, type FichaTab } from "@/features/admin-sub/GatewayFicha";
import { useFichaReal } from "@/features/admin-sub/fichaReal";
import { ADMIN_SHOWCASE_ON, useAdminShowcase } from "@/features/admin-sub/useAdminShowcase";
import type { OpLink } from "@/features/admin-sub/types";
import type { PageTitle } from "@/pages/admin/AdminDashboard";

const ic = (I: LucideIcon) => <I />;
/** Seções da ficha do seller, agrupadas pelo que a equipe procura. */
const SECTIONS: { title: string; items: { value: string; label: string; icon: ReactNode; hint: string }[] }[] = [
  { title: "Conta", items: [
    { value: "overview", label: "Visão 360", icon: ic(Activity), hint: "Saldo, vendas, disputas e saques desta conta, com o histórico embaixo." },
    { value: "info", label: "Info & KYC", icon: ic(FileText), hint: "Cadastro, acessos, classificação, formas de pagamento e documentos." },
    { value: "notes", label: "Observações", icon: ic(MessageSquareText), hint: "Só a administração vê. A gateway nunca tem acesso a este texto." },
  ] },
  { title: "Dinheiro", items: [
    { value: "financial", label: "Financeiro", icon: <Icon name="wallet" />, hint: "Ajuste de saldo, bloqueio de saques e os saques pedidos." },
    { value: "fees", label: "Taxas", icon: ic(CreditCard), hint: "Taxas e limite próprios desta gateway. Em branco segue a plataforma." },
    { value: "retention", label: "Prazos e retenção", icon: ic(CalendarClock), hint: "Liberação do cartão, retenção de saldo e saque em cripto." },
    { value: "pix", label: "Chaves Pix", icon: ic(Key), hint: "Destinos de saque cadastrados. Consultar fica registrado na auditoria." },
  ] },
  { title: "Risco", items: [
    { value: "compliance", label: "Compliance", icon: ic(Shield), hint: "Produtos, o que cada um vendeu e o que foi excluído." },
    { value: "disputes", label: "Disputas", icon: ic(AlertTriangle), hint: "MED Pix, chargebacks e reembolsos contra as vendas desta gateway." },
  ] },
  { title: "Histórico", items: [
    { value: "buyers", label: "Clientes", icon: ic(ShoppingCart), hint: "Quem comprou desta gateway, nas últimas 1.000 vendas." },
    { value: "logs", label: "Logs", icon: ic(BarChart3), hint: "Alterações em produtos e cursos feitas por esta gateway." },
  ] },
];

type Dispute = Tables<"disputes"> & { buyer_name?: string | null };
type BalanceAdjustment = Tables<"balance_adjustments">;
type IpLog = { ip: string; user_agent: string | null; country: string | null; source: string | null; created_at: string };

const jsonRecordSchema = z.record(z.unknown()).nullable();
function displayLogValue(key: string, value: unknown): string {
  if (/cpf|cnpj|document|pix|bank|account_number|password|secret|token|api_key/i.test(key)) return "••••";
  if (value !== null && typeof value === "object") return "[dados estruturados]";
  return String(value ?? "—");
}
const activityLogSchema = z.object({
  id: z.string(), user_id: z.string(), action: z.string(), entity_type: z.string(), entity_id: z.string().nullable(),
  old_data: jsonRecordSchema.catch(null), new_data: jsonRecordSchema.catch(null), created_at: z.string(),
});
const deletedProductDataSchema = z.object({ name: z.string().optional(), price: z.coerce.number().optional() }).partial();
type ActivityLog = z.infer<typeof activityLogSchema>;

interface PixKey { id: string; key_type: string; key_value: string; created_at: string }
interface RetentionSettings { id?: string; user_id: string | null; pix_retention_pct: number; card_retention_pct: number; retention_days: number; card_release_days?: number }

type ChipTone = "blue" | "sky" | "teal" | "amber" | "coral" | "navy" | "slate";
const ACTION_LABELS: Record<string, { label: string; tone: ChipTone; icon: LucideIcon }> = {
  product_created: { label: "Produto criado", tone: "teal", icon: Plus },
  product_updated: { label: "Produto editado", tone: "sky", icon: Edit },
  product_deleted: { label: "Produto excluído", tone: "coral", icon: Trash2 },
  course_created: { label: "Curso criado", tone: "teal", icon: Plus },
  course_updated: { label: "Curso editado", tone: "sky", icon: Edit },
  course_deleted: { label: "Curso excluído", tone: "coral", icon: Trash2 },
  approve_kyc: { label: "KYC aprovado", tone: "teal", icon: CheckCircle2 },
  reject_kyc: { label: "KYC recusado", tone: "coral", icon: XCircle },
  freeze_balance: { label: "Saldo congelado", tone: "sky", icon: Snowflake },
  unfreeze_balance: { label: "Saldo descongelado", tone: "teal", icon: Unlock },
  ban_seller: { label: "Gateway banida", tone: "coral", icon: UserX },
  balance_credit: { label: "Crédito manual", tone: "teal", icon: DollarSign },
  balance_debit: { label: "Débito manual", tone: "coral", icon: DollarSign },
  impersonate_user: { label: "Login como usuário", tone: "amber", icon: LogIn },
  delete_pix_key: { label: "Chave Pix removida", tone: "coral", icon: Trash2 },
  reveal_pii: { label: "Dados sensíveis revelados", tone: "amber", icon: Eye },
};

const maskDoc = (v?: string | null) => {
  if (!v) return null;
  const clean = String(v).replace(/\D/g, "");
  if (clean.length < 4) return "•••";
  return `•••.•••.${clean.slice(-3)}`;
};
const maskPixValue = (v?: string | null) => {
  if (!v) return "—";
  const s = String(v);
  if (s.length <= 4) return "•••";
  return `${s.slice(0, 2)}••••${s.slice(-2)}`;
};
const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

interface Props {
  profiles: Tables<"profiles">[];
  transactions: Tables<"transactions">[];
  withdrawals: Tables<"withdrawals">[];
  onReload: () => void;
  fmtCurrency: (v: number) => string;
  isAdmin?: boolean;
  dateRange: { from: Date; to: Date };
  /** Gateway aberta na ficha (`?gw=`): id da conta ou, no vitrine, o código `gw_00xx` de uma gateway de exemplo. */
  gatewayKey?: string | null;
  onOpenGateway?: (gw: string) => void;
  onCloseGateway?: () => void;
  /** A ficha troca o título do topo da casca (nome da gateway e o caminho). */
  onTitle?: (t: PageTitle | null) => void;
  onGo?: (to: OpLink) => void;
}

/**
 * Aba Sellers do admin: o diretório e a ficha do seller. Os dados da casca (`profiles`, `transactions`,
 * `withdrawals`) não são usados aqui de propósito: a lista de 2.000 perfis não é a base inteira, então tudo vem
 * da RPC paginada do diretório e das leituras do próprio seller aberto.
 */
export default function AdminSellersTab({ onReload, fmtCurrency, isAdmin = false, dateRange, gatewayKey = null, onOpenGateway, onCloseGateway, onTitle, onGo }: Props) {
  const queryClient = useQueryClient();
  const { confirm, dialog: sensitiveDialog } = useSensitiveConfirm();
  const { ask, dialog: askDialog } = useAsk();
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState("overview");
  const reloadSeller = () => { void queryClient.invalidateQueries({ queryKey: ["admin-sellers-page"] }); onReload(); };
  const [selectedUser, setSelectedUser] = useState<Tables<"profiles"> | null>(null);
  const [lastUser, setLastUser] = useState<Tables<"profiles"> | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
  const [emailVerifyLoading, setEmailVerifyLoading] = useState(false);
  const [piiRevealed, setPiiRevealed] = useState(false);
  const [revealedDoc, setRevealedDoc] = useState<string | null>(null);
  const [revealedPixKeys, setRevealedPixKeys] = useState<PixKey[] | null>(null);
  const [revealedLegacyPix, setRevealedLegacyPix] = useState<string | null>(null);
  const [userLogs, setUserLogs] = useState<ActivityLog[]>([]);
  const [userProducts, setUserProducts] = useState<Tables<"products">[]>([]);
  const [userTransactions, setUserTransactions] = useState<Tables<"transactions">[]>([]);
  const [feeDraft, setFeeDraft] = useState<FeeDraft>(EMPTY_FEES);
  const [feeSaved, setFeeSaved] = useState<FeeDraft>(EMPTY_FEES);
  const [feeErrors, setFeeErrors] = useState<FeeErrors>({});
  const [feeBusy, setFeeBusy] = useState(false);
  const [effectiveMaxTicket, setEffectiveMaxTicket] = useState<number | null>(null);
  const [balanceAdjustments, setBalanceAdjustments] = useState<BalanceAdjustment[]>([]);
  const [loading, setLoading] = useState(false);
  const [adminNotes, setAdminNotes] = useState("");
  const [userDisputes, setUserDisputes] = useState<Dispute[]>([]);
  const [managerOptions, setManagerOptions] = useState<{ user_id: string; label: string }[]>([]);
  const [managersFailed, setManagersFailed] = useState(false);
  const [approvalManager, setApprovalManager] = useState("default");
  const [userRetention, setUserRetention] = useState<RetentionSettings | null>(null);
  const [releaseEdit, setReleaseEdit] = useState<{ seller: { user_id: string; name: string; email: string | null }; days: number | null } | null>(null);
  const [releaseClear, setReleaseClear] = useState(false);
  const [notesFailed, setNotesFailed] = useState(false);
  const [impersonating, setImpersonating] = useState(false);
  const [ipHistory, setIpHistory] = useState<IpLog[]>([]);
  const [deciding, setDeciding] = useState<DisputeToDecide | null>(null);
  const [methodBusy, setMethodBusy] = useState<string | null>(null);
  const detailRequestRef = useRef(0);

  // A ficha fecha com animação: guarda o último seller para o conteúdo não sumir no meio dela.
  useEffect(() => { if (selectedUser) setLastUser(selectedUser); }, [selectedUser]);
  const shown = selectedUser ?? lastUser;

  useEffect(() => {
    if (!isAdmin) return;
    void (async () => {
      const { data: roles, error } = await supabase.from("user_roles").select("user_id").eq("role", "manager");
      if (error) { setManagersFailed(true); return; }
      const ids = (roles ?? []).map((row) => row.user_id);
      if (!ids.length) { setManagerOptions([]); return; }
      const { data, error: e2 } = await supabase.from("profiles").select("user_id,full_name,email").in("user_id", ids);
      if (e2) { setManagersFailed(true); return; }
      setManagerOptions((data ?? []).map((row) => ({ user_id: row.user_id, label: row.full_name || row.email || row.user_id })));
    })();
  }, [isAdmin]);

  const revealPii = async () => {
    if (!selectedUser || !isAdmin) return;
    const requestId = detailRequestRef.current;
    try {
      const [{ data: revealed, error: profileError }, { data: pixData, error: pixError }] = await Promise.all([
        supabase.rpc("admin_reveal_profile", { _user_id: selectedUser.user_id }),
        supabase.rpc("admin_reveal_pix_keys", { _user_id: selectedUser.user_id }),
      ]);
      if (requestId !== detailRequestRef.current) return;
      if (profileError || pixError) throw profileError || pixError;
      const r = Array.isArray(revealed) ? revealed[0] : revealed;
      if (r) { setRevealedDoc(r.document_number ?? null); setRevealedLegacyPix(r.pix_key ?? null); }
      if (pixData) setRevealedPixKeys(pixData as PixKey[]);
      setPiiRevealed(true);
      await logAdminAction("reveal_pii", "profile", selectedUser.user_id, { revealed_fields: ["document_number", "pix_key", "pix_keys"] });
      toast.success("Dados sensíveis revelados. A consulta fica na auditoria.");
    } catch (e) {
      toast.error("Erro ao revelar dados: " + (e instanceof Error ? e.message : "desconhecido"));
    }
  };

  const openUserDetail = async (profile: Tables<"profiles">) => {
    if (!isAdmin) return;
    const requestId = ++detailRequestRef.current;
    setDetailError(null);
    setEffectiveMaxTicket(null);
    setSelectedUser(profile);
    setLoading(true);
    setEmailVerified(null);
    supabase.functions
      .invoke("admin-set-email-verified", { body: { targetUserId: profile.user_id, action: "status" } })
      .then(({ data }) => { if (requestId === detailRequestRef.current && data?.success) setEmailVerified(!!data.verified); })
      .catch(() => { /* silent */ });
    setUserLogs([]); setUserProducts([]); setUserTransactions([]); setUserDisputes([]);
    setBalanceAdjustments([]); setIpHistory([]); setUserRetention(null); setAdminNotes("");
    setPiiRevealed(false); setRevealedDoc(null); setRevealedPixKeys(null); setRevealedLegacyPix(null);
    setFeeErrors({});

    try {
      const [logsRes, productsRes, txRes, feesRes, adjRes, disputesRes, retRes, ipRes, notesRes] = await Promise.all([
        supabase.from("activity_logs").select("id, user_id, action, entity_type, entity_id, old_data, new_data, created_at").eq("user_id", profile.user_id).order("created_at", { ascending: false }).limit(300),
        supabase.from("products").select("id, user_id, name, price, status, created_at, image_url").eq("user_id", profile.user_id).order("created_at", { ascending: false }).limit(200),
        supabase.from("transactions").select("id, user_id, product_id, amount, fee_amount, net_amount, refunded_amount, status, payment_method, customer_name, customer_email, customer_phone, customer_document, created_at").eq("user_id", profile.user_id).eq("is_simulated", false).order("created_at", { ascending: false }).limit(1000),
        supabase.from("custom_user_fees").select("id, user_id, pix_percentage, pix_fixed, card_percentage, card_fixed, boleto_percentage, boleto_fixed, withdrawal_fee, max_ticket, admin_user_id").eq("user_id", profile.user_id).maybeSingle(),
        supabase.from("balance_adjustments").select("id, user_id, amount, type, reason, admin_user_id, created_at").eq("user_id", profile.user_id).order("created_at", { ascending: false }).limit(200),
        supabase.from("disputes").select("id, seller_user_id, transaction_id, amount, type, status, reason, created_at").eq("seller_user_id", profile.user_id).order("created_at", { ascending: false }).limit(200),
        supabase.from("retention_settings").select("id, user_id, pix_retention_pct, card_retention_pct, retention_days, card_release_days").eq("user_id", profile.user_id).maybeSingle(),
        supabase.from("ip_logs").select("ip, user_agent, country, source, created_at").eq("user_id", profile.user_id).order("created_at", { ascending: false }).limit(100),
        // Observações internas ficam fora de `profiles` (o próprio seller lê a linha inteira do perfil dele).
        supabase.from("seller_admin_notes").select("notes").eq("user_id", profile.user_id).maybeSingle(),
      ]);
      if (requestId !== detailRequestRef.current) return;
      // As observações carregam à parte: se falharem, o resto da ficha abre e só o salvar das observações fica travado.
      const failed = [logsRes, productsRes, txRes, feesRes, adjRes, disputesRes, retRes, ipRes].find((result) => result.error);
      if (failed?.error) throw failed.error;
      if (logsRes.data) { const parsed = z.array(activityLogSchema).safeParse(logsRes.data); setUserLogs(parsed.success ? parsed.data : []); }
      if (productsRes.data) setUserProducts(productsRes.data as Tables<"products">[]);
      if (txRes.data) setUserTransactions(txRes.data as Tables<"transactions">[]);
      if (adjRes.data) setBalanceAdjustments(adjRes.data);
      if (disputesRes.data) setUserDisputes(disputesRes.data as Dispute[]);
      if (ipRes.data) setIpHistory(ipRes.data as IpLog[]);
      setNotesFailed(Boolean(notesRes.error));
      setAdminNotes(notesRes.data?.notes ?? "");
      setUserRetention(retRes.data ? (retRes.data as RetentionSettings) : null);
      const draft = feeDraftFrom(feesRes.data);
      setFeeDraft(draft); setFeeSaved(draft);
      try {
        const { data: eff } = await supabase.rpc("get_user_max_ticket", { _user_id: profile.user_id });
        if (requestId !== detailRequestRef.current) return;
        setEffectiveMaxTicket(eff != null ? Number(eff) : null);
      } catch { setEffectiveMaxTicket(null); }
    } catch (e) {
      if (requestId !== detailRequestRef.current) return;
      setDetailError("Não foi possível carregar a ficha completa.");
      toast.error("Erro ao carregar dados da gateway: " + (e instanceof Error ? e.message : "desconhecido"));
    } finally {
      if (requestId === detailRequestRef.current) setLoading(false);
    }
  };

  const closeSheet = () => { ++detailRequestRef.current; setSelectedUser(null); };

  /* ── Ficha da gateway cliente (`?gw=`): a página inteira, com as seções da ficha antiga nas abas ── */
  const showcase = useAdminShowcase();
  const vitrineFicha = gatewayKey && showcase ? showcase.ficha(gatewayKey) : null;
  const fichaUserId = gatewayKey ? (ADMIN_SHOWCASE_ON ? vitrineFicha?.userId ?? null : gatewayKey) : null;
  const fichaReal = useFichaReal(fichaUserId, isAdmin && !ADMIN_SHOWCASE_ON);
  const ficha = ADMIN_SHOWCASE_ON ? vitrineFicha ?? undefined : fichaReal.data;
  const fichaMissing = ADMIN_SHOWCASE_ON && Boolean(gatewayKey) && Boolean(showcase) && !vitrineFicha;
  const [fichaTab, setFichaTabState] = useState<FichaTab>("resumo");
  const setFichaTab = (t: FichaTab) => { setFichaTabState(t); if (t !== "resumo" && t !== "subaccounts") setDetailTab(t); };
  useEffect(() => {
    if (!fichaUserId || !isAdmin) return;
    let live = true;
    void (async () => {
      const { data } = await supabase.from("profiles").select("*").eq("user_id", fichaUserId).maybeSingle();
      if (live && data) await openUserDetail(data);
    })();
    return () => { live = false; };
  }, [fichaUserId, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!gatewayKey) return;
    onTitle?.({ title: ficha?.shortName ?? "Gateway", sub: "Ficha da gateway cliente, com tudo o que a equipe precisa para operar a conta.", crumb: { label: "Gateways clientes", onClick: () => onCloseGateway?.() } });
  }, [gatewayKey, ficha?.shortName]); // eslint-disable-line react-hooks/exhaustive-deps

  const { busy: kycBusy, approve: approveKyc, reject: rejectKyc } = useKycDecision({
    enabled: isAdmin,
    onDone: (userId, kind) => {
      if (kind === "approved") setApprovalManager("default");
      reloadSeller();
      if (selectedUser?.user_id === userId) closeSheet();
    },
  });
  // `admin_approve_seller_with_manager` exige senha confirmada nos últimos 10 minutos (`assert_recent_auth`).
  const handleApproveKyc = (userId: string) => {
    if (!userId || kycBusy) return;
    const blocked = selectedUser?.user_id === userId && selectedUser.account_status === "blocked";
    confirm(blocked ? "Aprovar esta conta bloqueada. Ela volta a operar e a gateway é avisada." : "Aprovar a verificação desta gateway. Ele é avisado e passa a operar.",
      async () => { await approveKyc(userId, approvalManager); });
  };
  const handleRejectKyc = async (userId: string) => {
    const reason = await ask({
      title: "Recusar o cadastro?", description: "A gateway recebe o motivo na notificação e pode corrigir e reenviar os documentos.",
      label: "Motivo da recusa (a gateway lê)", placeholder: "Ex.: documento ilegível, foto cortada, nome divergente", confirmLabel: "Enviar recusa", tone: "danger", maxLength: 500,
    });
    if (reason) await rejectKyc(userId, reason);
  };

  const handleFreezeBalance = async (userId: string, freeze: boolean) => {
    if (!isAdmin) return;
    const reason = await ask({
      title: freeze ? "Congelar esta conta?" : "Descongelar esta conta?",
      description: freeze ? "Os saques da gateway ficam bloqueados até você descongelar." : "Os saques da gateway voltam a ser liberados.",
      label: "Justificativa", confirmLabel: freeze ? "Continuar e congelar" : "Continuar e descongelar", tone: freeze ? "danger" : "default",
    });
    if (!reason) return;
    confirm(freeze ? "Congelar a conta e bloquear saques desta gateway." : "Descongelar a conta e liberar saques desta gateway.", async () => {
      const { error } = await supabase.rpc("admin_freeze_account", { _user_id: userId, _freeze: freeze, _reason: reason });
      if (error) { toast.error(friendlyError(error)); return; }
      setSelectedUser((previous) => previous?.user_id === userId ? { ...previous, balance_frozen: freeze } : previous);
      toast.success(freeze ? "Conta bloqueada: saldo congelado e saques parados." : "Conta desbloqueada: saques liberados."); reloadSeller();
      void queryClient.invalidateQueries({ queryKey: ["admin-gateway-ficha"] });
    });
  };

  // Marcar o e-mail como verificado libera a entrega de conteúdo para a conta: pede motivo e senha (antes era um clique).
  const handleSetEmailVerified = async (userId: string, verified: boolean) => {
    if (!isAdmin) return;
    const reason = await ask({
      title: verified ? "Marcar o e-mail como verificado?" : "Remover a verificação do e-mail?",
      description: verified ? "Compras feitas com este e-mail passam a entregar o conteúdo para esta conta. Confira que o e-mail é mesmo da gateway." : "A conta volta a precisar confirmar o e-mail.",
      confirmLabel: verified ? "Continuar e marcar" : "Continuar e remover", tone: verified ? "danger" : "default",
    });
    if (!reason) return;
    confirm(verified ? "Marcar o e-mail desta gateway como verificado." : "Remover a verificação do e-mail desta gateway.", async () => {
      setEmailVerifyLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke("admin-set-email-verified", { body: { targetUserId: userId, action: "set", verified, reason } });
        if (error || !data?.success) { toast.error(await functionErrorMessage(error, data, "Não foi possível alterar a verificação do e-mail.")); return; }
        setEmailVerified(verified);
        toast.success(verified ? "E-mail marcado como verificado." : "Verificação de e-mail removida.");
        await logAdminAction(verified ? "email_verify" : "email_unverify", "auth.user", userId, { verified, reason });
      } finally {
        setEmailVerifyLoading(false);
      }
    });
  };

  // Banir passa por uma função só no banco, com motivo e a senha confirmada há pouco (o servidor confere).
  const handleBanSeller = async (userId: string) => {
    if (!isAdmin) return;
    const reason = await ask({
      title: "Banir esta gateway?",
      description: "A conta é bloqueada, o saldo congelado, os produtos e links saem do ar, o login é barrado e as sessões abertas caem.",
      label: "Motivo", placeholder: "Ex.: fraude confirmada nas vendas de outubro", confirmLabel: "Continuar e banir", tone: "danger",
    });
    if (!reason) return;
    confirm("Banir esta gateway.", async () => {
      const { data, error } = await supabase.rpc("admin_ban_seller", { _target: userId, _reason: reason });
      if (error) { toast.error(friendlyError(error)); return; }
      const result = (data ?? {}) as { products?: number; payment_links?: number };
      toast.success(`Gateway banida. ${result.products ?? 0} produto(s) e ${result.payment_links ?? 0} link(s) saíram do ar.`);
      reloadSeller(); closeSheet();
    });
  };

  const handleImpersonate = (userId: string) => {
    if (!isAdmin) return;
    confirm("Você vai entrar no painel como este usuário. Tudo fica registrado na auditoria.", () => openImpersonation(userId));
  };
  const openImpersonation = async (userId: string) => {
    setImpersonating(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-impersonate", { body: { targetUserId: userId } });
      if (error || !data?.success) { toast.error(await functionErrorMessage(error, data, "Não foi possível acessar como este usuário.")); return; }
      const { impersonation_token, target_email, target_name, target_user_id, expires_at } = data;
      if (!impersonation_token || !expires_at) { toast.error("Sessão de impersonação indisponível"); return; }
      const expectedOrigin = window.location.origin;
      const target = window.open(expectedOrigin + "/impersonate-receiver", "_blank");
      if (!target) { toast.error("Permita pop-ups para impersonar este usuário"); return; }
      let delivered = false;
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== expectedOrigin || event.source !== target || event.data?.type !== "IMPERSONATE_READY" || delivered) return;
        delivered = true;
        try { target.postMessage({ type: "IMPERSONATE_TOKENS", impersonation_token, target_email, target_name, target_user_id, expires_at }, expectedOrigin); } catch { /* noop */ }
        window.removeEventListener("message", onMessage);
      };
      window.addEventListener("message", onMessage);
      setTimeout(() => { window.removeEventListener("message", onMessage); }, 15_000);
      toast.success(`Abrindo dashboard como ${target_email || target_name || userId.slice(0, 8)}`);
    } catch {
      toast.error("Erro na impersonação");
    } finally {
      setImpersonating(false);
    }
  };

  const handleSaveAdminNotes = async () => {
    if (!selectedUser || !isAdmin || notesFailed) return;
    const notes = adminNotes.trim().slice(0, 5000);
    const { error } = await supabase.from("seller_admin_notes").upsert({ user_id: selectedUser.user_id, notes }, { onConflict: "user_id" });
    if (error) { toast.error("Não foi possível salvar as observações."); return; }
    toast.success("Observações salvas.");
    await logAdminAction("update_admin_notes", "profile", selectedUser.user_id, { length: notes.length });
  };

  const handleSetSellerType = async (userId: string, sellerType: string | null) => {
    if (!isAdmin) return;
    const reason = await ask({
      title: sellerType ? `Classificar como ${sellerTypeLabel(sellerType)}?` : "Remover a classificação?",
      description: "Marcação interna de risco: não muda nada para a gateway nem para o checkout.", confirmLabel: sellerType ? "Classificar" : "Remover classificação",
    });
    if (!reason) return;
    const { data, error } = await supabase.from("profiles").update({ seller_type: sellerType }).eq("user_id", userId).select("user_id");
    if (error || !data?.length) { toast.error(error ? friendlyError(error) : "A classificação não foi alterada."); return; }
    toast.success(`Gateway classificada como ${sellerType ? sellerTypeLabel(sellerType) : "sem classificação"}.`);
    setSelectedUser((previous) => previous?.user_id === userId ? { ...previous, seller_type: sellerType } : previous);
    await logAdminAction("set_seller_type", "profile", userId, { seller_type: sellerType, reason });
    reloadSeller();
  };

  // Bloquear Pix/cartão/boleto vale para produtos, links e checkout: pede motivo e senha. Grava pelo servidor
  // (`admin_set_seller_payment_methods`: senha recente conferida no banco + auditoria), só a forma que mudou.
  const handleTogglePaymentMethod = async (key: "pix_enabled" | "boleto_enabled" | "credit_card_enabled", label: string, next: boolean) => {
    if (!selectedUser || !isAdmin || methodBusy) return;
    const profile = selectedUser;
    const reason = await ask({
      title: next ? `Liberar ${label}?` : `Bloquear ${label}?`,
      description: next ? `${label} volta a aparecer nos produtos, links e checkouts desta gateway.` : `${label} some dos produtos, links e checkouts desta gateway na hora.`,
      confirmLabel: next ? `Liberar ${label}` : `Bloquear ${label}`, tone: next ? "default" : "danger",
    });
    if (!reason) return;
    confirm(`${next ? "Liberar" : "Bloquear"} ${label} para ${profile.full_name || profile.email || "este seller"}.`, async () => {
      setMethodBusy(key);
      const { data, error } = await supabase.rpc("admin_set_seller_payment_methods", {
        _user_id: profile.user_id,
        _pix: key === "pix_enabled" ? next : null,
        _card: key === "credit_card_enabled" ? next : null,
        _boleto: key === "boleto_enabled" ? next : null,
        _reason: reason,
      });
      setMethodBusy(null);
      if (error || !data) { toast.error(error ? friendlyError(error) : "A forma de pagamento não foi alterada."); return; }
      setSelectedUser((previous) => previous?.user_id === profile.user_id ? { ...previous, [key]: next } : previous);
      toast.success(`${label} ${next ? "liberado" : "bloqueado"}.`);
      reloadSeller();
    });
  };

  // Taxas e limite por venda valem de verdade (a taxa de saque individual vence a da plataforma): valida, pede
  // motivo e senha. Antes "0" no limite por venda passava e travava todas as vendas do seller.
  const handleSaveCustomFees = async () => {
    if (!selectedUser || !isAdmin || feeBusy) return;
    const checked = checkSellerFees(feeDraft);
    if (checked.errors) { setFeeErrors(checked.errors); toast.error("Confira os campos marcados."); return; }
    setFeeErrors({});
    const before = checkSellerFees(feeSaved).values;
    const after = checked.values;
    if (before && sameFees(before, after)) { toast.info("Nada mudou nas taxas."); return; }
    const change = before ? feesChangeText(before, after) : "taxas próprias";
    const profile = selectedUser;
    const reason = await ask({ title: "Salvar as taxas desta gateway?", description: change, confirmLabel: "Continuar e salvar", tone: "danger" });
    if (!reason) return;
    confirm(`Salvar as taxas de ${profile.full_name || profile.email || "este seller"}: ${change}.`, async () => {
      setFeeBusy(true);
      // Pelo servidor (`admin_set_seller_fees`): confere as faixas, a senha recente e grava a auditoria.
      const { error } = await supabase.rpc("admin_set_seller_fees", { _user_id: profile.user_id, _fees: after as unknown as Json, _reason: reason });
      setFeeBusy(false);
      if (error) { toast.error("Erro ao salvar taxas: " + friendlyError(error)); return; }
      setFeeSaved(feeDraft);
      toast.success("Taxas desta gateway salvas.");
      try { const { data: eff } = await supabase.rpc("get_user_max_ticket", { _user_id: profile.user_id }); setEffectiveMaxTicket(eff != null ? Number(eff) : null); } catch { /* mantém */ }
    });
  };

  const handleDeletePixKey = async (pk: PixKey) => {
    if (!isAdmin) return;
    const reason = await ask({ title: "Remover esta chave Pix?", description: "A chave sai do cadastro da gateway. Ele precisará cadastrar outra para sacar.", confirmLabel: "Continuar e remover", tone: "danger" });
    if (!reason) return;
    confirm("Remover uma chave Pix de saque desta gateway.", async () => {
      const { error } = await supabase.from("pix_keys").delete().eq("id", pk.id);
      if (error) { toast.error("Erro ao remover chave: " + friendlyError(error)); return; }
      toast.success("Chave Pix removida.");
      await logAdminAction("delete_pix_key", "pix_key", pk.id, { reason });
      setRevealedPixKeys((prev) => prev?.filter((k) => k.id !== pk.id) ?? null);
    });
  };

  // Blacklist pela mesma RPC da aba Anti-Fraude (motivo + senha + auditoria no banco), não mais por escrita direta.
  const handleBlacklist = async (kind: "email" | "doc", raw: string) => {
    const doc = kind === "doc" ? blacklistDocType(raw) : null;
    if (kind === "doc" && !doc) { toast.error("Só dá para incluir CPF com 11 números ou CNPJ com 14."); return; }
    const type = kind === "email" ? "email" : doc!.type;
    const value = kind === "email" ? raw.trim().toLowerCase() : doc!.value;
    const reason = await ask({
      title: `Adicionar ${type === "email" ? "o e-mail" : type.toUpperCase()} à blacklist?`, description: "Novas compras com este dado passam a ser barradas em toda a plataforma.",
      label: "Motivo da blacklist", presets: type === "email" ? ["Comportamento abusivo", "Fraude confirmada"] : ["Fraude confirmada", "Chargebacks repetidos"], confirmLabel: "Adicionar à blacklist", tone: "danger",
    });
    if (!reason) return;
    confirm(`Adicionar ${type === "email" ? "um e-mail" : `um ${type.toUpperCase()}`} de comprador à blacklist global.`, async () => {
      const { error } = await supabase.rpc("admin_blacklist_add" as never, { _type: type, _value: value, _reason: reason } as never);
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success(type === "email" ? "E-mail adicionado à blacklist global." : `${type.toUpperCase()} adicionado à blacklist global.`);
    });
  };

  const handleRefundLast = async (tx: Tables<"transactions">) => {
    if (!selectedUser || !isAdmin) return;
    const value = refundableOf(tx);
    if (value <= 0) { toast.error("Esta venda já foi reembolsada por inteiro."); return; }
    const profile = selectedUser;
    const reason = await ask({ title: "Estornar a última compra?", description: <>Reserva <Money value={value} /> do saldo da gateway e manda o pedido para a aprovação manual. Nenhum dinheiro sai agora.</>, label: "Motivo do reembolso", confirmLabel: "Continuar e estornar", tone: "danger" });
    if (!reason) return;
    confirm(`Reservar R$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} do saldo da gateway e enviar à fila de aprovação manual.`, async () => {
      const { error } = await supabase.rpc("admin_refund_transaction", { _transaction_id: tx.id, _amount: value, _reason: reason });
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success("Reembolso enviado à aprovação manual"); reloadSeller(); await openUserDetail(profile);
    });
  };
  const handleOpenDispute = async (tx: Tables<"transactions">) => {
    if (!selectedUser || !isAdmin) return;
    const type = tx.payment_method === "pix" ? "medpix" : "chargeback";
    const profile = selectedUser;
    const reason = await ask({ title: type === "medpix" ? "Abrir MED Pix?" : "Abrir chargeback?", description: "O valor desta venda fica retido enquanto a disputa estiver aberta.", label: "Motivo da reclamação da adquirente", confirmLabel: "Continuar e abrir", tone: "danger" });
    if (!reason) return;
    confirm(`Abrir ${type === "medpix" ? "MED Pix" : "chargeback"} e congelar o valor desta venda, sem devolução automática.`, async () => {
      const { error } = await supabase.rpc("admin_open_dispute", { _transaction_id: tx.id, _type: type, _reason: reason, _deadline_days: 7 });
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success("Disputa registrada com retenção auditada"); reloadSeller(); await openUserDetail(profile);
    });
  };

  /* ── Números derivados do que a ficha carregou ── */
  const deletedProducts = userLogs.filter((l) => l.action === "product_deleted").map((l) => {
    const od = deletedProductDataSchema.safeParse(l.old_data ?? {});
    const data = od.success ? od.data : {};
    return { id: l.entity_id, name: data.name || "Desconhecido", price: data.price ?? 0, deletedAt: l.created_at };
  });
  const userApproved = userTransactions.filter((t) => isApprovedTransaction(t.status));
  const openStatuses = ["open", "in_review", "pending_recorrer"];
  const userMedOpen = userDisputes.filter((d) => openStatuses.includes(d.status)).length;
  const userMedAmount = userDisputes.reduce((a, d) => a + Number(d.amount || 0), 0);
  const capped = userTransactions.length >= 1000;

  type BuyerEntry = { key: string; name: string; email: string; phone: string; document: string; total: number; count: number; txs: Tables<"transactions">[]; lastAt: string };
  const buyers = useMemo(() => {
    const map = new Map<string, BuyerEntry>();
    userTransactions.forEach((t) => {
      const key = t.customer_email?.trim().toLowerCase() || t.customer_document || t.id;
      const e: BuyerEntry = map.get(key) || { key, name: t.customer_name || "", email: t.customer_email || "", phone: t.customer_phone || "", document: t.customer_document || "", total: 0, count: 0, txs: [], lastAt: "" };
      if (isApprovedTransaction(t.status)) { e.total += Number(t.amount); e.count += 1; }
      e.txs.push(t);
      if (!e.lastAt || new Date(t.created_at) > new Date(e.lastAt)) e.lastAt = t.created_at;
      map.set(key, e);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [userTransactions]);

  /* ── Ficha ── */
  const groups: SheetGroup[] = SECTIONS.map((g) => ({
    title: g.title,
    items: g.items.map((it) => ({ ...it, count: it.value === "disputes" && userMedOpen > 0 ? userMedOpen : undefined })),
  }));
  const identity: SellerIdentity | null = shown ? {
    userId: shown.user_id, name: shown.full_name || shown.email || "Sem nome", email: shown.email, avatarUrl: shown.avatar_url,
    status: sellerStatus(shown.account_status), frozen: shown.balance_frozen === true, classification: sellerTypeLabel(shown.seller_type),
    facts: [
      ...(shown.phone ? [{ label: "Telefone", value: formatPhone(shown.phone) }] : []),
      { label: "Último IP", value: <span className="cn-code">{shown.last_ip || "não registrado"}</span> },
      { label: "Conta criada", value: dateOnly(shown.created_at) },
    ],
  } : null;

  const actions = shown && (
    <>
      <Button size="sm" variant="glass" icon={<LogIn />} busy={impersonating} onClick={() => handleImpersonate(shown.user_id)}>Entrar como a gateway</Button>
      {shown.balance_frozen
        ? <Button size="sm" variant="glass" icon={<Unlock />} onClick={() => void handleFreezeBalance(shown.user_id, false)}>Descongelar</Button>
        : <Button size="sm" variant="glass" icon={<Snowflake />} onClick={() => void handleFreezeBalance(shown.user_id, true)}>Congelar saldo</Button>}
      <Menu label="Mais ações da conta" trigger={<button type="button" className="sx-more" aria-label="Mais ações da conta"><Icon name="dots" size={18} /></button>}>
        {emailVerified !== true && <MenuItem icon={<CheckCircle2 />} disabled={emailVerifyLoading || emailVerified === null} onSelect={() => void handleSetEmailVerified(shown.user_id, true)}>Marcar e-mail como verificado</MenuItem>}
        {emailVerified === true && <MenuItem icon={<AlertTriangle />} disabled={emailVerifyLoading} onSelect={() => void handleSetEmailVerified(shown.user_id, false)}>Remover verificação do e-mail</MenuItem>}
        <MenuSeparator />
        <MenuItem tone="danger" icon={<UserX />} onSelect={() => void handleBanSeller(shown.user_id)}>Banir a conta</MenuItem>
      </Menu>
    </>
  );

  const banner = shown && shown.account_status !== "approved" ? (
    <div className="sx-review" role="group" aria-label="Decisão do cadastro">
      <IconChip tone={shown.account_status === "pending_review" ? "amber" : shown.account_status === "pending" ? "slate" : "coral"}><Icon name="shield" /></IconChip>
      <p className="sx-review-text">
        <b>{shown.account_status === "blocked" ? "Conta bloqueada" : shown.account_status === "rejected" ? "Cadastro recusado" : "Cadastro esperando decisão"}</b>
        <span>Aprovar libera produtos e saques. A análise completa dos documentos fica em Verificações.</span>
      </p>
      <div className="sx-review-actions">
        <Select size="sm" aria-label="Gerente na aprovação" value={approvalManager} onValueChange={setApprovalManager} className="sx-select"
          options={[{ value: "default", label: "Gerente padrão" }, { value: "none", label: "Sem gerente" }, ...managerOptions.map((m) => ({ value: m.user_id, label: m.label }))]} />
        {["pending", "pending_review"].includes(shown.account_status || "") && <Button size="sm" variant="danger-quiet" disabled={kycBusy} onClick={() => void handleRejectKyc(shown.user_id)}>Recusar</Button>}
        <Button size="sm" variant="primary" busy={kycBusy} icon={<CheckCircle2 />} onClick={() => handleApproveKyc(shown.user_id)}>Aprovar</Button>
      </div>
      {managersFailed && <p className="sx-review-warn">Não foi possível carregar a lista de gerentes: a aprovação usa o gerente padrão.</p>}
    </div>
  ) : null;

  const seller = shown ? { user_id: shown.user_id, name: shown.full_name || shown.email || "Gateway", email: shown.email } : null;

  const renderSection = (): ReactNode => {
    if (!shown || !seller) return null;
    if (detailError) return <Notice tone="bad" title={detailError} actions={<Button size="sm" onClick={() => void openUserDetail(shown)}>Tentar de novo</Button>}>Confira a conexão. O que não carregou não aparece como zero.</Notice>;
    if (detailTab === "overview") return <Seller360Panel userId={shown.user_id} onChanged={reloadSeller} />;
    if (loading) return <div className="sx-stack"><SkeletonRows rows={6} /></div>;
    switch (detailTab) {
      case "info": return renderInfo();
      case "notes": return (
        <div className="sx-stack">
          <SheetCard title="Observação fixa" description="Um texto só, que a equipe edita. Use para combinados e o contexto da conta.">
            {notesFailed && <Notice tone="bad" title="Não conseguimos carregar a observação salva.">Para não apagar o que já existe, salvar fica travado até a ficha abrir de novo.</Notice>}
            <Field label="Observação interna" hint={`${adminNotes.length.toLocaleString("pt-BR")} de 5.000 caracteres`}>
              {(c) => <Textarea {...c} rows={7} maxLength={5000} disabled={notesFailed} placeholder="Anotações internas, combinados com a gateway, histórico de contato…" value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} />}
            </Field>
            <div className="sx-card-actions"><Button variant="soft" size="sm" disabled={notesFailed} onClick={() => void handleSaveAdminNotes()}>Salvar observação</Button></div>
          </SheetCard>
          <SheetCard title="Notas com data" description="Registros que não se editam nem se apagam. A equipe da carteira lê as notas feitas depois do vínculo.">
            <SellerNotesSection key={shown.user_id} userId={shown.user_id} />
          </SheetCard>
        </div>
      );
      case "financial": return (
        <div className="sx-stack">
          <BalanceAdjustCard userId={shown.user_id} onDone={() => { reloadSeller(); void openUserDetail(shown); }} />
          <WithdrawalBlockCard sellerId={shown.user_id} sellerName={seller.name} />
          {balanceAdjustments.length > 0 && (
            <SheetCard title="Ajustes feitos" description={`Os ${balanceAdjustments.length >= 200 ? "200 mais recentes" : `${balanceAdjustments.length} registrados`}.`}>
              <RowList className="sx-scroll" items={balanceAdjustments.map((adj) => ({
                key: adj.id, lead: <IconChip tone={adj.type === "credit" ? "teal" : "coral"} size="sm"><Icon name={adj.type === "credit" ? "arrow-down" : "arrow-up"} /></IconChip>,
                title: adj.reason || (adj.type === "credit" ? "Crédito manual" : "Débito manual"), sub: dateTime(adj.created_at),
                end: <Money value={adj.type === "credit" ? Number(adj.amount) : -Number(adj.amount)} signed tone={adj.type === "credit" ? "ok" : "bad"} />,
              }))} />
            </SheetCard>
          )}
          <SheetCard title="Saques" description="Pedidos de saque desta gateway. Recusar devolve o valor ao saldo.">
            <SellerWithdrawalsSection userId={shown.user_id} onChanged={reloadSeller} />
          </SheetCard>
        </div>
      );
      case "fees": return renderFees();
      case "retention": return (
        <div className="sx-stack">
          <SheetCard title="Liberação do cartão" description="Quanto tempo uma venda no cartão fica retida antes de virar saldo. Vale só para vendas feitas depois da mudança."
            action={<StatusTag tone={userRetention?.card_release_days ? "info" : "neutral"} size="sm">{userRetention?.card_release_days ? "Prazo próprio" : "Padrão"}</StatusTag>}>
            <div className="sx-inline">
              <IconChip tone="blue"><Icon name="card" /></IconChip>
              <p className="sx-inline-text"><b>{userRetention?.card_release_days ? releaseLabel(userRetention.card_release_days) : "Segue o padrão da plataforma"}</b><small>O padrão e a lista de prazos próprios ficam em Configurações.</small></p>
              {userRetention?.card_release_days ? <Button size="sm" variant="ghost" onClick={() => setReleaseClear(true)}>Voltar ao padrão</Button> : null}
              <Button size="sm" variant="soft" onClick={() => setReleaseEdit({ seller, days: userRetention?.card_release_days ?? null })}>{userRetention?.card_release_days ? "Alterar prazo" : "Definir prazo próprio"}</Button>
            </div>
          </SheetCard>
          <SellerReserveCard seller={seller} canEdit={isAdmin} />
          <SellerCryptoCard seller={seller} canEdit={isAdmin} />
        </div>
      );
      case "pix": return renderPix();
      case "compliance": return renderCompliance();
      case "disputes": return renderDisputes();
      case "buyers": return renderBuyers();
      case "logs": return renderLogs();
      default: return null;
    }
  };

  const renderInfo = () => {
    if (!shown) return null;
    const methods = [
      // A sub só opera Pix: cartão e boleto ficam guardados no perfil, mas não aparecem mais aqui.
      { key: "pix_enabled" as const, label: "Pix", icon: <Icon name="pix" />, tone: "teal" as const },
    ];
    return (
      <div className="sx-stack">
        {shown.kyc_rejection_reason && <Notice tone="bad" title="Motivo da última recusa da verificação">{shown.kyc_rejection_reason}</Notice>}
        <SheetCard title="Cadastro" description="Documento mascarado. O número completo aparece em Chaves Pix, com a consulta registrada.">
          <FactGrid items={[
            { label: "Nome completo", value: shown.full_name },
            { label: "E-mail", value: shown.email },
            { label: "Telefone", value: formatPhone(shown.phone ?? null) },
            { label: docTypeLabel(shown.document_type) ?? "Documento", value: piiRevealed ? (revealedDoc ?? maskDoc(shown.document_number)) : maskDoc(shown.document_number), mono: true },
            { label: "Situação da conta", value: accountStatusLabel(shown.account_status) },
            { label: "E-mail verificado", value: emailVerified === null ? "Conferindo…" : emailVerified ? "Sim" : "Não" },
            { label: "Cadastro", value: dateTime(shown.created_at) },
            { label: "Saldo congelado", value: shown.balance_frozen ? "Sim" : "Não" },
          ]} />
          <SignupInfo userId={shown.user_id} />
        </SheetCard>
        <div className="sx-split">
          <SheetCard title="Classificação" description="Marcação interna de risco. Não muda nada para a gateway.">
            <Segmented label="Classificação da gateway" value={shown.seller_type === "white" || shown.seller_type === "black" ? shown.seller_type : "unset"}
              onChange={(v) => { const next = v === "unset" ? null : v; if (next !== (shown.seller_type ?? null)) void handleSetSellerType(shown.user_id, next); }}
              items={[{ value: "white", label: "White" }, { value: "black", label: "Black" }, { value: "unset", label: "Sem" }]} />
          </SheetCard>
          <SheetCard title="Pix da gateway" description="Liga e desliga as cobranças Pix desta gateway. Mudar pede motivo e senha.">
            <div className="sx-toggles">
              {methods.map((m) => {
                const on = shown[m.key] !== false;
                return (
                  <ToggleRow key={m.key} checked={on} disabled={methodBusy !== null}
                    title={<span className="sx-toggle-title"><IconChip tone={on ? m.tone : "slate"} size="sm">{m.icon}</IconChip>{m.label}</span>}
                    description={on ? "Liberado" : "Bloqueado pela equipe"} aria-label={`${m.label}: ${on ? "liberado" : "bloqueado"}`}
                    onCheckedChange={(v) => void handleTogglePaymentMethod(m.key, m.label, v)} />
                );
              })}
            </div>
          </SheetCard>
        </div>
        <SheetCard title="Acessos" description={ipHistory.length ? `Últimos ${ipHistory.length} acessos registrados.` : "Nenhum acesso registrado ainda."}>
          {ipHistory.length > 0 && (
            <RowList className="sx-scroll" items={ipHistory.map((h, i) => ({
              key: String(i), lead: <IconChip tone={h.source === "signup" ? "amber" : "sky"} size="sm"><Globe /></IconChip>,
              title: <span className="cn-code">{h.ip}</span>,
              sub: `${h.source === "signup" ? "Cadastro" : "Login"}${h.country ? `, ${h.country}` : ""}, ${h.user_agent?.split(" ").slice(-2).join(" ") || "navegador não informado"}`,
              end: <span className="sx-time">{dateTime(h.created_at)}</span>,
            }))} />
          )}
        </SheetCard>
        <SheetCard title="Documentos da verificação" description="Abrir os documentos fica registrado na auditoria.">
          <SellerKycDocs sellerId={shown.user_id} />
        </SheetCard>
      </div>
    );
  };

  const feeField = (key: FeeKey, label: string, unit: "%" | "R$", placeholder: string) => (
    <Field label={label} error={feeErrors[key]} hint={key === "max_ticket" && effectiveMaxTicket != null ? <>Em vigor: <Money value={effectiveMaxTicket} /></> : undefined}>
      {(c) => <Input {...c} inputMode="decimal" placeholder={placeholder} value={feeDraft[key]} {...(unit === "%" ? { suffix: "%" } : { prefix: "R$" })}
        onChange={(e) => { const v = e.target.value; setFeeDraft((p) => ({ ...p, [key]: v })); if (feeErrors[key]) setFeeErrors((p) => ({ ...p, [key]: undefined })); }} />}
    </Field>
  );
  const renderFees = () => {
    const dirty = (Object.keys(feeDraft) as FeeKey[]).some((k) => feeDraft[k] !== feeSaved[k]);
    return (
      <div className="sx-stack">
        <Notice tone="info" title="Hoje só a taxa de saque e o limite por cobrança são aplicados.">A tarifa do Pix fica guardada e passa a valer quando a conta na instituição parceira estiver ligada. Campo em branco segue a plataforma.</Notice>
        <SheetCard title="Tarifas desta gateway" description="Salvar pede motivo e a sua senha. A mudança fica na auditoria.">
          <div className="sx-forms">
            <FormSection title="Pix recebido" description={`Percentual de 0 a ${FEE_LIMITS.pix_percentage.max}% e valor fixo por cobrança paga.`}>
              <div className="cn-form-cols">{feeField("pix_percentage", "Percentual", "%", "4,99")}{feeField("pix_fixed", "Valor fixo", "R$", "1,00")}</div>
            </FormSection>
            <FormSection title="Saque e limite" description="A taxa de saque vence a da plataforma. O limite por cobrança precisa ser maior que zero.">
              <div className="cn-form-cols">{feeField("withdrawal_fee", "Taxa por saque", "R$", "5,00")}{feeField("max_ticket", "Valor máximo por cobrança", "R$", "10.000,00")}</div>
            </FormSection>
          </div>
          <div className="sx-card-actions">
            {dirty && <Button variant="ghost" size="sm" disabled={feeBusy} onClick={() => { setFeeDraft(feeSaved); setFeeErrors({}); }}>Desfazer</Button>}
            <Button variant="primary" size="sm" busy={feeBusy} disabled={!dirty} onClick={() => void handleSaveCustomFees()}>Salvar taxas</Button>
          </div>
        </SheetCard>
      </div>
    );
  };

  const renderPix = () => {
    if (!shown) return null;
    return (
      <div className="sx-stack">
        <SheetCard title={`Chaves Pix${revealedPixKeys ? ` (${revealedPixKeys.length})` : ""}`} description="Protegidas por padrão. Revelar mostra também o documento completo e fica na auditoria."
          action={!piiRevealed ? <Button size="sm" variant="soft" icon={<Eye />} onClick={() => void revealPii()}>Ver chaves e documento</Button> : <StatusTag tone="warn" size="sm">Dados revelados</StatusTag>}>
          {!piiRevealed ? (
            <div className="sx-locked"><IconChip tone="navy" size="lg"><Key /></IconChip><p><b>Chaves protegidas</b><span>Revele para consultar os destinos de saque desta gateway.</span></p></div>
          ) : !revealedPixKeys || revealedPixKeys.length === 0 ? (
            <p className="sx-faint">Nenhuma chave Pix cadastrada.</p>
          ) : (
            <RowList items={revealedPixKeys.map((pk) => ({
              key: pk.id, lead: <IconChip tone="teal" size="sm"><Icon name="pix" /></IconChip>,
              title: <span className="cn-code sx-break">{displayPixKey(pk.key_value, pk.key_type)}</span>, sub: `${pixTypeLabel(pk.key_type)}, cadastrada em ${dateOnly(pk.created_at)}`,
              end: <Button size="sm" variant="danger-quiet" icon={<Trash2 />} aria-label="Remover esta chave Pix" onClick={() => void handleDeletePixKey(pk)}>Remover</Button>,
            }))} />
          )}
          {shown.pix_key && (
            <Notice tone="warn" title="Chave Pix antiga, salva no perfil">{pixTypeLabel(shown.pix_key_type)}: <span className="cn-code">{piiRevealed ? (revealedLegacyPix ?? maskPixValue(shown.pix_key)) : maskPixValue(shown.pix_key)}</span></Notice>
          )}
        </SheetCard>
      </div>
    );
  };

  const renderCompliance = () => (
    <div className="sx-stack">
      <MetricStrip label="Resumo de compliance" columns={4} items={[
        { label: "Produtos ativos", icon: <Icon name="box" />, tone: "blue", value: String(userProducts.filter((p) => p.status === "active").length), foot: `de ${userProducts.length} cadastrados` },
        { label: "Excluídos", icon: <Trash2 />, tone: "coral", value: String(deletedProducts.length), foot: "registrados nos logs" },
        { label: "Transações", icon: <Icon name="chart" />, tone: "sky", value: userTransactions.length.toLocaleString("pt-BR"), foot: capped ? "últimas 1.000" : "carregadas na ficha" },
        { label: "Estornos e CB", icon: <AlertTriangle />, tone: "amber", value: pctLabel(userTransactions.length ? (userTransactions.filter((t) => t.status === "refunded" || t.status === "chargeback").length / userTransactions.length) * 100 : 0), foot: "das transações carregadas" },
      ]} />
      <SheetCard title={`Produtos (${userProducts.length})`} description="O que cada produto vendeu, contado sobre as vendas carregadas nesta ficha.">
        {userProducts.length === 0 ? <p className="sx-faint">Nenhum produto cadastrado.</p> : (
          <ul className="sx-products">
            {userProducts.map((p) => {
              const txs = userTransactions.filter((t) => t.product_id === p.id);
              const paid = txs.filter((t) => isApprovedTransaction(t.status));
              const gross = paid.reduce((a, t) => a + Number(t.amount), 0);
              const net = paid.reduce((a, t) => a + Number(t.net_amount), 0);
              const refunds = txs.filter((t) => t.status === "refunded").length;
              const cbs = txs.filter((t) => t.status === "chargeback").length;
              const st = p.status === "active" ? { tone: "ok" as const, label: "Ativo" } : p.status === "pending_review" ? { tone: "warn" as const, label: "Em análise" } : { tone: "neutral" as const, label: p.status === "inactive" ? "Inativo" : p.status };
              return (
                <li key={p.id} className="sx-product">
                  <div className="sx-product-head">
                    {p.image_url ? <img src={p.image_url} alt="" className="sx-product-img" /> : <Avatar shape="soft" name={p.name} size="lg" />}
                    <div className="min-w-0">
                      <p className="sx-product-name" title={p.name}>{p.name}</p>
                      <p className="sx-product-sub"><StatusTag tone={st.tone} size="sm">{st.label}</StatusTag><Money value={Number(p.price)} /></p>
                    </div>
                  </div>
                  <dl className="sx-product-stats">
                    <div><dt>Vendas</dt><dd>{paid.length}</dd></div>
                    <div><dt>Bruto</dt><dd><Money value={gross} /></dd></div>
                    <div><dt>Líquido</dt><dd><Money value={net} /></dd></div>
                    <div data-hot={refunds + cbs > 0 || undefined}><dt>Estornos e CB</dt><dd>{refunds} e {cbs}</dd></div>
                  </dl>
                </li>
              );
            })}
          </ul>
        )}
      </SheetCard>
      {deletedProducts.length > 0 && (
        <SheetCard title={`Produtos excluídos (${deletedProducts.length})`}>
          <RowList items={deletedProducts.map((dp, i) => ({ key: `${dp.id}-${i}`, lead: <IconChip tone="coral" size="sm"><Trash2 /></IconChip>, title: dp.name, sub: `excluído em ${dateTime(dp.deletedAt)}`, end: <Money value={Number(dp.price)} /> }))} />
        </SheetCard>
      )}
    </div>
  );

  const renderDisputes = () => {
    const types = ["medpix", "pre_med_pix", "chargeback", "refund"] as const;
    const tones: MixPart["tone"][] = ["teal", "sky", "navy", "amber"];
    const parts: MixPart[] = types.map((t, i) => ({ key: disputeTypeLabel(t), value: userDisputes.filter((d) => d.type === t).length, tone: tones[i] })).filter((p) => p.value > 0);
    const rate = userApproved.length > 0 ? (userDisputes.length / userApproved.length) * 100 : 0;
    const cols: Column<Dispute>[] = [
      { key: "type", header: "Disputa", primary: true, cell: (d) => <Cell main={disputeTypeLabel(d.type)} sub={`aberta em ${dateOnly(d.created_at)}`} /> },
      { key: "status", header: "Situação", cell: (d) => { const st = disputeStatus({ status: d.status, seller_response: (d as { seller_response?: string | null }).seller_response ?? null }); return <StatusTag tone={st.tone === "success" ? "ok" : st.tone === "warning" ? "warn" : st.tone === "destructive" ? "bad" : st.tone === "info" ? "info" : "neutral"} size="sm">{st.label}</StatusTag>; } },
      { key: "reason", header: "Motivo", hideOnMobile: true, cell: (d) => <span className="sx-clip" title={d.reason || ""}>{d.reason || "—"}</span> },
      { key: "amount", header: "Valor", align: "end", mobileEnd: true, cell: (d) => <Money value={Number(d.amount)} /> },
      {
        key: "act", header: <span className="cn-sr">Decisão</span>, label: "Decisão", align: "end", actions: true,
        cell: (d) => openStatuses.includes(d.status) ? (
          <span className="sx-row-actions">
            <Button size="sm" variant="soft" onClick={() => setDeciding({ id: d.id, side: "seller", amount: Number(d.amount), typeLabel: disputeTypeLabel(d.type) })}>A favor da gateway</Button>
            <Button size="sm" variant="danger-quiet" onClick={() => setDeciding({ id: d.id, side: "buyer", amount: Number(d.amount), typeLabel: disputeTypeLabel(d.type) })}>A favor do comprador</Button>
          </span>
        ) : <span className="sx-faint">Decidida</span>,
      },
    ];
    return (
      <div className="sx-stack">
        <MetricStrip label="Resumo das disputas" columns={4} items={[
          { label: "Disputas", icon: <AlertTriangle />, tone: "coral", value: String(userDisputes.length), foot: userDisputes.length >= 200 ? "as 200 mais recentes" : "no histórico" },
          { label: "Abertas", icon: <Icon name="bell" />, tone: "amber", value: String(userMedOpen), foot: userMedOpen ? "esperando decisão" : "nenhuma aberta" },
          { label: "Valor contestado", icon: <Icon name="wallet" />, tone: "blue", value: <Money size="lg" value={userMedAmount} />, foot: "somado" },
          { label: "Por venda paga", icon: <Icon name="chart" />, tone: "sky", value: pctLabel(rate), foot: capped ? "sobre as últimas 1.000 vendas" : "das vendas carregadas" },
        ]} />
        {parts.length > 0 && (
          <SheetCard title="Por tipo">
            <MixBar label="Disputas por tipo" parts={parts} />
            <RowList items={types.map((t, i) => {
              const list = userDisputes.filter((d) => d.type === t);
              return { key: t, lead: <IconChip tone={tones[i] as ChipTone} size="sm"><AlertTriangle /></IconChip>, title: disputeTypeLabel(t), sub: `${list.length} ${list.length === 1 ? "disputa" : "disputas"}`, end: <Money value={list.reduce((a, d) => a + Number(d.amount || 0), 0)} /> };
            })} />
          </SheetCard>
        )}
        <SheetCard title="Histórico de disputas" description="Decidir aqui pede justificativa e a sua senha. A taxa de disputa é perguntada quando a gateway perde.">
          <DataTable caption="Disputas da gateway" columns={cols} rows={userDisputes} rowKey={(d) => d.id} empty={{ title: "Nenhuma disputa desta gateway." }} />
        </SheetCard>
      </div>
    );
  };

  const renderBuyers = () => {
    const cols: Column<BuyerEntry>[] = [
      { key: "buyer", header: "Cliente", primary: true, cell: (b) => <Cell lead={<Avatar shape="soft" name={b.name || b.email || "Cliente"} size="sm" />} main={b.name || "Sem nome"} sub={b.email || "sem e-mail"} /> },
      { key: "doc", header: "Documento", hideOnMobile: true, cell: (b) => <span className="cn-code">{maskTail(b.document) ?? "—"}</span> },
      { key: "phone", header: "Telefone", hideOnMobile: true, cell: (b) => <span className="cn-code">{maskTail(b.phone) ?? "—"}</span> },
      { key: "count", header: "Compras", align: "end", cell: (b) => <span className="sx-num"><b>{b.count}</b><small>última {b.lastAt ? dateOnly(b.lastAt) : "—"}</small></span> },
      { key: "total", header: "Total pago", align: "end", mobileEnd: true, cell: (b) => <Money value={b.total} /> },
      {
        key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true,
        cell: (b) => {
          const last = b.txs.find((t) => isApprovedTransaction(t.status));
          const canDispute = !!last && (last.payment_method === "pix" || last.payment_method === "credit_card" || last.payment_method === "card");
          return (
            <Menu label={`Ações para ${b.name || b.email || "este cliente"}`}>
              <MenuItem icon={<DollarSign />} disabled={!last || refundableOf(last) <= 0} onSelect={() => last && void handleRefundLast(last)}>Estornar a última compra</MenuItem>
              <MenuItem icon={<AlertTriangle />} disabled={!canDispute} hint={last?.payment_method === "boleto" ? "boleto não tem" : undefined} onSelect={() => last && void handleOpenDispute(last)}>Abrir MED ou chargeback</MenuItem>
              <MenuSeparator />
              <MenuItem tone="danger" icon={<Ban />} disabled={!b.email} onSelect={() => void handleBlacklist("email", b.email)}>E-mail na blacklist</MenuItem>
              <MenuItem tone="danger" icon={<UserX />} disabled={!blacklistDocType(b.document)} onSelect={() => void handleBlacklist("doc", b.document)}>Documento na blacklist</MenuItem>
            </Menu>
          );
        },
      },
    ];
    return (
      <div className="sx-stack">
        {capped && <Notice tone="warn">A lista usa as últimas 1.000 vendas desta gateway. Clientes mais antigos não aparecem e os totais param aí.</Notice>}
        <SheetCard title={`Clientes (${buyers.length.toLocaleString("pt-BR")})`} description="Documento e telefone só com o fim. Reembolsos vão para a aprovação manual; MED e chargeback retêm o valor da venda.">
          <DataTable caption="Clientes da gateway" columns={cols} rows={buyers} rowKey={(b) => b.key} empty={{ title: "Nenhum cliente comprou desta gateway ainda." }} />
        </SheetCard>
      </div>
    );
  };

  const renderLogs = () => (
    <div className="sx-stack">
      <SheetCard title="Alterações" description={userLogs.length ? `${userLogs.length >= 300 ? "As 300 mais recentes" : `${userLogs.length} registradas`} em produtos e cursos.` : undefined}>
        {userLogs.length === 0 ? <p className="sx-faint">Nenhuma alteração registrada nos produtos e cursos desta gateway.</p> : (
          <ol className="sx-logs">
            {userLogs.map((log) => {
              const meta = ACTION_LABELS[log.action] || { label: log.action, tone: "slate" as ChipTone, icon: Activity };
              const I = meta.icon;
              const changes = log.old_data && log.new_data && log.action.includes("updated")
                ? Object.keys(log.new_data).filter((k) => log.old_data?.[k] !== log.new_data?.[k]).map((k) => ({ k, from: displayLogValue(k, log.old_data?.[k]), to: displayLogValue(k, log.new_data?.[k]) }))
                : null;
              const snapshot = log.action.includes("deleted") ? log.old_data : log.action.includes("created") ? log.new_data : null;
              return (
                <li key={log.id} className="sx-log">
                  <IconChip tone={meta.tone} size="sm"><I /></IconChip>
                  <div className="sx-log-body">
                    <p className="sx-log-head"><b>{meta.label}</b><span className="sx-time">{dateTime(log.created_at)}</span></p>
                    {changes?.length ? <ul className="sx-log-diff">{changes.map((c) => <li key={c.k}><span>{c.k}</span><s>{c.from}</s><i aria-hidden>→</i><b>{c.to}</b></li>)}</ul> : null}
                    {snapshot ? <ul className="sx-log-diff">{Object.entries(snapshot).slice(0, 8).map(([k, v]) => <li key={k}><span>{k}</span><b>{displayLogValue(k, v)}</b></li>)}</ul> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </SheetCard>
    </div>
  );

  return (
    <CnRoot area="admin" className="sx-tab">
      {isAdmin ? (
        gatewayKey ? (
          fichaMissing ? (
            <Notice tone="warn" title="Gateway não encontrada" actions={<Button size="sm" onClick={() => onCloseGateway?.()}>Voltar às gateways</Button>}>O endereço aponta para uma gateway que não existe nesta carteira.</Notice>
          ) : (
            <GatewayFicha data={ficha} loading={!ficha} error={fichaReal.error} onRetry={() => void fichaReal.refetch()}
              tab={fichaTab} onTab={setFichaTab} section={fichaTab !== "resumo" && fichaTab !== "subaccounts" ? renderSection() : null}
              frozen={shown?.balance_frozen === true} busy={impersonating}
              onImpersonate={ficha?.userId ? () => handleImpersonate(ficha.userId!) : undefined}
              onBlock={ficha?.userId ? () => void handleFreezeBalance(ficha.userId!, !(shown?.balance_frozen === true)) : undefined}
              onAntifraud={() => onGo?.({ tab: "antifraud" })}
              onAllTransactions={() => onGo?.({ tab: "transactions" })} />
          )
        ) : (
        <SellersDirectory key={`${dateKey(dateRange.from)}:${dateKey(dateRange.to)}`} range={dateRange} enabled={isAdmin} money={fmtCurrency} onOpen={async (userId) => {
          if (onOpenGateway) { onOpenGateway(userId); return; }
          const { data, error } = await supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle();
          if (error || !data) { toast.error("Não foi possível abrir esta gateway"); return; }
          setDetailTab("overview");
          await openUserDetail(data);
        }} />
        )
      ) : (
        <Notice tone="info" title="A gestão de gateways é do administrador.">A equipe acompanha as contas da própria carteira no painel da equipe.</Notice>
      )}

      <SellerSheetFrame open={!!selectedUser && !gatewayKey} onClose={closeSheet} identity={identity} groups={groups} section={detailTab} onSection={setDetailTab} actions={actions} banner={banner}>
        {renderSection()}
      </SellerSheetFrame>

      <DisputeDecisionDialog target={deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); reloadSeller(); if (selectedUser) void openUserDetail(selectedUser); }} />
      <SellerReleaseDialog state={releaseEdit} onClose={() => setReleaseEdit(null)} globalDays={null} onSaved={() => { if (selectedUser) void openUserDetail(selectedUser); }} />
      <ReasonDialog open={releaseClear} onClose={() => setReleaseClear(false)} icon={<CalendarClock className="h-5 w-5" />} title="Voltar ao prazo padrão?"
        subtitle={selectedUser?.full_name || selectedUser?.email || undefined} confirmLabel="Voltar ao padrão" reason="required" presets={REASON_PRESETS.release}
        confirmText={`Remover o prazo próprio de ${selectedUser?.full_name || "este seller"}: ele volta ao prazo padrão da plataforma.`}
        onSubmit={async (reason) => {
          await callRpc("admin_clear_card_release", { _user_id: selectedUser!.user_id, _reason: reason });
          toast.success("Prazo próprio removido. A gateway foi avisada.");
          if (selectedUser) await openUserDetail(selectedUser);
        }}>
        <p className="text-[14px] leading-relaxed">As próximas vendas no cartão desta gateway seguem o prazo padrão da plataforma, e ela é avisada. As vendas já feitas mantêm a data que tinham.</p>
      </ReasonDialog>
      {askDialog}
      {sensitiveDialog}
    </CnRoot>
  );
}

const optionLabel = (options: ReadonlyArray<{ value: string; label: string }>, value: string | null | undefined) =>
  value ? options.find((o) => o.value === value)?.label ?? value : null;

/** O que o seller respondeu no cadastro (tabela `seller_signup_info`; contas antigas não têm). */
function SignupInfo({ userId }: { userId: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-seller-signup-info", userId],
    queryFn: async () => {
      const { data: row, error } = await supabase.from("seller_signup_info").select("company_name, business_segment, monthly_revenue_band, referral_source").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      return row;
    },
    staleTime: 60_000,
  });
  const fallback = isLoading ? "Carregando…" : isError ? "Não foi possível carregar" : null;
  return (
    <>
      <h4 className="sx-sub-title">Respostas do cadastro</h4>
      <FactGrid items={[
        { label: "Razão social", value: fallback ?? data?.company_name },
        { label: "O que vende", value: fallback ?? optionLabel(SEGMENT_OPTIONS, data?.business_segment) },
        { label: "Faturamento mensal informado", value: fallback ?? optionLabel(REVENUE_OPTIONS, data?.monthly_revenue_band) },
        { label: "Como conheceu", value: fallback ?? optionLabel(REFERRAL_OPTIONS, data?.referral_source) },
      ]} />
    </>
  );
}

const ACCOUNT_STATUS_LABEL: Record<string, string> = { approved: "Aprovada", pending: "Pendente, sem documentos enviados", pending_review: "Em análise", rejected: "Recusada", blocked: "Bloqueada" };
function accountStatusLabel(v?: string | null) { return v ? ACCOUNT_STATUS_LABEL[v] ?? v : null; }
function sellerTypeLabel(v?: string | null) { return v === "white" ? "White" : v === "black" ? "Black" : v === "gray" ? "Gray" : "Sem classificação"; }
function docTypeLabel(v?: string | null) { return v === "cpf" ? "CPF" : v === "cnpj" ? "CNPJ" : v ? v.toUpperCase() : null; }
const PIX_TYPE_LABEL: Record<string, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", phone: "Telefone", random: "Chave aleatória", evp: "Chave aleatória" };
function pixTypeLabel(v?: string | null) { return v ? PIX_TYPE_LABEL[v.toLowerCase()] ?? v : "Chave"; }
function pctLabel(v: number | string) { return `${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`; }
