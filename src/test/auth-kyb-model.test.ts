import { describe, expect, it } from "vitest";
import { parseSubKyb } from "../../supabase/functions/_shared/sub-kyb";
import {
  KYB_AFTER, KYB_STEPS, buildKybSignupRequest, emptyKyb, firstInvalidKybStep, formatShare, kybPendingData, kybStepErrors, kybSummary,
  newPartner, normalizeSite, parseShare, partnerKey, sharesTotal, validatePartners, validateSite, type KybForm,
} from "@/features/auth/kybModel";

const CNPJ = "11.222.333/0001-81";
const CPF_A = "529.982.247-25";
const CPF_B = "111.444.777-35";

const filled = (over: Partial<KybForm> = {}): KybForm => ({
  ...emptyKyb(),
  cnpj: CNPJ, legalName: " Gateway  Exemplo LTDA ", tradeName: "Pague Exemplo", website: "pagueexemplo.com.br",
  segment: "gateway", monthlyVolume: "2m_10m", ticket: "50_200",
  repName: "Maria  da Silva", repCpf: CPF_A, repRole: "Sócia-administradora", email: " Maria@PagueExemplo.com.br ", phone: "(11) 91234-5678",
  partners: [newPartner({ name: "Maria da Silva", cpf: CPF_A, share: "60" }), newPartner({ name: "João Souza", cpf: CPF_B, share: "40" })],
  cep: "01310-100", street: "Avenida Paulista", number: "1000", complement: "", district: "Bela Vista", city: "São Paulo", state: "SP",
  password: "Abcdef12!", confirmPassword: "Abcdef12!", acceptTerms: true, declareTruth: true,
  ...over,
});

describe("cadastro da empresa: passos", () => {
  it("tem sete passos e o último é a revisão", () => {
    expect(KYB_STEPS.map((s) => s.tag)).toEqual(["Empresa", "Atividade", "Responsável", "Sócios", "Endereço", "Segurança", "Revisão"]);
  });

  it("formulário vazio para no primeiro passo; preenchido passa em todos", () => {
    expect(firstInvalidKybStep(emptyKyb())).toBe(1);
    expect(firstInvalidKybStep(filled())).toBeNull();
    expect(Object.keys(kybStepErrors(1, emptyKyb()))).toEqual(["cnpj", "legalName", "tradeName", "website"]);
  });

  it("aponta o passo do dado errado", () => {
    expect(firstInvalidKybStep(filled({ ticket: "" }))).toBe(2);
    expect(firstInvalidKybStep(filled({ repCpf: "529.982.247-24" }))).toBe(3);
    expect(firstInvalidKybStep(filled({ partners: [] }))).toBe(4);
    expect(firstInvalidKybStep(filled({ state: "XX" }))).toBe(5);
    expect(firstInvalidKybStep(filled({ confirmPassword: "outra" }))).toBe(6);
    expect(firstInvalidKybStep(filled({ declareTruth: false }))).toBe(7);
  });

  it("só aceita CNPJ válido", () => {
    expect(kybStepErrors(1, filled({ cnpj: CPF_A })).cnpj).toMatch(/CNPJ tem 14/);
    expect(kybStepErrors(1, filled({ cnpj: "11.222.333/0001-80" })).cnpj).toMatch(/CNPJ inválido/);
  });
});

describe("site da gateway", () => {
  it("aceita domínio sem https e põe o https na frente; recusa http e endereço quebrado", () => {
    expect(normalizeSite("pagueexemplo.com.br")).toBe("https://pagueexemplo.com.br");
    expect(validateSite("pagueexemplo.com.br")).toBe("");
    expect(validateSite("https://app.pague.com/checkout")).toBe("");
    expect(validateSite("")).toMatch(/Informe/);
    expect(validateSite("http://pague.com")).toMatch(/https/);
    expect(validateSite("pague")).toMatch(/não parece certo/);
    expect(validateSite("https://user:x@pague.com")).toMatch(/não parece certo/);
  });
});

