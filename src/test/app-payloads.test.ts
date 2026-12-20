import { describe, expect, it } from "vitest";
import {
  ZAPI_DEFAULT_MESSAGES as SERVER_MESSAGES, brPhone, fillMessage, notazzOutcome, notazzPlan, pickAddress, spedyCancel, spedyFind, spedyFoundId,
  spedyOrderPlan, utmifyDate, utmifyPlan, zapiPlan, type AppPayload, type Plan,
} from "../../supabase/functions/_shared/app-payloads";
import { APPS, ZAPI_DEFAULT_MESSAGES, validateConnection } from "@/components/integrations/appCatalog";

const SALE: AppPayload = {
  event: "Purchase",
  transaction: { id: "tx-1", amount: 297, net_amount: 280.5, payment_method: "pix", product_id: "p-1", created_at: "2026-12-04T10:00:00Z", approved_at: "2026-12-04T10:02:03Z" },
  customer: { name: "Marina Alves", email: "marina@exemplo.com", document: "123.456.789-09", phone: "(44) 99999-0000", ip: "200.1.2.3",
    address: { cep: "87013-000", street: "Av. Brasil", number: "100", district: "Zona 01", city: "Maringá", state: "pr" } },
  product_name: "Método Escala 10x",
  utm: { utm_source: "fb", utm_campaign: "black", src: "" },
};
const req = (p: Plan) => { if (!("request" in p)) throw new Error(JSON.stringify(p)); return { ...p.request, json: p.request.body ? JSON.parse(p.request.body) : null }; };
const app = (id: string) => APPS.find((a) => a.id === id)!;

describe("UTMify", () => {
  it("venda aprovada vai no formato da UTMify, em centavos e com as datas em UTC", () => {
    const r = req(utmifyPlan(" tok ", "Purchase", SALE, { now: "2026-12-04T10:05:00Z" }));
    expect(r.url).toBe("https://api.utmify.com.br/api-credentials/orders");
    expect(r.method).toBe("POST");
    expect(r.headers["x-api-token"]).toBe("tok");
    expect(r.json).toMatchObject({
      orderId: "tx-1", platform: "CoinPag", paymentMethod: "pix", status: "paid",
      createdAt: "2026-12-04 10:00:00", approvedDate: "2026-12-04 10:02:03", refundedAt: null, isTest: false,
      customer: { name: "Marina Alves", email: "marina@exemplo.com", phone: "44999990000", document: "12345678909", country: "BR", ip: "200.1.2.3" },
      products: [{ id: "p-1", name: "Método Escala 10x", quantity: 1, priceInCents: 29700 }],
      trackingParameters: { utm_source: "fb", utm_campaign: "black", src: null, utm_term: null },
      commission: { totalPriceInCents: 29700, gatewayFeeInCents: 1650, userCommissionInCents: 28050 },
    });
  });
  it("cada evento vira o status certo, e cobrança ainda não paga não tem data de aprovação", () => {
    const st = (e: string) => req(utmifyPlan("t", e, SALE, { now: "2026-12-04T11:00:00Z" })).json;
    expect(st("PixGenerated")).toMatchObject({ status: "waiting_payment", approvedDate: null, refundedAt: null });
    expect(st("Refund")).toMatchObject({ status: "refunded", approvedDate: "2026-12-04 10:02:03", refundedAt: "2026-12-04 11:00:00" });
    expect(st("Chargeback").status).toBe("chargedback");
    expect(req(utmifyPlan("t", "Purchase", { ...SALE, transaction: { ...SALE.transaction, payment_method: "boleto" } })).json.paymentMethod).toBe("billet");
  });
  it("teste vai marcado como teste; sem token ou sem venda não envia", () => {
    expect(req(utmifyPlan("t", "Purchase", SALE, { isTest: true })).json.isTest).toBe(true);
    expect(utmifyPlan("", "Purchase", SALE)).toEqual({ error: "UTMify missing api_token" });
    expect(utmifyPlan("t", "Purchase", { customer: {} })).toEqual({ error: "UTMify missing transaction id" });
    expect(utmifyDate("bobagem")).toBeNull();
  });
});

