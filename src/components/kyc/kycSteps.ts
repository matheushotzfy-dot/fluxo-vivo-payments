import { Building2, Camera, CreditCard, IdCard, type LucideIcon } from "lucide-react";

export type KycDocType = "front" | "back" | "selfie" | "cnpj_card";

export interface KycStep {
  type: KycDocType;
  label: string;
  short: string;
  desc: string;
  tip: string;
  /** O que a foto precisa ter, em frases curtas (guia do popup de verificação). */
  rules: readonly string[];
  icon: LucideIcon;
}

export const BASE_STEPS: readonly KycStep[] = [
  { type: "front", label: "Documento (frente)", short: "Frente", desc: "Frente do RG ou CNH, inteira e legível.", tip: "Use uma superfície lisa e boa iluminação, sem reflexos.", rules: ["O documento inteiro, com as quatro pontas aparecendo", "Foto e nome fáceis de ler, sem reflexo do flash", "Fora da capinha ou do plástico"], icon: IdCard },
  { type: "back", label: "Documento (verso)", short: "Verso", desc: "Verso do mesmo documento.", tip: "Confira se todos os números estão nítidos.", rules: ["O verso do mesmo documento da frente", "Números e datas nítidos, sem dedo por cima", "Sem cortes nas bordas"], icon: CreditCard },
  { type: "selfie", label: "Selfie com documento", short: "Selfie", desc: "Seu rosto e o documento ao lado, ambos visíveis.", tip: "Sem óculos escuros, boné ou filtros.", rules: ["Seu rosto inteiro, de frente, em lugar claro", "O documento aberto ao lado do rosto, com a foto aparecendo", "Sem óculos escuros, boné ou filtro"], icon: Camera },
];

export const CNPJ_STEP: KycStep = {
  type: "cnpj_card", label: "Cartão CNPJ", short: "CNPJ", desc: "Comprovante de inscrição e situação cadastral.", tip: "Gere o cartão atualizado no site da Receita Federal.", rules: ["Comprovante de inscrição e situação cadastral", "Emitido no site da Receita Federal", "Pode ser o PDF baixado, sem precisar imprimir"], icon: Building2,
};
