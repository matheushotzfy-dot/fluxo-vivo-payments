import { describe, expect, it } from "vitest";
import {
  brCodeInfo, maskForLog, validateBatchRows, normalizePixKey, parseChargeInput, parseRefundInput, parseSignatureHeaders, parseTransferInput, rateGroup, rateWindow,
  sandboxBrCode, sandboxE2e, sandboxTransferOutcome, signingString, translateDbError,
} from "../../supabase/functions/_shared/sub-core";
import { chargeStatusForDialog } from "@/features/sub/subPixApi";

type Fail = { ok: false; status: number; codigo: string; campos?: { campo: string; codigo: string }[] };

describe("Sub: pedido de cobrança", () => {
  it("aceita o exemplo da documentação (centavos inteiros)", () => {
    const r = parseChargeInput({ valor: 15000, expiracao_segundos: 3600, id_externo: "pedido-98765", devedor: { nome: "Maria Souza", documento: "529.982.247-25" }, mensagem_pagador: "Pedido 98765", metadados: { produto: "Curso X" } });
    expect(r.ok).toBe(true);
    expect((r as { data: { devedor: unknown } }).data.devedor).toEqual({ nome: "Maria Souza", documento: "52998224725" });
  });

  it("recusa valor quebrado, documento inválido e metadado grande", () => {
    const r = parseChargeInput({ valor: 150.5, devedor: { nome: "Maria", documento: "11111111111" }, metadados: { x: "a".repeat(5000) } }) as Fail;
    expect(r.ok).toBe(false);
    expect(r.campos?.map((c) => c.campo)).toEqual(["valor", "devedor", "metadados"]);
    expect((parseChargeInput({}) as Fail).codigo).toBe("campo_obrigatorio");
    expect((parseChargeInput("x") as Fail).codigo).toBe("json_invalido");
  });

  it("com vencimento exige devedor e data futura", () => {
    const r = parseChargeInput({ valor: 1000, vencimento: "2020-01-01" }, "vencimento", "2026-12-28") as Fail;
    expect(r.campos?.map((c) => c.codigo)).toEqual(["campo_obrigatorio", "data_no_passado"]);
    const ok = parseChargeInput({ valor: 1000, vencimento: "2027-01-10", devedor: { nome: "Maria", documento: "52998224725" }, multa: { modalidade: "percentual", valor: 200 } }, "vencimento", "2026-12-28");
    expect(ok.ok).toBe(true);
  });

  it("devolução: valor e motivo da lista", () => {
    expect(parseRefundInput({ valor: 5000, motivo: "produto_nao_entregue" }).ok).toBe(true);
    expect((parseRefundInput({ valor: 5000, motivo: "porque sim" }) as Fail).campos?.[0].campo).toBe("motivo");
  });
});

describe("Sub: pedido de envio", () => {
  it("chave normalizada no formato do DICT", () => {
    expect(normalizePixKey("529.982.247-25")).toBe("52998224725");
    expect(normalizePixKey("Ana@Exemplo.com")).toBe("ana@exemplo.com");
    expect(normalizePixKey("+5544999990000")).toBe("+5544999990000");
    expect(normalizePixKey("7D9F0335-8DCC-4054-9BF9-0DBD61D36906")).toBe("7d9f0335-8dcc-4054-9bf9-0dbd61d36906");
    expect(normalizePixKey("111.111.111-11")).toBeNull();
    expect(normalizePixKey("chave qualquer")).toBeNull();
  });

  it("QR Code: confere o CRC e o valor fixo", () => {
    const code = sandboxBrCode(12345, "a".repeat(32));
    expect(brCodeInfo(code)).toEqual({ valid: true, amountCents: 12345 });
    expect(brCodeInfo(code.slice(0, -1) + "0").valid).toBe(false);
    const r = parseTransferInput({ valor: 100, destino: { tipo: "qrcode", pix_copia_e_cola: code } }) as Fail;
    expect(r.codigo).toBe("valor_diverge_do_qrcode");
    expect(parseTransferInput({ destino: { tipo: "qrcode", pix_copia_e_cola: code } }).ok).toBe(true);
  });

  it("chave sem valor e dados bancários são recusados", () => {
    expect((parseTransferInput({ destino: { tipo: "chave", chave: "ana@exemplo.com" } }) as Fail).campos?.[0]).toEqual({ campo: "valor", codigo: "campo_obrigatorio" });
    expect((parseTransferInput({ valor: 100, destino: { tipo: "dados_bancarios" } }) as Fail).codigo).toBe("destino_nao_suportado");
    expect(parseTransferInput({ valor: 100, destino: { tipo: "chave", chave: "ana@exemplo.com" }, exigir_documento: "52998224725" }).ok).toBe(true);
  });

  it("faixas do ambiente de teste iguais às da Efí", () => {
    expect(sandboxTransferOutcome(1000)).toBe("concluido");
    expect(sandboxTransferOutcome(1001)).toBe("falha_depois");
    expect(sandboxTransferOutcome(2001)).toBe("falha_agora");
    expect(sandboxE2e(new Date("2026-12-28T12:00:00Z"), () => 0)).toBe("E00000000202612281200aaaaaaaaaaa");
  });
});

