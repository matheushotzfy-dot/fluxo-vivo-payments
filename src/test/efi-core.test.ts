import { describe, expect, it } from "vitest";
import {
  buildCobBody, buildCobvBody, buildDevolucaoBody, buildEnvioBody, buildQrPayBody, centsToEfi, checkWebhookOrigin, efiConfigFromEnv, efiToCents,
  EFI_NOT_CONFIGURED, idFromUuid, ID_ENVIO_RE, maskDocument, maskPixKey, newTxid, parseCob, parseDevolucao, parseEfiWebhook, parseEnvio,
  parseInfracoes, parseSaldo, parseToken, pixKeyType, TokenCache, translateEfiError, TXID_RE,
} from "../../supabase/functions/_shared/efi-core";
import cobCriada from "./fixtures/efi/cob-criada.json";
import cobPaga from "./fixtures/efi/cob-paga.json";
import whPix from "./fixtures/efi/webhook-pix-recebido.json";
import whDev from "./fixtures/efi/webhook-devolucao.json";
import whEnvio from "./fixtures/efi/webhook-envio.json";
import whEnvioFalhou from "./fixtures/efi/webhook-envio-falhou.json";
import envioResp from "./fixtures/efi/envio-resposta.json";
import envioConsulta from "./fixtures/efi/envio-consulta.json";
import devResp from "./fixtures/efi/devolucao-resposta.json";
import saldo from "./fixtures/efi/saldo.json";
import infracoes from "./fixtures/efi/infracoes.json";
import erroBc from "./fixtures/efi/erro-bc.json";
import erroGn from "./fixtures/efi/erro-gn.json";
import token from "./fixtures/efi/token.json";

const env = (o: Record<string, string>) => (k: string) => o[k];
const BASE = { EFI_CLIENT_ID: "Client_Id_x", EFI_CLIENT_SECRET: "Client_Secret_y", EFI_ENV: "homologacao", EFI_PIX_KEY: "7d9f0335-8dcc-4054-9bf9-0dbd61d36906" };

describe("Efí: configuração", () => {
  it("sem segredo nenhum falha fechada e diz só os NOMES do que falta", () => {
    const r = efiConfigFromEnv(env({})) as { ok: false; message: string; missing: string[] };
    expect(r.ok).toBe(false);
    expect(r.message).toBe(EFI_NOT_CONFIGURED);
    expect(r.missing).toEqual(["EFI_CLIENT_ID", "EFI_CLIENT_SECRET", "EFI_ENV", "EFI_PIX_KEY", "EFI_CERT_P12_BASE64"]);
  });

  it("ambiente inválido não vira produção nem homologação por engano", () => {
    const r = efiConfigFromEnv(env({ ...BASE, EFI_ENV: "prod", EFI_CERT_P12_BASE64: "MIIabc" }));
    expect(r.ok).toBe(false);
  });

  it("p12 com senha opcional, homologação na URL de homologação", () => {
    const r = efiConfigFromEnv(env({ ...BASE, EFI_CERT_P12_BASE64: "MII Ab\nc=" }));
    expect(r.ok && r.config.baseUrl).toBe("https://pix-h.api.efipay.com.br");
    expect(r.ok && r.config.cert).toEqual({ kind: "p12", p12Base64: "MIIAbc=", password: "" });
    const p = efiConfigFromEnv(env({ ...BASE, EFI_ENV: "producao", EFI_CERT_P12_BASE64: "MII", EFI_CERT_PASSWORD: "s" }));
    expect(p.ok && p.config.baseUrl).toBe("https://pix.api.efipay.com.br");
  });

  it("PEM já convertido vence o p12; proxy da VPS dispensa certificado mas exige token forte", () => {
    const pem = efiConfigFromEnv(env({ ...BASE, EFI_CERT_P12_BASE64: "MII", EFI_CERT_PEM_BASE64: btoa("-----BEGIN CERTIFICATE-----\nx"), EFI_KEY_PEM_BASE64: btoa("-----BEGIN PRIVATE KEY-----\ny") }));
    expect(pem.ok && pem.config.cert.kind).toBe("pem");
    const fraco = efiConfigFromEnv(env({ ...BASE, EFI_MTLS_PROXY_URL: "https://efi.minhavps.com.br", EFI_MTLS_PROXY_TOKEN: "curto" }));
    expect(fraco.ok).toBe(false);
    const ok = efiConfigFromEnv(env({ ...BASE, EFI_MTLS_PROXY_URL: "https://efi.minhavps.com.br/", EFI_MTLS_PROXY_TOKEN: "x".repeat(40) }));
    expect(ok.ok && ok.config.baseUrl).toBe("https://efi.minhavps.com.br");
    expect(ok.ok && ok.config.cert.kind).toBe("proxy");
  });
});