describe("Z-API", () => {
  it("manda o texto padrão do evento para o telefone com 55", () => {
    const r = req(zapiPlan({ instanceId: "INST1", instanceToken: "TOK1", clientToken: "CT" }, "Purchase", SALE));
    expect(r.url).toBe("https://api.z-api.io/instances/INST1/token/TOK1/send-text");
    expect(r.headers["Client-Token"]).toBe("CT");
    expect(r.json).toEqual({ phone: "5544999990000", message: "Olá, Marina! Recebemos o pagamento de R$ 297,00 referente a Método Escala 10x. Obrigado pela compra." });
  });
  it("usa a mensagem que o seller escreveu para aquele evento", () => {
    const r = req(zapiPlan({ instanceId: "I", instanceToken: "T", config: { message_PixGenerated: "Oi {nome}, pague {valor} do {produto}. {outro}" } }, "PixGenerated", SALE));
    expect(r.json.message).toBe("Oi Marina, pague R$ 297,00 do Método Escala 10x. {outro}");
    expect(r.headers["Client-Token"]).toBeUndefined();
  });
  it("telefones", () => {
    expect(brPhone("44 99999-0000")).toBe("5544999990000");
    expect(brPhone("+55 (44) 3222-1000")).toBe("554432221000");
    expect(brPhone("044999990000")).toBe("5544999990000");
    expect(brPhone("9999")).toBeNull();
    expect(brPhone(null)).toBeNull();
  });
  it("sem telefone, com ID estranho ou sem dados não envia", () => {
    expect(zapiPlan({ instanceId: "I", instanceToken: "T" }, "Purchase", { ...SALE, customer: { name: "X" } })).toEqual({ error: "Z-API skipped: customer phone missing" });
    expect(zapiPlan({ instanceId: "../x", instanceToken: "T" }, "Purchase", SALE)).toEqual({ error: "Z-API instance_id/instance_token inválidos" });
    expect(zapiPlan({ instanceId: "", instanceToken: "T" }, "Purchase", SALE)).toEqual({ error: "Z-API missing instance_id or instance_token" });
  });
  it("sem nome a mensagem ainda faz sentido", () => {
    expect(fillMessage("Olá, {nome}! {produto} {valor}", { transaction: { amount: 10 } })).toBe("Olá, tudo bem! sua compra R$ 10,00");
  });
  it("os textos padrão da tela são os mesmos do servidor", () => {
    expect(ZAPI_DEFAULT_MESSAGES).toEqual(SERVER_MESSAGES);
  });
});

describe("Notazz", () => {
  it("venda aprovada cria a nota de serviço no endereço da API, com o endereço do comprador", () => {
    const r = req(notazzPlan("KEY", "Purchase", SALE, { description: "Curso online" }));
    expect(r.url).toBe("https://app.notazz.com/api");
    expect(r.method).toBe("POST");
    expect(r.headers["Content-Type"]).toBe("application/json");
    expect(r.json).toMatchObject({
      METHOD: "create_nfse", API_KEY: "KEY", EXTERNAL_ID: "tx-1", DESTINATION_NAME: "Marina Alves", DESTINATION_TAXID: "12345678909", DESTINATION_TAXTYPE: "F",
      DESTINATION_STREET: "Av. Brasil", DESTINATION_NUMBER: "100", DESTINATION_DISTRICT: "Zona 01", DESTINATION_CITY: "Maringá", DESTINATION_UF: "PR", DESTINATION_ZIPCODE: "87013000",
      DESTINATION_EMAIL: "marina@exemplo.com", DESTINATION_PHONE: "44999990000", DOCUMENT_BASEVALUE: 297, DOCUMENT_DESCRIPTION: "Curso online", DOCUMENT_ISSUE_DATE: "2026-12-04 10:02:03",
    });
  });
  it("CNPJ vira pessoa jurídica e, sem endereço na venda, entra o endereço da conexão", () => {
    const sale = { ...SALE, customer: { ...SALE.customer, document: "12.345.678/0001-90", address: null } };
    const cfg = { address_zip: "01310100", address_state: "SP", address_city: "São Paulo", address_street: "Av. Paulista" };
    const j = req(notazzPlan("K", "Purchase", sale, cfg)).json;
    expect(j).toMatchObject({ DESTINATION_TAXTYPE: "J", DESTINATION_CITY: "São Paulo", DESTINATION_NUMBER: "S/N", DESTINATION_DISTRICT: "Centro", DOCUMENT_DESCRIPTION: "Método Escala 10x" });
  });
  it("reembolso e chargeback cancelam a nota pelo código da venda", () => {
    for (const e of ["Refund", "Chargeback"]) expect(req(notazzPlan("K", e, SALE, {})).json).toEqual({ METHOD: "cancel_nfse", API_KEY: "K", EXTERNAL_ID: "tx-1" });
  });
  it("não envia sem documento, sem endereço, sem valor ou para evento que não é dele", () => {
    expect(notazzPlan("K", "Purchase", { ...SALE, customer: { ...SALE.customer, document: "123" } }, {})).toEqual({ error: "Notazz: customer document missing" });
    expect(notazzPlan("K", "Purchase", { ...SALE, customer: { ...SALE.customer, address: null } }, {})).toEqual({ error: "Notazz: address missing" });
    expect(notazzPlan("K", "Purchase", { ...SALE, transaction: { ...SALE.transaction, amount: 0 } }, {})).toEqual({ error: "Notazz: amount missing" });
    expect(notazzPlan("K", "PixGenerated", SALE, {})).toEqual({ skip: "skipped: event not relevant for Notazz" });
    expect(notazzPlan(" ", "Purchase", SALE, {})).toEqual({ error: "Notazz missing api_key" });
  });
  it("resposta 200 com erro dentro não conta como entregue", () => {
    expect(notazzOutcome(200, '{"statusProcessamento":"erro","motivo":"API_KEY inválida"}')).toEqual({ ok: false, error: "Notazz: API_KEY inválida" });
    expect(notazzOutcome(200, '{"statusProcessamento":"sucesso","id":"abc"}')).toEqual({ ok: true, error: null });
    expect(notazzOutcome(200, "ok")).toEqual({ ok: true, error: null });
    expect(notazzOutcome(500, "")).toEqual({ ok: false, error: null });
  });
});

