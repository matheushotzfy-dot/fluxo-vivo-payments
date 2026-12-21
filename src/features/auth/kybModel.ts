/**
 * Cadastro da EMPRESA (KYB) da CoinPag Sub: regras puras (sem React, sem rede).
 * Desenho em `docs/sub/especificacao.md`, seção 2. Só CNPJ: a Sub não atende pessoa física como cliente direto.
 *
 * O QUE O SERVIDOR GRAVA HOJE. A função `secure-signup` (não mexida nesta etapa) só aceita os campos do cadastro
 * antigo, todos texto: e-mail, senha e `metadata` com `full_name`, `nickname`, `document_number`, `document_type`,
 * `phone`, `company_name`, `segment`, `monthly_revenue_band` e `referral_source`. Chave desconhecida é descartada
 * e valor que não é texto (um objeto JSON, por exemplo) faz a função recusar o cadastro inteiro com 400. Por isso
 * `buildKybSignupRequest` manda só o que cabe nesses campos (CNPJ, razão social, responsável, e-mail, celular, senha
 * e a faixa de volume quando ela cabe numa faixa antiga) e os demais dados (nome fantasia, site, segmento,
 * ticket, CPF e cargo do responsável, sócios e endereço) AINDA NÃO SÃO GRAVADOS: a tela os usa para conferir e
 * mostrar na revisão, e eles são pedidos de novo, com os documentos, no KYB dentro do painel.
 * Pendência registrada em `docs/sub/cadastro-empresa.md`.
 */
import {
  formatDocument, formatPhone, normalizeEmail, onlyDigits, phoneDigits, squeeze, validateCompanyName, validateDocument,
  validateEmail, validateFullName, validatePassword, validatePasswordConfirmation, validatePhone, type SignupRequest,
} from "./authModel";

/* ───────────────────────── formulário ───────────────────────── */

export interface Partner {
  /** Só para a lista na tela (chave estável). */
  id: string;
  name: string;
  cpf: string;
  /** Participação em %, como a pessoa digitou ("33,5"). */
  share: string;
}

export interface KybForm {
  cnpj: string;
  legalName: string;
  tradeName: string;
  website: string;
  segment: string;
  monthlyVolume: string;
  ticket: string;
  repName: string;
  repCpf: string;
  repRole: string;
  email: string;
  phone: string;
  partners: Partner[];
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
  declareTruth: boolean;
}

export type KybField = Exclude<keyof KybForm, "partners"> | "partners";
/** Erros por campo; os da lista de sócios usam a chave `partner-<id>-<campo>`. */
export type KybErrors = Record<string, string>;

let partnerSeq = 0;
export const newPartner = (over: Partial<Partner> = {}): Partner => ({ id: `p${++partnerSeq}`, name: "", cpf: "", share: "", ...over });

export const EMPTY_KYB: KybForm = {
  cnpj: "", legalName: "", tradeName: "", website: "", segment: "", monthlyVolume: "", ticket: "",
  repName: "", repCpf: "", repRole: "", email: "", phone: "",
  partners: [],
  cep: "", street: "", number: "", complement: "", district: "", city: "", state: "",
  password: "", confirmPassword: "", acceptTerms: false, declareTruth: false,
};

/** Formulário vazio com uma linha de sócio pronta (a tela começa assim). */
export const emptyKyb = (): KybForm => ({ ...EMPTY_KYB, partners: [newPartner()] });

/* ───────────────────────── opções ───────────────────────── */

export const KYB_SEGMENTS = [
  { value: "gateway", label: "Gateway ou subadquirente" },
  { value: "intermediador", label: "Intermediador de pagamentos" },
  { value: "marketplace", label: "Marketplace" },
  { value: "ecommerce", label: "E-commerce próprio" },
  { value: "outro", label: "Outro" },
] as const;

export const KYB_VOLUMES = [
  { value: "ate_500k", label: "Até R$ 500 mil" },
  { value: "500k_2m", label: "R$ 500 mil a 2 milhões" },
  { value: "2m_10m", label: "R$ 2 a 10 milhões" },
  { value: "10m_50m", label: "R$ 10 a 50 milhões" },
  { value: "acima_50m", label: "Acima de R$ 50 milhões" },
] as const;

export const KYB_TICKETS = [
  { value: "ate_50", label: "Até R$ 50" },
  { value: "50_200", label: "R$ 50 a 200" },
  { value: "200_1000", label: "R$ 200 a 1.000" },
  { value: "acima_1000", label: "Acima de R$ 1.000" },
] as const;

export const UF_OPTIONS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export const MAX_PARTNERS = 10;