describe("Sub: erros do banco", () => {
  it("só devolve código conhecido, nunca o texto interno", () => {
    expect(translateDbError({ message: "saldo_insuficiente", code: "P0001" })).toMatchObject({ status: 422, codigo: "saldo_insuficiente" });
    expect(translateDbError({ message: "seu papel na empresa não permite esta ação", code: "42501" })).toMatchObject({ status: 403, codigo: "escopo_insuficiente" });
    expect(translateDbError({ message: "relation x does not exist", code: "42P01" })).toMatchObject({ status: 500, codigo: "erro_interno" });
  });
});

describe("Sub: API", () => {
  it("assinatura: janela de 5 minutos e formato v1", () => {
    const now = 1_766_250_191;
    expect(parseSignatureHeaders(String(now), "v1=" + "a".repeat(64), now).ok).toBe(true);
    expect((parseSignatureHeaders(String(now - 301), "v1=" + "a".repeat(64), now) as Fail).codigo).toBe("assinatura_invalida");
    expect((parseSignatureHeaders(String(now), "abc", now) as Fail).codigo).toBe("assinatura_invalida");
    expect(signingString("1", "post", "/v1/pix/envios", "ff")).toBe("1.POST./v1/pix/envios.ff");
  });

  it("limite por minuto e grupos de rota", () => {
    expect(rateGroup("POST", "/v1/pix/envios").group).toBe("envio");
    expect(rateGroup("GET", "/v1/pix/envios/1").group).toBe("consulta");
    const w = rateWindow(31, 30, 0, 10_000);
    expect(w.allowed).toBe(false);
    expect(w.headers["RateLimit-Reset"]).toBe("50");
  });

  it("log mascarado: documento, chave e segredo não saem", () => {
    const m = maskForLog({ valor: 100, devedor: { nome: "Maria", documento: "52998224725" }, destino: { chave: "ana@exemplo.com" }, client_secret: "xyz", nota: "cpf 52998224725" }) as Record<string, Record<string, unknown> & unknown>;
    expect(JSON.stringify(m)).not.toMatch(/52998224725|ana@exemplo|xyz/);
    expect(m.valor).toBe(100);
  });
});

describe("Cobrar via Pix no site real", () => {
  it("só 'paga' vira pago; o resto não confirma nada", () => {
    expect(chargeStatusForDialog("paga")).toBe("paid");
    expect(chargeStatusForDialog("ativa")).toBe("pending");
    expect(chargeStatusForDialog("expirada")).toBe("expired");
    expect(chargeStatusForDialog("qualquer")).toBe("unknown");
  });
});