describe("Efí: valores e identificadores", () => {
  it("centavos ↔ texto da Efí sem ponto flutuante", () => {
    expect(centsToEfi(15000)).toBe("150.00");
    expect(centsToEfi(1)).toBe("0.01");
    expect(centsToEfi(123456789)).toBe("1234567.89");
    expect(() => centsToEfi(0)).toThrow();
    expect(() => centsToEfi(10.5)).toThrow();
    expect(efiToCents("37.00")).toBe(3700);
    expect(efiToCents("0.43")).toBe(43);
    expect(efiToCents("37.0")).toBeNull();
    expect(efiToCents(37)).toBeNull();
    expect(efiToCents("-1.00")).toBeNull();
  });

  it("txid aleatório no padrão do BC e idEnvio estável a partir do UUID", () => {
    const t = newTxid();
    expect(t).toMatch(TXID_RE);
    expect(t).toHaveLength(32);
    expect(newTxid()).not.toBe(t);
    const id = idFromUuid("A1B2C3D4-E5F6-0718-293A-4B5C6D7E8F90");
    expect(id).toBe("a1b2c3d4e5f60718293a4b5c6d7e8f90");
    expect(id).toMatch(ID_ENVIO_RE);
    expect(() => idFromUuid("nao-e-uuid")).toThrow();
  });

  it("documento e chave mascarados", () => {
    expect(maskDocument("123.456.789-09")).toBe("***.456.789-**");
    expect(maskDocument("12345678000195")).toBe("**.345.678/0001-**");
    expect(maskDocument("***.456.789-**")).toBe("***.456.789-**");
    expect(maskDocument("abc")).toBeNull();
    expect(pixKeyType("+5544999990000")).toBe("telefone");
    expect(pixKeyType("ana@exemplo.com")).toBe("email");
    expect(pixKeyType("12345678909")).toBe("cpf");
    expect(pixKeyType("7d9f0335-8dcc-4054-9bf9-0dbd61d36906")).toBe("aleatoria");
    expect(pixKeyType("44999990000")).toBe("cpf"); // sem +55 o DICT lê como CPF: a tela pede o +55
    expect(maskPixKey("ana@exemplo.com")).toBe("an***@exemplo.com");
    expect(maskPixKey("+5544999990000")).toBe("+55 44 *****-0000");
  });
});

describe("Efí: pedidos no formato oficial", () => {
  it("cob imediata", () => {
    expect(buildCobBody({ valorCentavos: 3700, expiracaoSegundos: 3600, chave: "k", devedor: { nome: "Empresa", documento: "12.345.678/0001-95" }, solicitacaoPagador: "Serviço" })).toEqual({
      calendario: { expiracao: 3600 }, devedor: { cnpj: "12345678000195", nome: "Empresa" }, valor: { original: "37.00", modalidadeAlteracao: 0 }, chave: "k", solicitacaoPagador: "Serviço",
    });
    expect(buildCobBody({ valorCentavos: 100, expiracaoSegundos: 5, chave: "k" }).calendario.expiracao).toBe(60);
  });

  it("cob com vencimento, multa percentual e juros fixos", () => {
    const b = buildCobvBody({ valorCentavos: 10000, chave: "k", devedor: { nome: "Maria", documento: "12345678909" }, vencimento: "2027-01-10", multa: { modalidade: "percentual", valor: 200 }, juros: { modalidade: "fixo", valor: 33 } });
    expect(b.calendario).toEqual({ dataDeVencimento: "2027-01-10", validadeAposVencimento: 30 });
    expect(b.valor).toEqual({ original: "100.00", multa: { modalidade: 2, valorPerc: "2.00" }, juros: { modalidade: 1, valorPerc: "0.33" } });
    expect(() => buildCobvBody({ valorCentavos: 1, chave: "k", devedor: { nome: "a", documento: "1" }, vencimento: "10/01/2027" })).toThrow();
  });

  it("envio por chave com conferência de documento, QR e devolução", () => {
    expect(buildEnvioBody({ valorCentavos: 500, chavePagador: "k", infoPagador: "Saque 554", favorecido: { chave: " joao@exemplo.com ", documento: "123.456.789-09" } })).toEqual({
      valor: "5.00", pagador: { chave: "k", infoPagador: "Saque 554" }, favorecido: { chave: "joao@exemplo.com", cpf: "12345678909" },
    });
    expect(buildQrPayBody({ chavePagador: "k", pixCopiaECola: " 000201 " })).toEqual({ pagador: { chave: "k" }, pixCopiaECola: "000201" });
    expect(buildDevolucaoBody({ valorCentavos: 1000, descricao: "Produto não entregue" })).toEqual({ valor: "10.00", descricao: "Produto não entregue" });
  });
});

