import { Link } from "react-router-dom";
import { Card } from "@/components/kit";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { documentLabel, sellerTypeLabel } from "./accountMeta";
import { useSignupInfo } from "./CompanyHero";

/**
 * Dados da empresa, só leitura: o que veio do cadastro. Mudança de razão social, sócio ou CNPJ é pedido com documento
 * (especificação, seção 16), então o caminho é um chamado em "Conta e KYB".
 */
export function CompanyPanel() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const info = useSignupInfo(user?.id);
  const d = info.data;
  const rows: [string, string][] = [
    ["Razão social", d?.company_name?.trim() || "Não informada"],
    ["Documento", documentLabel(profile)],
    ["Tipo de cadastro", sellerTypeLabel(profile?.seller_type, profile?.document_type)],
    ["Segmento", d?.business_segment || "Não informado"],
    ["Volume mensal informado", d?.monthly_revenue_band || "Não informado"],
  ];

  return (
    <Card as="section" className="pf-cdata" aria-labelledby="pf-cdata-h">
      <div className="pf-kyb-h">
        <div>
          <h2 id="pf-cdata-h" className="cn-sec-title">Dados da empresa</h2>
          <p>Vêm do cadastro. Para mudar, peça com o documento que comprova.</p>
        </div>
      </div>
      {info.isError ? (
        <p className="pf-cdata-err">Não conseguimos ler os dados do cadastro agora.</p>
      ) : (
        <dl>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{info.isLoading && k !== "Documento" && k !== "Tipo de cadastro" ? "…" : v}</dd></div>)}
        </dl>
      )}
      <p className="pf-cdata-foot"><Link to="/suporte?novo=account" className="cn-link">Pedir alteração cadastral</Link></p>
    </Card>
  );
}