/* ───────────────────────── passos ───────────────────────── */

export const KYB_STEPS = [
  { tag: "Empresa", title: "Dados da empresa", sub: "A conta é sempre de uma empresa com CNPJ ativo." },
  { tag: "Atividade", title: "Como a empresa opera", sub: "Ajuda a equipe de compliance a entender o seu volume." },
  { tag: "Responsável", title: "Responsável legal", sub: "Quem responde pela empresa e acessa a conta." },
  { tag: "Sócios", title: "Sócios e beneficiários finais", sub: "Todos os sócios do contrato social e quem tem 25% ou mais." },
  { tag: "Endereço", title: "Endereço da empresa", sub: "O mesmo do comprovante que você vai enviar na análise." },
  { tag: "Segurança", title: "Senha de acesso", sub: "Ela protege a entrada no painel e as ações sensíveis." },
  { tag: "Revisão", title: "Revise e envie", sub: "Confira tudo antes de abrir a conta." },
] as const;

export const KYB_TOTAL = KYB_STEPS.length;

/** O que acontece depois de enviar. Sem prazo e sem aprovação automática: a conta passa por análise. */
export const KYB_AFTER = [
  { title: "Você entra no painel", text: "com o e-mail e a senha que criou." },
  { title: "Envia os documentos", text: "da empresa e dos sócios, no próprio painel." },
  { title: "Análise de compliance", text: "A equipe confere a empresa. A produção só abre depois da aprovação." },
] as const;

/** Campos (fora a lista de sócios) que cada passo confere. */
const STEP_FIELDS: Record<number, Array<Exclude<KybField, "partners">>> = {
  1: ["cnpj", "legalName", "tradeName", "website"],
  2: ["segment", "monthlyVolume", "ticket"],
  3: ["repName", "repCpf", "repRole", "email", "phone"],
  4: [],
  5: ["cep", "street", "number", "district", "city", "state"],
  6: ["password", "confirmPassword"],
  7: ["acceptTerms", "declareTruth"],
};

export const kybFieldsOfStep = (step: number) => STEP_FIELDS[step] ?? [];

/* ───────────────────────── máscaras ───────────────────────── */

export const formatCnpj = (v: string) => formatDocument(v, "cnpj");
export const formatCpf = (v: string) => formatDocument(v, "cpf");
export const formatCep = (v: string) => onlyDigits(v).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");

/** "33,5" → 33.5; vazio ou inválido → NaN. Aceita vírgula ou ponto e até duas casas. */
export function parseShare(value: string): number {
  const v = value.trim().replace("%", "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return Number.NaN;
  return Number(v);
}

/** Só números, uma vírgula e até duas casas, enquanto digita. */
export function formatShare(value: string): string {
  const clean = value.replace(/[^\d,.]/g, "").replace(".", ",");
  const [int, ...rest] = clean.split(",");
  const dec = rest.join("").slice(0, 2);
  return `${int.slice(0, 3)}${clean.includes(",") ? `,${dec}` : ""}`;
}

export const formatPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** Endereço do site com https:// na frente quando a pessoa digita só o domínio. */
export function normalizeSite(value: string): string {
  const v = value.trim();
  if (!v) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
}

/* ───────────────────────── validações ───────────────────────── */

export function validateSite(value: string): string {
  const raw = value.trim();
  if (!raw) return "Informe o site da gateway.";
  if (/^http:\/\//i.test(raw)) return "Use um endereço com https://.";
  const site = normalizeSite(raw);
  if (site.length > 200 || /\s/.test(site)) return "Esse endereço não parece certo. Exemplo: https://suagateway.com.br";
  try {
    const url = new URL(site);
    if (url.protocol !== "https:") return "Use um endereço com https://.";
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname) || url.username || url.password) {
      return "Esse endereço não parece certo. Exemplo: https://suagateway.com.br";
    }
  } catch {
    return "Esse endereço não parece certo. Exemplo: https://suagateway.com.br";
  }
  return "";
}

export function validateTradeName(value: string): string {
  const v = squeeze(value);
  if (v.length < 2) return "Informe o nome fantasia (o nome que os clientes conhecem).";
  if (v.length > 120) return "Use no máximo 120 caracteres.";
  return "";
}

export function validateRole(value: string): string {
  const v = squeeze(value);
  if (v.length < 2) return "Informe o cargo, por exemplo: sócio-administrador.";
  if (v.length > 60) return "Use no máximo 60 caracteres.";
  return "";
}

export function validateCellphone(value: string): string {
  if (!phoneDigits(value)) return "Informe o celular com DDD.";
  return validatePhone(value);
}