describe("Efí: respostas", () => {
  it("cobrança criada e paga", () => {
    const c = parseCob(cobCriada)!;
    expect(c).toMatchObject({ txid: "7978c0c97ea847e78e8849634473c1f1", status: "ativa", valorCentavos: 3700, locId: 789, expiracaoSegundos: 3600 });
    expect(c.pixCopiaECola).toMatch(/^000201/);
    const p = parseCob(cobPaga)!;
    expect(p.status).toBe("paga");
    expect(p.pix[0]).toMatchObject({ e2e: "E12345678202612281200abcdefghijk", valorCentavos: 3700 });
    expect(parseCob({ txid: "x", status: "OUTRO", valor: { original: "1.00" } })).toBeNull();
  });

  it("envio: resposta do PUT e consulta com favorecido mascarado", () => {
    expect(parseEnvio(envioResp)).toMatchObject({ idEnvio: "a1b2c3d4e5f60718293a4b5c6d7e8f90", e2e: "E09089356202612281400a1b2c3d4e5f", status: "em_processamento", valorCentavos: 500 });
    expect(parseEnvio(envioConsulta)).toMatchObject({ status: "concluido", favorecidoNome: "JOAO DA SILVA", favorecidoDocMasked: "***.456.789-**" });
  });

  it("devolução, saldo, infrações e token", () => {
    expect(parseDevolucao(devResp)).toMatchObject({ id: "0f1e2d3c4b5a69788796a5b4c3d2e1f0", status: "em_processamento", valorCentavos: 1000 });
    expect(parseSaldo(saldo)).toEqual({ saldoCentavos: 123456, bloqueioJudicial: 0, bloqueioMed: 3700, bloqueioTotal: 3700 });
    const inf = parseInfracoes(infracoes);
    expect(inf).toHaveLength(1);
    expect(inf[0]).toMatchObject({ idInfracao: "inf-0001", status: "aberta", valorCentavos: 3700, prazoFinalizacao: "2027-01-04T15:00:00.000Z" });
    expect(parseToken(token)).toEqual({ token: token.access_token, expiresIn: 3600 });
    expect(parseToken({})).toBeNull();
  });
});

describe("Efí: webhook", () => {
  it("Pix recebido com pagador mascarado e tarifa", () => {
    const [ev] = parseEfiWebhook(whPix);
    expect(ev.kind).toBe("pix_recebido");
    if (ev.kind !== "pix_recebido") return;
    expect(ev.dedup).toBe("pix:E12345678202612281200abcdefghijk");
    expect(ev.pix).toMatchObject({ txid: "7978c0c97ea847e78e8849634473c1f1", valorCentavos: 3700, pagadorNome: "GORBADOCK OLDBUCK", pagadorDocMasked: "***.456.789-**", tarifaCentavos: 43 });
  });

  it("devolução vira evento próprio, envio concluído e envio que falhou", () => {
    const [d] = parseEfiWebhook(whDev);
    expect(d).toMatchObject({ kind: "devolucao", e2e: "E12345678202612281200abcdefghijk", dedup: "dev:0f1e2d3c4b5a69788796a5b4c3d2e1f0:devolvida" });
    const [e] = parseEfiWebhook(whEnvio);
    expect(e).toMatchObject({ kind: "envio", envio: { idEnvio: "a1b2c3d4e5f60718293a4b5c6d7e8f90", status: "concluido" } });
    const [f] = parseEfiWebhook(whEnvioFalhou);
    expect(f).toMatchObject({ kind: "envio", envio: { status: "falhou", motivoFalha: "Conta do recebedor inexistente ou inválida" } });
    expect(parseEfiWebhook({ evento: "teste" })).toEqual([]);
  });

  it("origem do webhook: segredo na URL E IP da Efí", () => {
    const secret = "s".repeat(40);
    expect(checkWebhookOrigin({ ip: "34.193.116.226", hmacParam: secret, secret, allowedIps: ["34.193.116.226"] })).toEqual({ ok: true });
    expect(checkWebhookOrigin({ ip: "1.2.3.4", hmacParam: secret, secret, allowedIps: ["34.193.116.226"] })).toEqual({ ok: false, reason: "ip" });
    expect(checkWebhookOrigin({ ip: "34.193.116.226", hmacParam: "errado", secret, allowedIps: ["34.193.116.226"] })).toEqual({ ok: false, reason: "segredo" });
    expect(checkWebhookOrigin({ ip: "1.2.3.4", hmacParam: "curto", secret: "curto", allowedIps: [], allowAnyIp: true })).toEqual({ ok: false, reason: "segredo" });
  });
});

