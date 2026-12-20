import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Bitcoin, ChevronRight, History, LifeBuoy, MailCheck, PauseCircle, Percent, ShieldCheck, Ticket, Undo2, Users, Vault } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardHead, CnRoot, EmptyState, ErrorState, Icon, IconChip, Notice, SkeletonRows, formatBRL, type ChipTone } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { uniqueChannelName } from "@/lib/realtime";
import { friendlyError } from "@/lib/friendlyError";
import { CustomFeesPanel, FeesPanel } from "./FeesPanel";
import { HistoryPanel } from "./HistoryPanel";
import { ReleasePanel } from "./ReleasePanel";
import { SignupPanel, SignupRisk, useSignupSwitch } from "./SignupPanel";
import { TicketPanel } from "./TicketPanel";
import { ReservePanel } from "@/features/admin-reserve/ReservePanel";
import { CryptoTermsPanel } from "@/features/admin-crypto/CryptoTermsPanel";
import { RefundFeePanel } from "./RefundFeePanel";
import { SETTINGS_KEY, callRpc } from "./settingsApi";
import { parseSettings, releaseLabel, type SettingsData } from "./settingsModel";
import "./settings.css";

const WATCHED = ["platform_settings", "fees", "retention_settings", "custom_user_fees"] as const;

const ELSEWHERE: { tab: string; icon: ReactNode; tone: ChipTone; title: string; hint: string }[] = [
  { tab: "refund-approvals", icon: <ShieldCheck />, tone: "teal", title: "Aprovação manual de saques e reembolsos", hint: "Em Pendentes de aprovação" },
  { tab: "tools", icon: <PauseCircle />, tone: "coral", title: "Pausar saques ou o checkout", hint: "Em Ferramentas" },
  { tab: "sellers", icon: <Users />, tone: "blue", title: "Taxa e limite de um seller só", hint: "Na ficha do seller, em Sellers" },
  { tab: "notifications", icon: <Bell />, tone: "amber", title: "Avisos para os sellers", hint: "Em Notificações" },
];

/** Configurações da plataforma: taxas, prazo do cartão, limite por venda e cadastro. Só administrador. */
export default function SettingsCenter({ isAdmin = true, onNavigate }: { isAdmin?: boolean; onNavigate?: (tab: string) => void }) {
  if (!isAdmin) {
    return (
      <CnRoot area="admin">
        <Card pad><EmptyState title="As configurações são do administrador" text="Peça ao administrador para fazer a mudança." /></Card>
      </CnRoot>
    );
  }
  return <CnRoot area="admin"><Center onNavigate={onNavigate} /></CnRoot>;
}

function indexOf(d: SettingsData) {
  const r = d.release;
  return [
    { id: "st-cadastro", icon: <MailCheck />, tone: (d.signup.requireEmailVerification ? "teal" : "coral") as ChipTone, label: "E-mail no cadastro", sub: d.signup.requireEmailVerification ? "confirmação ligada" : "confirmação desligada", alert: !d.signup.requireEmailVerification },
    { id: "st-limite", icon: <Ticket />, tone: "sky" as ChipTone, label: "Limite", sub: `até ${formatBRL(d.maxTicket.value)} por venda` },
    { id: "st-taxas", icon: <Percent />, tone: "blue" as ChipTone, label: "Taxas", sub: `${d.fees.length} ${d.fees.length === 1 ? "taxa" : "taxas"} da plataforma` },
    { id: "st-individuais", icon: <Users />, tone: "amber" as ChipTone, label: "Taxas próprias", sub: d.individualFeeSellers === 0 ? "ninguém fora do padrão" : `${d.individualFeeSellers} ${d.individualFeeSellers === 1 ? "conta" : "contas"} fora do padrão` },
    { id: "st-cartao", icon: <Icon name="card" />, tone: "blue" as ChipTone, label: "Prazo do cartão", sub: `padrão ${releaseLabel(r.globalDays)}, ${r.overridesTotal} ${r.overridesTotal === 1 ? "exceção" : "exceções"}` },
    { id: "st-reembolso", icon: <Undo2 />, tone: "coral" as ChipTone, label: "Reembolso e MED", sub: "quem paga a nossa taxa" },
    { id: "st-reserva", icon: <Vault />, tone: "navy" as ChipTone, label: "Reserva de saldo", sub: "parte de cada venda presa" },
    { id: "st-cripto", icon: <Bitcoin />, tone: "teal" as ChipTone, label: "Saque em cripto", sub: "USDT na rede TRON" },
    { id: "st-historico", icon: <History />, tone: "slate" as ChipTone, label: "Histórico", sub: `${d.history.length} ${d.history.length === 1 ? "mudança recente" : "mudanças recentes"}` },
  ];
}

