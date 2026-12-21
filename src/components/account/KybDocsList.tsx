import { Link } from "react-router-dom";
import { FileText, IdCard, Landmark, ScrollText, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { Card } from "@/components/kit";
import type { KycDocType } from "@/components/kyc/kycSteps";

interface Row { key: string; label: string; note: string; icon: LucideIcon; types?: KycDocType[] }

/**
 * O que o KYB da empresa pede (especificação, seção 2), com a situação de verdade de cada item. Só o que o envio
 * de documentos do painel já aceita tem situação lida do bucket: o documento com foto e a selfie do responsável
 * (frente, verso, selfie) e o cartão CNPJ. O resto ainda não tem lugar no painel: aparece como "A enviar" e
 * o caminho é um chamado em "Conta e KYB" (o suporte aceita PDF e imagem como anexo).
 */
const ROWS: Row[] = [
  { key: "cnpj", label: "Cartão CNPJ", note: "Comprovante de inscrição e situação cadastral, emitido na Receita Federal.", icon: Landmark, types: ["cnpj_card"] },
  { key: "rep", label: "Documento e selfie do responsável", note: "RG ou CNH (frente e verso) e uma selfie com o documento.", icon: IdCard, types: ["front", "back", "selfie"] },
  { key: "contract", label: "Contrato social", note: "Ou estatuto, na última alteração consolidada.", icon: ScrollText },
  { key: "partners", label: "Documentos dos sócios", note: "Documento com foto de cada sócio e de quem tem 25% ou mais.", icon: Users },
  { key: "address", label: "Comprovante de endereço da empresa", note: "Emitido nos últimos 90 dias.", icon: FileText },
  { key: "pld", label: "Políticas de PLD/FT e de KYC dos sellers", note: "Obrigatórias para gateways.", icon: ShieldCheck },
];

/** `sent`: tipos que já estão no bucket. `isCnpj`: o cartão CNPJ só entra no envio do painel em conta com CNPJ. */
export function KybDocsList({ sent, isCnpj, approved, loading }: { sent: Partial<Record<KycDocType, unknown>>; isCnpj: boolean; approved: boolean; loading: boolean }) {
  const state = (r: Row): { label: string; tone?: "ok" | "warn" | "run"; panel: boolean } => {
    const panel = !!r.types && (r.key !== "cnpj" || isCnpj);
    if (approved && panel) return { label: "Aprovado", tone: "ok", panel };
    if (!panel) return { label: "A enviar pelo suporte", panel };
    if (loading) return { label: "Conferindo…", panel };
    const have = r.types!.filter((t) => sent[t]).length;
    if (have === r.types!.length) return { label: "Enviado", tone: "run", panel };
    if (have > 0) return { label: `${have} de ${r.types!.length} enviados`, tone: "warn", panel };
    return { label: "A enviar", tone: "warn", panel };
  };

  return (
    <Card as="section" className="pf-kyb" aria-labelledby="pf-kyb-h">
      <div className="pf-kyb-h">
        <div>
          <h2 id="pf-kyb-h" className="cn-sec-title">Documentos da empresa</h2>
          <p>O que a análise (KYB) pede. Os marcados "pelo suporte" ainda não têm envio por esta tela: mande num chamado em Conta e KYB.</p>
        </div>
        <Link to="/suporte?novo=account" className="cn-sec-link">Enviar pelo suporte</Link>
      </div>
      <ul>
        {ROWS.map((r) => {
          const st = state(r);
          return (
            <li key={r.key}>
              <span className="cn-chipic" data-tone="neutral"><r.icon aria-hidden /></span>
              <span className="pf-kyb-t"><b>{r.label}</b><small>{r.note}{st.panel ? " Envio nesta tela." : ""}</small></span>
              <span className="cn-st" data-tone={st.tone}>{st.label}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