export function validateCep(value: string): string {
  const d = onlyDigits(value);
  if (!d) return "Informe o CEP.";
  return d.length === 8 ? "" : "O CEP tem 8 números.";
}

const required = (value: string, message: string, max = 120) => {
  const v = squeeze(value);
  if (!v) return message;
  return v.length > max ? `Use no máximo ${max} caracteres.` : "";
};

export function validateKybField(field: Exclude<KybField, "partners">, form: KybForm): string {
  switch (field) {
    case "cnpj": return validateDocument("cnpj", form.cnpj);
    case "legalName": return validateCompanyName(form.legalName);
    case "tradeName": return validateTradeName(form.tradeName);
    case "website": return validateSite(form.website);
    case "segment": return form.segment ? "" : "Escolha o segmento da empresa.";
    case "monthlyVolume": return form.monthlyVolume ? "" : "Escolha a faixa de volume mensal.";
    case "ticket": return form.ticket ? "" : "Escolha a faixa de ticket médio.";
    case "repName": return validateFullName(form.repName);
    case "repCpf": return validateDocument("cpf", form.repCpf);
    case "repRole": return validateRole(form.repRole);
    case "email": return validateEmail(form.email);
    case "phone": return validateCellphone(form.phone);
    case "cep": return validateCep(form.cep);
    case "street": return required(form.street, "Informe a rua ou avenida.", 160);
    case "number": return required(form.number, "Informe o número (ou S/N).", 20);
    case "complement": return squeeze(form.complement).length > 80 ? "Use no máximo 80 caracteres." : "";
    case "district": return required(form.district, "Informe o bairro.", 80);
    case "city": return required(form.city, "Informe a cidade.", 80);
    case "state": return (UF_OPTIONS as readonly string[]).includes(form.state) ? "" : "Escolha o estado.";
    case "password": return validatePassword(form.password);
    case "confirmPassword": return validatePasswordConfirmation(form.password, form.confirmPassword);
    case "acceptTerms": return form.acceptTerms ? "" : "Aceite os Termos de Uso e a Política de Privacidade para abrir a conta.";
    case "declareTruth": return form.declareTruth ? "" : "Confirme a declaração para enviar o cadastro.";
    default: return "";
  }
}

export const partnerKey = (id: string, field: "name" | "cpf" | "share") => `partner-${id}-${field}`;

/** Soma das participações válidas (para o total que a tela mostra). */
export function sharesTotal(partners: Partner[]): number {
  return Math.round(partners.reduce((sum, p) => sum + (Number.isFinite(parseShare(p.share)) ? parseShare(p.share) : 0), 0) * 100) / 100;
}

/** Confere a lista de sócios: pelo menos um, cada um com nome, CPF e participação, sem CPF repetido, soma até 100%. */
export function validatePartners(partners: Partner[]): KybErrors {
  const errors: KybErrors = {};
  if (!partners.length) {
    errors.partners = "Inclua pelo menos um sócio.";
    return errors;
  }
  const seen = new Set<string>();
  for (const p of partners) {
    const name = validateFullName(p.name);
    if (name) errors[partnerKey(p.id, "name")] = name;
    const cpf = validateDocument("cpf", p.cpf);
    if (cpf) errors[partnerKey(p.id, "cpf")] = cpf;
    else if (seen.has(onlyDigits(p.cpf))) errors[partnerKey(p.id, "cpf")] = "Este CPF já está na lista.";
    seen.add(onlyDigits(p.cpf));
    const share = parseShare(p.share);
    if (!p.share.trim()) errors[partnerKey(p.id, "share")] = "Informe a participação.";
    else if (!Number.isFinite(share) || share <= 0 || share > 100) errors[partnerKey(p.id, "share")] = "Use um número de 0,01 a 100.";
  }
  if (sharesTotal(partners) > 100) errors.partners = "A soma das participações passa de 100%.";
  return errors;
}

export function kybStepErrors(step: number, form: KybForm): KybErrors {
  const errors: KybErrors = {};
  for (const field of kybFieldsOfStep(step)) {
    const message = validateKybField(field, form);
    if (message) errors[field] = message;
  }
  if (step === 4) Object.assign(errors, validatePartners(form.partners));
  return errors;
}

/** Primeiro passo (1 a 7) com algum erro, ou null se tudo está certo. */
export function firstInvalidKybStep(form: KybForm): number | null {
  for (let step = 1; step <= KYB_TOTAL; step++) {
    if (Object.keys(kybStepErrors(step, form)).length) return step;
  }
  return null;
}