function Center({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: async () => parseSettings(await callRpc("get_admin_settings")),
  });
  const signup = useSignupSwitch();
  const [current, setCurrent] = useState<string>("st-cadastro");

  useEffect(() => {
    let ch = supabase.channel(uniqueChannelName("admin-settings-center"));
    for (const table of WATCHED) ch = ch.on("postgres_changes", { event: "*", schema: "public", table }, () => { void qc.invalidateQueries({ queryKey: SETTINGS_KEY }); });
    ch.subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const d = q.data;

  // Acende no índice a seção que está no meio da tela.
  useEffect(() => {
    if (!d || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (seen) setCurrent(seen.target.id);
    }, { rootMargin: "-35% 0px -55% 0px" });
    for (const s of indexOf(d)) { const el = document.getElementById(s.id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [d]);

  const status = !d
    ? (q.isError ? { tone: "destructive" as const, label: "Não foi possível carregar" } : { tone: "neutral" as const, label: "Carregando…" })
    : d.signup.requireEmailVerification
      ? { tone: "success" as const, label: "Cadastro exige confirmação de e-mail" }
      : { tone: "warning" as const, label: "Cadastro sem confirmação de e-mail" };

  const go = (id: string) => {
    setCurrent(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="st">
      <AdminPageHeader title="Configurações" status={status}
        subtitle="As taxas, o prazo do cartão, a retenção de saldo, o limite por venda e as regras de cadastro de toda a plataforma. Cada mudança pede o motivo e a sua senha, e fica no histórico." />

      {q.isError && !q.isFetching && !d ? (
        <Card pad>
          <ErrorState title="Não foi possível carregar as configurações." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} />
        </Card>
      ) : !d ? (
        <Card pad aria-busy="true"><SkeletonRows rows={6} /><span className="cn-sr">Carregando as configurações…</span></Card>
      ) : (
        <>
          {q.isError && (
            <Notice tone="warn" title="Não foi possível atualizar." actions={<button type="button" className="cn-link" onClick={() => void q.refetch()}>Tentar de novo</button>}>
              Os valores abaixo podem estar desatualizados.
            </Notice>
          )}
          {!d.signup.requireEmailVerification && <SignupRisk onFix={() => signup.ask(true)} />}

          <div className="st-layout">
            <nav className="st-index" aria-label="Seções das configurações">
              <p className="cn-eyebrow st-index-h">Nesta página</p>
              <ul>
                {indexOf(d).map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => go(s.id)} aria-current={current === s.id ? "true" : undefined} data-alert={s.alert || undefined}>
                      <IconChip tone={s.tone} size="sm">{s.icon}</IconChip>
                      <span className="st-index-text"><b>{s.label}</b><small>{s.sub}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="st-main">
              <div className="st-pair">
                <SignupPanel data={d} onAsk={signup.ask} />
                <TicketPanel data={d} />
              </div>
              <FeesPanel data={d} />
              <CustomFeesPanel data={d} />
              <div className="st-pair st-pair--wide">
                <ReleasePanel data={d} />
                <RefundFeePanel />
              </div>
              <div id="st-reserva" className="st-sec st-foreign"><ReservePanel /></div>
              <div id="st-cripto" className="st-sec st-foreign"><CryptoTermsPanel /></div>
              <div className="st-pair st-pair--wide">
                <HistoryPanel items={d.history} />
                <Card className="st-sec st-else">
                  <CardHead title="Onde ficou o resto" description="Estas opções não ficam aqui, cada uma tem a sua aba." />
                  <ul className="st-else-list">
                    {ELSEWHERE.map((e) => (
                      <li key={e.tab}>
                        <button type="button" disabled={!onNavigate} onClick={() => onNavigate?.(e.tab)}>
                          <IconChip tone={e.tone} size="sm">{e.icon}</IconChip>
                          <span className="st-else-text"><b>{e.title}</b><small>{e.hint}</small></span>
                          <ChevronRight className="st-else-go" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="cn-hint st-else-foot"><LifeBuoy aria-hidden /> Toda mudança desta página pede a sua senha de novo.</p>
                </Card>
              </div>
            </div>
          </div>
        </>
      )}
      {signup.dialog}
    </div>
  );
}
