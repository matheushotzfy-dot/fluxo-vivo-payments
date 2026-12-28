import { Link } from "react-router-dom";
import { Building2, Check, ChevronRight, Lock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useBankAccounts, usePixKeys } from "@/hooks/useQueryData";
import { useSubShowcase } from "@/features/sub/useSubShowcase";
import { COMPANY_STATUS, useSubCompany } from "@/features/sub/data/useSubCompany";
import { accountReadiness, documentLabel, formatDay, hasAddress, kycInfo, payoutChecklist } from "./accountMeta";

const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
const TAG: Record<string, "ok" | "warn" | "bad" | "run"> = { approved: "ok", pending: "run", pending_review: "warn", rejected: "bad", blocked: "bad" };

/** Razão social e o que a empresa respondeu no cadastro (`seller_signup_info`, leitura só do dono). */
export function useSignupInfo(userId: string | undefined) {
  return useQuery({
    queryKey: ["account-signup-info", userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("seller_signup_info").select("company_name, business_segment, monthly_revenue_band").eq("user_id", userId!).maybeSingle();
      if (error) throw error;
      return data as { company_name: string | null; business_segment: string | null; monthly_revenue_band: string | null } | null;
    },
  });
}

/**
 * Topo da conta da empresa: quem é a empresa (razão social, documento, situação da verificação, responsável) e, ao lado,
 * o que falta para operar e sacar (cada linha leva à tela onde se resolve). Sem foto: a conta é de uma empresa.
 */
export function CompanyHero() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const info = useSignupInfo(user?.id);
  const pix = usePixKeys();
  const banks = useBankAccounts();
  const status = kycInfo(profile?.account_status);
  const sub = useSubCompany().data?.company ?? null;
  const company = sub?.legal_name || info.data?.company_name?.trim() || null;
  const title = company || profile?.full_name?.trim() || "Sua empresa";
  const { items } = payoutChecklist({ approved: status.key === "approved", kyc: status.key, hasAddress: hasAddress(profile), pixCount: pix.data?.length ?? 0, bankCount: banks.data?.length ?? 0 });
  const progress = accountReadiness(items);
  // Vitrine: conta e agência de exemplo. Site real: o número da conta da empresa (`sub_companies.account_number`).
  const show = useSubShowcase();
  const subStatus = sub ? COMPANY_STATUS[sub.status] : null;

  return (
    <section className="pf-co cn-card cn-rise" style={{ "--d": 1 } as React.CSSProperties} aria-label="A empresa">
      <div className="pf-co-id">
        <span className="pf-co-mark" aria-hidden>{company ? initials(company) : <Building2 />}</span>
        <div className="pf-co-who">
          <span className="pf-co-chips">
            <span className="cn-st" data-tone={TAG[status.key]}>{status.label}</span>
            {status.key === "approved" && <span className="cn-st" data-plain>Produção liberada</span>}
            {subStatus && <span className="cn-st" data-tone={subStatus.tone}>Empresa {subStatus.label.toLowerCase()}</span>}
          </span>
          <h2 className="pf-co-name">{title}</h2>
          <p className="pf-co-doc"><Lock aria-hidden />{documentLabel(profile)}{show ? <span className="pf-co-acct">Conta {show.company.account}, agência {show.company.agency}</span> : sub ? <span className="pf-co-acct">Conta {sub.account_number}</span> : null}{!company && <span>, razão social não informada no cadastro</span>}</p>
          <dl className="pf-co-facts">
            <div><dt>Responsável</dt><dd>{profile?.full_name?.trim() || "—"}</dd></div>
            <div><dt>E-mail de acesso</dt><dd>{profile?.email || user?.email || "—"}</dd></div>
            <div><dt>Conta aberta em</dt><dd>{profile?.created_at ? formatDay(profile.created_at) : "—"}</dd></div>
          </dl>
        </div>
      </div>

      <div className="pf-co-ready" aria-labelledby="pf-co-ready-h">
        <div className="pf-co-ready-h">
          <h3 id="pf-co-ready-h">Para operar e sacar</h3>
          <span className="cn-num">{progress.done} de {progress.total}</span>
        </div>
        <span className="pf-co-bar" aria-hidden><i style={{ width: `${progress.pct}%` }} /></span>
        <ul>
          {items.map((it) => (
            <li key={it.key} data-done={it.done || undefined}>
              <span className="pf-co-check" aria-hidden>{it.done ? <Check /> : null}</span>
              <span className="pf-co-item"><b>{it.label}{it.optional && <small> (opcional)</small>}</b><small>{it.text}</small></span>
              {it.to && (
                <Link to={it.to} className="pf-co-go" aria-label={`${it.cta ?? "Abrir"}: ${it.label}`}>
                  {it.cta && !it.done ? <span>{it.cta}</span> : null}<ChevronRight aria-hidden />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