/* ───────────────────────── envio ───────────────────────── */

/** Faixa antiga de `seller_signup_info` que contém a faixa nova; null quando não cabe inteira em nenhuma. */
const LEGACY_BAND: Record<string, string | null> = {
  ate_500k: null, "500k_2m": "acima_200k", "2m_10m": "acima_200k", "10m_50m": "acima_200k", acima_50m: "acima_200k",
};

/**
 * Corpo para `secure-signup`: só os campos que a função aceita hoje (ver o topo do arquivo).
 * `segment` e `referral_source` vão nulos: as listas antigas são de infoproduto e não descrevem uma gateway.
 */
export function buildKybSignupRequest(form: KybForm): SignupRequest {
  const name = squeeze(form.repName);
  return {
    email: normalizeEmail(form.email),
    password: form.password,
    metadata: {
      full_name: name,
      nickname: name.split(" ")[0].slice(0, 30),
      document_number: onlyDigits(form.cnpj),
      document_type: "cnpj",
      phone: phoneDigits(form.phone),
      company_name: squeeze(form.legalName),
      segment: null,
      monthly_revenue_band: LEGACY_BAND[form.monthlyVolume] ?? null,
      referral_source: null,
    },
  };
}

/**
 * Dados do cadastro que a função de hoje NÃO grava (ficam só no navegador até a tela fechar).
 * Exportado para a próxima etapa: quando o servidor aceitar, é este objeto que deve ir junto.
 */
export function kybPendingData(form: KybForm) {
  return {
    trade_name: squeeze(form.tradeName),
    website: normalizeSite(form.website),
    segment: form.segment,
    monthly_volume_band: form.monthlyVolume,
    ticket_band: form.ticket,
    representative: { cpf: onlyDigits(form.repCpf), role: squeeze(form.repRole) },
    partners: form.partners.map((p) => ({ name: squeeze(p.name), cpf: onlyDigits(p.cpf), share_pct: parseShare(p.share) })),
    address: {
      cep: onlyDigits(form.cep), street: squeeze(form.street), number: squeeze(form.number), complement: squeeze(form.complement) || null,
      district: squeeze(form.district), city: squeeze(form.city), state: form.state,
    },
  };
}

/* ───────────────────────── revisão ───────────────────────── */

const labelOf = (list: ReadonlyArray<{ value: string; label: string }>, value: string) => list.find((o) => o.value === value)?.label ?? "";

export interface KybSection { title: string; step: number; rows: Array<{ label: string; value: string }> }

/** Resumo da revisão, um bloco por passo (para "Editar" voltar ao passo certo). A senha nunca aparece. */
export function kybSummary(form: KybForm): KybSection[] {
  const complement = squeeze(form.complement);
  return [
    {
      title: "Empresa", step: 1,
      rows: [
        { label: "Razão social", value: squeeze(form.legalName) },
        { label: "Nome fantasia", value: squeeze(form.tradeName) },
        { label: "CNPJ", value: formatCnpj(form.cnpj) },
        { label: "Site", value: normalizeSite(form.website) },
      ],
    },
    {
      title: "Atividade", step: 2,
      rows: [
        { label: "Segmento", value: labelOf(KYB_SEGMENTS, form.segment) },
        { label: "Volume mensal", value: labelOf(KYB_VOLUMES, form.monthlyVolume) },
        { label: "Ticket médio", value: labelOf(KYB_TICKETS, form.ticket) },
      ],
    },
    {
      title: "Responsável legal", step: 3,
      rows: [
        { label: "Nome", value: squeeze(form.repName) },
        { label: "CPF", value: formatCpf(form.repCpf) },
        { label: "Cargo", value: squeeze(form.repRole) },
        { label: "E-mail", value: normalizeEmail(form.email) },
        { label: "Celular", value: formatPhone(form.phone) },
      ],
    },
    {
      title: "Sócios", step: 4,
      rows: form.partners.map((p) => {
        const share = parseShare(p.share);
        return { label: squeeze(p.name) || "Sócio", value: `${formatCpf(p.cpf)}${Number.isFinite(share) ? `, ${formatPct(share)}` : ""}` };
      }),
    },
    {
      title: "Endereço", step: 5,
      rows: [
        { label: "Logradouro", value: [squeeze(form.street), squeeze(form.number), complement].filter(Boolean).join(", ") },
        { label: "Bairro", value: squeeze(form.district) },
        { label: "Cidade", value: [squeeze(form.city), form.state].filter(Boolean).join(" / ") },
        { label: "CEP", value: formatCep(form.cep) },
      ],
    },
  ];
}