describe("Efí: erros traduzidos", () => {
  it("5XX num envio é resultado desconhecido: nunca estornar sem consultar", () => {
    const e = translateEfiError(504, null, { moneyMoving: true });
    expect(e).toMatchObject({ codigo: "provedor_indisponivel", ambiguous: true, retryable: true });
    expect(translateEfiError(0, null).ambiguous).toBe(false);
  });

  it("formatos do BC e da Efí", () => {
    expect(translateEfiError(400, erroBc)).toMatchObject({ codigo: "valor_invalido", status: 422, ambiguous: false });
    expect(translateEfiError(422, erroGn)).toMatchObject({ codigo: "saldo_insuficiente", status: 422 });
    expect(translateEfiError(429, null, { retryAfter: "3" })).toMatchObject({ codigo: "muitas_requisicoes", retryAfterSeconds: 3 });
    expect(translateEfiError(401, null).codigo).toBe("provedor_nao_autorizado");
    expect(translateEfiError(404, { nome: "nao_encontrado" }).codigo).toBe("nao_encontrado");
    expect(translateEfiError(409, { nome: "id_envio_duplicado", mensagem: "idEnvio já utilizado" }).codigo).toBe("conflito_no_provedor");
  });
});

describe("Efí: cache do token", () => {
  it("renova 2 minutos antes de vencer", () => {
    const c = new TokenCache();
    c.set("abc", 3600, 0);
    expect(c.get(1000)).toBe("abc");
    expect(c.get(3600_000 - 120_001)).toBe("abc");
    expect(c.get(3600_000 - 119_000)).toBeNull();
    c.set("abc", 3600, 0);
    c.clear();
    expect(c.get(1)).toBeNull();
  });
});

describe("MED da Efí", () => {
  it("infração aberta só abre; aceita abre e decide devolvendo o valor; sem e2e é ignorada", async () => {
    const { medPlan, buildDefesaBody, parseInfracoes } = await import("../../supabase/functions/_shared/efi-core");
    const [inf] = parseInfracoes(infracoes);
    const aberta = medPlan(inf);
    expect(aberta.open).toMatchObject({ partnerId: "inf-0001", amountCents: 3700, reason: "Golpe do falso produto", deadline: "2027-01-04T15:00:00.000Z" });
    expect(aberta.decide).toBeNull();
    const aceita = medPlan({ ...inf, status: "aceita", statusBruto: "ACEITA" });
    expect(aceita.decide).toEqual({ partnerId: "inf-0001", result: "aceita", refundedCents: 3700, partnerStatus: "ACEITA" });
    expect(medPlan({ ...inf, status: "rejeitada", statusBruto: "REJEITADA" }).decide?.refundedCents).toBeNull();
    expect(medPlan({ ...inf, e2e: null })).toEqual({ open: null, decide: null });
    expect(buildDefesaBody("  Entregamos   o produto.\n Segue o rastreio. ")).toEqual({ analise: "rejeitado", justificativa: "Entregamos o produto. Segue o rastreio." });
    expect(buildDefesaBody("x".repeat(3000)).justificativa).toHaveLength(2000);
  });
});