describe("Spedy", () => {
  it("cria a venda aprovada com a chave no cabeçalho X-Api-Key", () => {
    const r = req(spedyOrderPlan("SK", { ...SALE, transaction: { ...SALE.transaction, payment_method: "credit_card" } }, {}));
    expect(r.url).toBe("https://api.spedy.com.br/v1/orders");
    expect(r.method).toBe("POST");
    expect(r.headers["X-Api-Key"]).toBe("SK");
    expect(r.headers.Authorization).toBeUndefined();
    expect(r.json).toMatchObject({
      transactionId: "tx-1", date: "2026-12-04T10:02:03Z", amount: 297, status: "approved", paymentMethod: "creditCard",
      customer: { name: "Marina Alves", federalTaxNumber: "12345678909", email: "marina@exemplo.com", address: { street: "Av. Brasil", number: "100", district: "Zona 01", postalCode: "87013000", city: { name: "Maringá", state: "PR" } } },
      items: [{ quantity: 1, price: 297, amount: 297, product: { name: "Método Escala 10x", code: "p-1", price: 297 } }],
    });
  });
  it("formas de pagamento e venda sem endereço", () => {
    const pm = (m: string) => req(spedyOrderPlan("K", { ...SALE, transaction: { ...SALE.transaction, payment_method: m } }, {})).json.paymentMethod;
    expect([pm("pix"), pm("boleto"), pm("credit_card"), pm("outro")]).toEqual(["pix", "billetBank", "creditCard", "other"]);
    expect(req(spedyOrderPlan("K", { ...SALE, customer: { ...SALE.customer, address: null } }, {})).json.customer.address).toBeUndefined();
  });
  it("procura e cancela a venda pelo código da transação", () => {
    expect(spedyFind("K", "tx 1")).toMatchObject({ method: "GET", url: "https://api.spedy.com.br/v1/orders?transactionId=tx%201&pageSize=1" });
    expect(spedyCancel("K", "ord-9")).toMatchObject({ method: "DELETE", url: "https://api.spedy.com.br/v1/orders/ord-9/cancel" });
    expect(spedyFoundId('{"items":[{"id":"ord-9"}],"totalCount":1}')).toBe("ord-9");
    expect(spedyFoundId('{"items":[]}')).toBeNull();
    expect(spedyFoundId("<html>")).toBeNull();
  });
  it("não cria venda sem documento, valor ou chave", () => {
    expect(spedyOrderPlan("K", { ...SALE, customer: { name: "X" } }, {})).toEqual({ error: "Spedy: customer document missing" });
    expect(spedyOrderPlan("K", { ...SALE, transaction: { id: "t", amount: 0 } }, {})).toEqual({ error: "Spedy: amount missing" });
    expect(spedyOrderPlan("", SALE, {})).toEqual({ error: "Spedy missing api_key" });
  });
});

describe("endereço e catálogo", () => {
  it("endereço incompleto na venda cai para o da conexão; sem nenhum, não há endereço", () => {
    expect(pickAddress({ customer: { address: { city: "X" } } }, { address_zip: "01310-100", address_state: "sp", address_city: "São Paulo", address_street: "Av. Paulista" })).toMatchObject({ city: "São Paulo", state: "SP", zip: "01310100" });
    expect(pickAddress({ customer: { address: "Rua A, 10" } }, {})).toBeNull();
  });
  it("Notazz exige o endereço padrão; Spedy aceita em branco, mas não pela metade", () => {
    const base = { productId: "all", events: ["Purchase"] };
    const notazz = validateConnection(app("notazz"), { ...base, fields: { api_key: "k" } }, false);
    expect(Object.keys(notazz).sort()).toEqual(["address_city", "address_state", "address_street", "address_zip"]);
    expect(validateConnection(app("notazz"), { ...base, fields: { api_key: "k", address_zip: "87013-000", address_state: "pr", address_city: "Maringá", address_street: "Av. Brasil" } }, false)).toEqual({});
    expect(validateConnection(app("notazz"), { ...base, fields: { api_key: "k", address_zip: "123", address_state: "XX", address_city: "M", address_street: "R" } }, false)).toEqual({ address_zip: "O CEP tem 8 números.", address_state: "Use a sigla do estado, como SP." });
    expect(validateConnection(app("spedy"), { ...base, fields: { api_key: "k" } }, false)).toEqual({});
    expect(Object.keys(validateConnection(app("spedy"), { ...base, fields: { api_key: "k", address_city: "Maringá" } }, false)).sort()).toEqual(["address_state", "address_street", "address_zip"]);
  });
  it("Spedy é fiscal, usa a chave da API e cobre venda, reembolso e chargeback", () => {
    expect(app("spedy")).toMatchObject({ category: "Fiscal", events: ["Purchase", "Refund", "Chargeback"] });
    expect(app("spedy").comingSoon).toBeUndefined();
  });
});
