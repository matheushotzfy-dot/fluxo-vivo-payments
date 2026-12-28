import { Link } from "react-router-dom";
import { Card } from "@/components/kit";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { addressLine, segmentLabel, ticketLabel, useSubCompany, volumeLabel } from "@/features/sub/data/useSubCompany";
import { documentLabel, sellerTypeLabel } from "./accountMeta";
import { useSignupInfo } from "./CompanyHero";

/**
 * Dados da empresa, só leitura: o que veio do cadastro (empresa da Sub, `get_my_sub_company`). Mudança de razão social,
 * sócio ou CNPJ depois da análise é pedido com documento (especificação, seção 16), então o caminho é um chamado em
 * "Conta e KYB". Conta antiga sem empresa da Sub (ou o vitrine) mostra o resumo do cadastro antigo.
 */
export function CompanyPanel() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const sub = useSubCompany();
  const info = useSignupInfo(user?.id);
  const c = sub.data?.company;
  const d = info.data;
  const rows: [string, string][] = c ? [
    ["Razão social", c.legal_name],
    ["Nome fantasia", c.trade_name || "Não informado"],
    ["CNPJ", c.cnpj_masked || documentLabel(profile)],
    ["Número da conta", c.account_number],
    ["Site", c.website || "Não informado"],
    ["Segmento", segmentLabel(c.segment) || "Não informado"],
    ["Volume mensal em Pix", volumeLabel(c.monthly_volume_band) || "Não informado"],
    ["Ticket médio", ticketLabel(c.ticket_band) || "Não informado"],
    ["Responsável legal", [c.rep_name, c.rep_role].filter(Boolean).join(", ") || "Não informado"],
    ["CPF do responsável", c.rep_cpf_masked || "Não informado"],
    ["Endereço", addressLine(c.address) || "Não informado"],
  ] : [
    ["Razão social", d?.company_name?.trim() || "Não informada"],
    ["Documento", documentLabel(profile)],
    ["Tipo de cadastro", sellerTypeLabel(profile?.seller_type, profile?.document_type)],
    ["Segmento", d?.business_segment || "Não informado"],
    ["Volume mensal informado", d?.monthly_revenue_band || "Não informado"],
  ];
  const loading = sub.isLoading || (!c && info.isLoading);
  const partners = sub.data?.partners ?? [];

  return (
    <Card as="section" className="pf-cdata" aria-labelledby="pf-cdata-h">
      <div className="pf-kyb-h">
        <div>
          <h2 id="pf-cdata-h" className="cn-sec-title">Dados da empresa</h2>
          <p>Vêm do cadastro. Para mudar, peça com o documento que comprova.</p>
        </div>
      </div>
      {sub.isError && info.isError ? (
        <p className="pf-cdata-err">Não conseguimos ler os dados do cadastro agora.</p>
      ) : (
        <dl>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{loading && k !== "Documento" && k !== "Tipo de cadastro" ? "…" : v}</dd></div>)}
        </dl>
      )}
      {partners.length > 0 && (
        <>
          <h3 className="pf-cdata-sub">Sócios e beneficiários</h3>
          <dl>
            {partners.map((p) => (
              <div key={p.id}><dt>{p.name}{p.is_representative ? " (responsável)" : ""}</dt><dd>{p.cpf_masked}, {Number(p.share_pct).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</dd></div>
            ))}
          </dl>
        </>
      )}
      <p className="pf-cdata-foot"><Link to="/suporte?novo=account" className="cn-link">Pedir alteração cadastral</Link></p>
    </Card>
  );
}
