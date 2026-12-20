import { describe, expect, it } from "vitest";
import { canRespond, checkResponse, deadlineText, filterDisputes, parseDisputes, respondError, statusInfo, summarize, typeLabel } from "@/features/seller-disputes/disputesModel";

const NOW = new Date("2026-12-07T12:00:00Z");
const row = (o: Record<string, unknown> = {}) => ({ id: "d1", transaction_id: "tx-1", type: "medpix", status: "open", amount: "197.00", reason: "Não reconhece", created_at: "2026-12-06T12:00:00Z", response_deadline: "2026-12-10T12:00:00Z", seller_response: null, buyer_name_masked: "An***", ...o });

describe("disputas do seller", () => {
  it("lê a view e ignora linhas quebradas", () => {
    const [d] = parseDisputes([row(), null, { status: "open" }]);
    expect(parseDisputes([row(), null, { status: "open" }])).toHaveLength(1);
    expect(d).toMatchObject({ id: "d1", amount: 197, type: "medpix", deadline: "2026-12-10T12:00:00Z", buyer: "An***", response: null });
    expect(parseDisputes(undefined)).toEqual([]);
  });

  it("rótulos de tipo e situação", () => {
    expect(["medpix", "pre_med_pix", "chargeback", "refund", "x"].map(typeLabel)).toEqual(["MED Pix", "Pré-MED Pix", "Chargeback", "Reembolso contestado", "Disputa"]);
    const [open] = parseDisputes([row()]);
    expect(statusInfo(open, NOW)).toEqual({ label: "Esperando a sua defesa", tone: "warning" });
    expect(statusInfo(parseDisputes([row({ status: "in_review", seller_response: "Entreguei o produto." })])[0], NOW).label).toBe("Defesa enviada, em análise");
    expect(statusInfo(parseDisputes([row({ response_deadline: "2026-12-01T00:00:00Z" })])[0], NOW).label).toBe("Prazo de defesa encerrado");
    expect(statusInfo(parseDisputes([row({ status: "resolved_seller" })])[0], NOW).tone).toBe("success");
    expect(statusInfo(parseDisputes([row({ status: "resolved_buyer" })])[0], NOW).tone).toBe("danger");
  });

  it("só responde disputa aberta e dentro do prazo", () => {
    expect(canRespond({ status: "open", deadline: "2026-12-10T12:00:00Z" }, NOW)).toBe(true);
    expect(canRespond({ status: "in_review", deadline: null }, NOW)).toBe(true);
    expect(canRespond({ status: "open", deadline: "2026-12-07T11:59:00Z" }, NOW)).toBe(false);
    expect(canRespond({ status: "resolved_buyer", deadline: null }, NOW)).toBe(false);
  });

  it("prazo em palavras", () => {
    expect(deadlineText({ status: "open", deadline: "2026-12-10T12:00:00Z" }, NOW)).toBe("faltam 3 dias para responder");
    expect(deadlineText({ status: "open", deadline: "2026-12-08T13:00:00Z" }, NOW)).toBe("falta 1 dia para responder");
    expect(deadlineText({ status: "open", deadline: "2026-12-07T20:00:00Z" }, NOW)).toBe("prazo vence hoje");
    expect(deadlineText({ status: "open", deadline: "2026-12-07T08:00:00Z" }, NOW)).toBe("prazo encerrado");
    expect(deadlineText({ status: "resolved_seller", deadline: "2026-12-10T12:00:00Z" }, NOW)).toBeNull();
  });

  it("resumo e filtros", () => {
    const list = parseDisputes([row(), row({ id: "d2", status: "in_review", amount: 100, seller_response: "Defesa enviada ontem." }), row({ id: "d3", status: "resolved_seller" }), row({ id: "d4", status: "resolved_buyer" })]);
    expect(summarize(list, NOW)).toMatchObject({ open: 2, held: 297, waiting: 1, nextDeadline: "2026-12-10T12:00:00Z", won: 1, lost: 1 });
    expect(filterDisputes(list, "open").map((d) => d.id)).toEqual(["d1", "d2"]);
    expect(filterDisputes(list, "won").map((d) => d.id)).toEqual(["d3"]);
    expect(filterDisputes(list, "lost").map((d) => d.id)).toEqual(["d4"]);
    expect(filterDisputes(list, "all")).toHaveLength(4);
  });

  it("defesa: tamanho e erros do servidor em português", () => {
    expect(checkResponse("curta")).toMatch(/pelo menos 10/);
    expect(checkResponse("Entreguei o produto no mesmo dia.")).toBeNull();
    expect(checkResponse("x".repeat(4001))).toMatch(/até 4\.000/);
    expect(respondError({ message: "prazo de defesa encerrado" })).toMatch(/prazo/);
    expect(respondError({ message: "disputa encerrada" })).toMatch(/já foi encerrada/);
    expect(respondError({ message: "qualquer coisa" })).toMatch(/Não foi possível enviar/);
  });
});