describe("sócios", () => {
  it("participação aceita vírgula e até duas casas", () => {
    expect(parseShare("33,5")).toBe(33.5);
    expect(parseShare("100")).toBe(100);
    expect(parseShare("10,123")).toBeNaN();
    expect(formatShare("33.555")).toBe("33,55");
    expect(formatShare("abc12")).toBe("12");
  });

  it("confere nome, CPF, participação, CPF repetido e soma acima de 100%", () => {
    const a = newPartner({ name: "Maria da Silva", cpf: CPF_A, share: "70" });
    const b = newPartner({ name: "João", cpf: CPF_A, share: "40" });
    const errors = validatePartners([a, b]);
    expect(errors[partnerKey(b.id, "name")]).toMatch(/sobrenome/);
    expect(errors[partnerKey(b.id, "cpf")]).toMatch(/já está na lista/);
    expect(errors.partners).toMatch(/passa de 100%/);
    expect(sharesTotal([a, b])).toBe(110);
    expect(validatePartners([]).partners).toMatch(/pelo menos um/);
    expect(validatePartners([newPartner({ name: "Ana Lima", cpf: CPF_B, share: "0" })])[partnerKey("x", "share")]).toBeUndefined();
  });
});

describe("envio para o servidor de hoje", () => {
  it("manda só os campos que o secure-signup aceita, todos texto ou nulo", () => {
    const body = buildKybSignupRequest(filled());
    expect(body.email).toBe("maria@pagueexemplo.com.br");
    expect(body.password).toBe("Abcdef12!");
    expect(body.metadata).toEqual({
      full_name: "Maria da Silva", nickname: "Maria", document_number: "11222333000181", document_type: "cnpj",
      phone: "11912345678", company_name: "Gateway Exemplo LTDA", segment: null, monthly_revenue_band: "acima_200k", referral_source: null,
    });
    for (const value of Object.values(body.metadata)) expect(value === null || typeof value === "string").toBe(true);
    expect(buildKybSignupRequest(filled({ monthlyVolume: "ate_500k" })).metadata.monthly_revenue_band).toBeNull();
  });

  it("manda o resto do KYB em `kyb`, no formato que o servidor aceita", () => {
    const body = buildKybSignupRequest(filled());
    expect(body.kyb).toEqual(kybPendingData(filled()));
    const parsed = parseSubKyb(JSON.parse(JSON.stringify(body.kyb)));
    expect(parsed).not.toBeNull();
    expect(parsed!.partners.map((p) => p.cpf)).toEqual(["52998224725", "11144477735"]);
    expect(parsed!.address).toMatchObject({ cep: "01310100", state: "SP", complement: null });
    // O servidor recusa o que a tela também recusa.
    const bad = (patch: Record<string, unknown>) => parseSubKyb({ ...kybPendingData(filled()), ...patch });
    expect(bad({ website: "http://x.com" })).toBeNull();
    expect(bad({ segment: "infoproduto" })).toBeNull();
    expect(bad({ partners: [] })).toBeNull();
    expect(bad({ partners: [{ name: "Maria da Silva", cpf: "52998224725", share_pct: 60 }, { name: "Outra Pessoa", cpf: "52998224725", share_pct: 10 }] })).toBeNull();
    expect(bad({ partners: [{ name: "Maria da Silva", cpf: "52998224725", share_pct: 70 }, { name: "João Souza", cpf: "11144477735", share_pct: 40 }] })).toBeNull();
    expect(bad({ representative: { cpf: "52998224724", role: "Sócia" } })).toBeNull();
    expect(bad({ address: { ...kybPendingData(filled()).address, state: "XX" } })).toBeNull();
  });

  it("o KYB extra tem o formato combinado", () => {
    const extra = kybPendingData(filled());
    expect(extra.website).toBe("https://pagueexemplo.com.br");
    expect(extra.partners).toEqual([{ name: "Maria da Silva", cpf: "52998224725", share_pct: 60 }, { name: "João Souza", cpf: "11144477735", share_pct: 40 }]);
    expect(extra.address.complement).toBeNull();
  });
});

describe("revisão", () => {
  it("um bloco por passo, com rótulos e sem a senha", () => {
    const sections = kybSummary(filled());
    expect(sections.map((s) => [s.title, s.step])).toEqual([["Empresa", 1], ["Atividade", 2], ["Responsável legal", 3], ["Sócios", 4], ["Endereço", 5]]);
    expect(sections[1].rows[1].value).toBe("R$ 2 a 10 milhões");
    expect(sections[3].rows[0]).toEqual({ label: "Maria da Silva", value: `${CPF_A}, 60%` });
    expect(JSON.stringify(sections)).not.toContain("Abcdef12");
  });

  it("o que vem depois não promete aprovação automática nem prazo", () => {
    const text = JSON.stringify(KYB_AFTER).toLowerCase();
    expect(text).toContain("análise de compliance");
    for (const banned of ["automátic", "instantâne", "minutos", "horas", "garantid"]) expect(text).not.toContain(banned);
  });
});