describe("Sub: lote conferido no servidor", () => {
  it("linha ruim fica inválida com o motivo; id_externo repetido no arquivo é recusado", () => {
    const r = validateBatchRows([
      { linha: 1, chave: "ana@exemplo.com", valor: 1500, id_externo: "a-1" },
      { linha: 2, chave: "111.111.111-11", valor: 1500 },
      { linha: 3, chave: "+5544999990000", valor: 10.5 },
      { linha: 4, chave: "529.982.247-25", valor: 2000, id_externo: "a-1" },
    ]) as { ok: true; data: { items: { line: number; errors: { codigo: string }[]; dest_key_type: string | null }[]; validos: number; total: number } };
    expect(r.ok).toBe(true);
    expect(r.data.validos).toBe(1);
    expect(r.data.total).toBe(1500);
    expect(r.data.items.map((i) => i.errors.map((e) => e.codigo))).toEqual([[], ["chave_invalida"], ["formato_invalido"], ["id_externo_repetido"]]);
    expect(r.data.items[0].dest_key_type).toBe("email");
    expect(validateBatchRows([]).ok).toBe(false);
    expect(validateBatchRows(Array.from({ length: 1001 }, () => ({}))).ok).toBe(false);
  });
});

import { apiPath, dayRange, decodeCursor, encodeCursor, matchRoute } from "../../supabase/functions/_shared/sub-core";

describe("Sub: rotas da API", () => {
  it("acha a rota, os parâmetros e quem move dinheiro", () => {
    expect(apiPath("/functions/v1/sub-api/v1/pix/envios/")).toBe("/v1/pix/envios");
    const a = matchRoute("POST", "/v1/pix/envios") as { route: { name: string; money: boolean } };
    expect(a.route.name).toBe("envio_criar");
    expect(a.route.money).toBe(true);
    const b = matchRoute("GET", "/v1/pix/cobrancas/txid/abc123") as { route: { name: string }; params: Record<string, string> };
    expect(b.route.name).toBe("cobranca_txid");
    expect(b.params).toEqual({ txid: "abc123" });
    const c = matchRoute("GET", "/v1/pix/cobrancas/cob_1") as { route: { name: string }; params: Record<string, string> };
    expect(c.route.name).toBe("cobranca_ver");
    expect(matchRoute("DELETE", "/v1/pix/envios")).toEqual({ route: null, methodNotAllowed: true });
    expect(matchRoute("GET", "/v1/nada")).toEqual({ route: null, methodNotAllowed: false });
    expect(matchRoute("GET", "/v1/pix/cobrancas/a%20b")).toEqual({ route: null, methodNotAllowed: false });
  });

  it("cursor e período em dias de São Paulo", () => {
    const iso = "2026-12-28T12:00:00.123Z";
    expect(decodeCursor(encodeCursor(iso))).toBe(iso);
    expect(decodeCursor("lixo!!")).toBeNull();
    const r = dayRange("2026-12-01", "2026-12-20") as { ok: true; data: { from: string; to: string } };
    expect(r.data).toEqual({ from: "2026-12-01T03:00:00.000Z", to: "2026-12-21T02:59:59.999Z" });
    expect(dayRange("2026-10-01", "2026-12-20").ok).toBe(false);
  });
});

describe("split na cobrança", () => {
  it("aceita o id da regra ou o id público da tela de Split, e recusa o resto", async () => {
    const { parseChargeInput, translateDbError } = await import("../../supabase/functions/_shared/sub-core");
    const base = { valor: 1000 };
    const a = parseChargeInput({ ...base, split: { regra_id: "sr_0123456789ab" } }) as { ok: boolean; data?: { split_regra_id: string } };
    expect(a.ok).toBe(true);
    expect(a.data?.split_regra_id).toBe("sr_0123456789ab");
    expect(parseChargeInput({ ...base, split: { regra_id: "8a7b6c5d-4e3f-4a1b-8c9d-8e7f6a5b4c3d" } }).ok).toBe(true);
    expect(parseChargeInput({ ...base, split: { regra_id: "qualquer" } }).ok).toBe(false);
    expect(translateDbError({ message: "split_pausado" })).toMatchObject({ status: 422, codigo: "split_pausado" });
    expect(translateDbError({ message: "split_invalido" })).toMatchObject({ status: 422, codigo: "split_invalido" });
  });
});
