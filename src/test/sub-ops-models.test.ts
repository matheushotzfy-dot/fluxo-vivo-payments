import { describe, expect, it } from "vitest";
import { chargeFee, checkRule, simulateSplit } from "@/features/sub/ops/splitModel";
import { checkDefense, countdown, medFromDisputes, mergeFiles, summarizeMed, sortMed } from "@/features/sub/ops/medModel";
import { EMPTY_DRAFT, draftErrors, filterSubcontas, hideDoc, isCnpj, isCpf, pixKeyProblem } from "@/features/sub/ops/subcontaModel";
import { approvalsNeeded, canDeactivate, inviteErrors, inviteLeft } from "@/features/sub/ops/teamModel";
import { filterLogs, maskSensitive, EMPTY_LOG_FILTER } from "@/features/sub/ops/logsModel";
import type { ApiLog, MedCase, SplitDestination, Subconta, TeamMember } from "@/features/sub/ops/opsTypes";

const FEE = { pct: 0.99, fixed: 0.1 };
const pct = (target: string, value: number, owner = false): SplitDestination => ({ target, label: target, mode: "pct", value, owner });
const fixed = (target: string, value: number, owner = false): SplitDestination => ({ target, label: target, mode: "fixed", value, owner });
const cents = (n: number) => Math.round(n * 100);

describe("simulador do split", () => {
  it("só percentuais precisam fechar em 100%", () => {
    expect(checkRule([pct("seller", 70, true), pct("principal", 25)])).toContain("A soma dos percentuais é 95%. Precisa fechar em 100%.");
    expect(checkRule([pct("seller", 70, true), pct("principal", 30)])).toEqual([]);
  });

  it("divide 100,00 em 70/30 com a tarifa paga pela dona", () => {
    const r = simulateSplit({ amount: 100, destinations: [pct("seller", 70, true), pct("principal", 30)], payer: "dono", fee: FEE });
    expect(r.ok).toBe(true);
    expect(r.fee).toBe(1.09);
    expect(r.lines.map((l) => [l.gross, l.fee, l.net])).toEqual([[70, 1.09, 68.91], [30, 0, 30]]);
  });

  it("a soma das partes e da tarifa sempre fecha com a cobrança, até com centavos quebrados", () => {
    for (const amount of [0.03, 1, 33.33, 99.99, 187.45, 1234.57]) {
      for (const payer of ["dono", "rateado", "principal"] as const) {
        const r = simulateSplit({ amount, destinations: [pct("seller", 33.33, true), pct("b", 33.33), pct("principal", 33.34)], payer, fee: FEE });
        if (!r.ok) continue; // tarifa maior que a parte de quem paga, em valor muito baixo
        const nets = r.lines.reduce((s, l) => s + cents(l.net), 0);
        expect(nets + cents(r.fee)).toBe(cents(amount));
      }
    }
  });

  it("rateado divide a tarifa na proporção e o total da tarifa não muda", () => {
    const r = simulateSplit({ amount: 200, destinations: [pct("seller", 50, true), pct("b", 50)], payer: "rateado", fee: FEE });
    expect(r.lines.reduce((s, l) => s + cents(l.fee), 0)).toBe(cents(r.fee));
    expect(Math.abs(cents(r.lines[0]!.fee) - cents(r.lines[1]!.fee))).toBeLessThanOrEqual(1);
  });

  it("valor fixo sai primeiro e o percentual incide sobre o resto", () => {
    const r = simulateSplit({ amount: 100, destinations: [fixed("principal", 2.49), pct("seller", 100, true)], payer: "principal", fee: FEE });
    expect(r.lines.map((l) => l.gross)).toEqual([2.49, 97.51]);
    expect(r.lines[0]!.net).toBe(1.4);
  });

  it("com fixos, o que sobra dos percentuais vai para a dona", () => {
    const r = simulateSplit({ amount: 100, destinations: [fixed("principal", 10), pct("b", 50), pct("seller", 0.01, true)], payer: "dono", fee: { pct: 0, fixed: 0 } });
    expect(r.lines.map((l) => l.gross)).toEqual([10, 45, 45]);
  });

  it("recusa fixo maior que a cobrança, destino repetido e mais de 20 destinos", () => {
    expect(simulateSplit({ amount: 5, destinations: [fixed("principal", 10), pct("seller", 100, true)], payer: "dono", fee: FEE }).errors[0]).toMatch(/mais que a cobrança/);
    expect(checkRule([pct("a", 50), pct("a", 50)])).toContain("O mesmo destino aparece duas vezes.");
    expect(checkRule(Array.from({ length: 21 }, (_, i) => pct(`d${i}`, 100 / 21)))).toContain("No máximo 20 destinos por regra.");
  });

  it("conta principal paga a tarifa sem ser destino: a tarifa fica fora da divisão", () => {
    const r = simulateSplit({ amount: 100, destinations: [pct("seller", 60, true), pct("b", 40)], payer: "principal", fee: FEE });
    expect(r.feeOutside).toBe(true);
    expect(r.lines.reduce((s, l) => s + l.net, 0)).toBe(100);
  });

  it("tarifa respeita mínimo e máximo", () => {
    expect(chargeFee(1, { pct: 0.99, fixed: 0, min: 0.2 })).toBe(0.2);
    expect(chargeFee(10_000, { pct: 0.99, fixed: 0.1, max: 9.9 })).toBe(9.9);
  });
});

describe("prazo do MED", () => {
  const now = new Date("2026-12-20T12:00:00-03:00");
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

  it("conta horas e minutos e muda de cor por urgência", () => {
    expect(countdown(at(15.5), now)).toMatchObject({ label: "15 h 30 min", short: "15h 30m", urgency: "bad" });
    expect(countdown(at(40), now)).toMatchObject({ label: "1 dia e 16 h", urgency: "warn" });
    expect(countdown(at(98), now)).toMatchObject({ label: "4 dias e 2 h", urgency: "ok" });
    expect(countdown(at(0.2), now)).toMatchObject({ label: "12 min", urgency: "bad" });
    expect(countdown(at(-1), now)).toMatchObject({ label: "Prazo vencido", urgency: "over" });
    expect(countdown(null, now)).toBeNull();
  });

  it("defesa exige 50 caracteres e anexos PDF/JPG/PNG de até 10 MB, no máximo 5", () => {
    expect(checkDefense("curta", [])).toMatch(/pelo menos 50/);
    const text = "x".repeat(60);
    expect(checkDefense(text, [])).toBeNull();
    expect(checkDefense(text, [{ name: "a.exe", size: 10 }])).toMatch(/não é PDF/);
    expect(checkDefense(text, [{ name: "a.pdf", size: 11_000_000 }])).toMatch(/passa de 10 MB/);
    const six = Array.from({ length: 6 }, (_, i) => ({ name: `f${i}.png`, size: 10 }));
    expect(checkDefense(text, six)).toMatch(/No máximo 5/);
    const merged = mergeFiles(six.slice(0, 5), [six[5]!]);
    expect(merged.files).toHaveLength(5);
    expect(merged.error).toMatch(/No máximo 5/);
  });

  it("resumo e ordem: abertas pelo prazo, bloqueado só das abertas", () => {
    const base = { e2e: "", txid: null, chargeId: null, subconta: null, payer: null, reason: null, partnerDeadline: null, paidAt: null, timeline: [], defense: null, decision: null };
    const list: MedCase[] = [
      { ...base, id: "a", amount: 100, blocked: 100, status: "aberta", openedAt: at(-30), subDeadline: at(40) },
      { ...base, id: "b", amount: 50, blocked: 50, status: "defesa", openedAt: at(-20), subDeadline: at(10) },
      { ...base, id: "c", amount: 80, blocked: 0, status: "rejeitada", openedAt: at(-500), subDeadline: null },
      { ...base, id: "d", amount: 70, blocked: 0, status: "aceita", openedAt: at(-400), subDeadline: null },
    ];
    const s = summarizeMed(list, now);
    expect(s).toMatchObject({ open: 2, waiting: 1, blocked: 150, due48: 2, decided: 2, won: 1, winRate: 50 });
    expect(s.next?.id).toBe("b");
    expect(sortMed(list).map((c) => c.id)).toEqual(["b", "a", "d", "c"]);
  });

  it("lê as disputas do banco como MED, inclusive chargeback (a tela Contestações virou o MED)", () => {
    const rows = [
      { id: "1", type: "medpix", status: "open", amount: 47, created_at: at(-5), response_deadline: at(30), reason: "Golpe" },
      { id: "2", type: "chargeback", status: "open", amount: 90 },
      { id: "3", type: "pre_med_pix", status: "resolved_seller", amount: 12, created_at: at(-50), resolved_at: at(-2), seller_response: "Entregue." },
    ];
    const list = medFromDisputes(rows);
    expect(list.map((c) => [c.id, c.status, c.blocked])).toEqual([["1", "aberta", 47], ["2", "aberta", 90], ["3", "rejeitada", 0]]);
    expect(list[1]!.reason).toBe("Chargeback aberto");
    expect(list[0]!.subconta).toBeNull();
  });
});

describe("formulário de subconta", () => {
  const company = { perTx: 200_000, daily: 5_000_000, nightly: 1_000_000 };

  it("valida CPF e CNPJ pelos dígitos verificadores", () => {
    expect(isCpf("529.982.247-25")).toBe(true);
    expect(isCpf("529.982.247-24")).toBe(false);
    expect(isCpf("111.111.111-11")).toBe(false);
    expect(isCnpj("11.222.333/0001-81")).toBe(true);
    expect(isCnpj("11.222.333/0001-80")).toBe(false);
    expect(hideDoc("52998224725")).toBe("***.982.247-**");
  });

  it("passo do documento recusa inválido e repetido na empresa", () => {
    expect(draftErrors(0, { ...EMPTY_DRAFT, doc: "123" }, { company }).doc).toMatch(/11 números/);
    expect(draftErrors(0, { ...EMPTY_DRAFT, doc: "529.982.247-24" }, { company }).doc).toMatch(/CPF inválido/);
    expect(draftErrors(0, { ...EMPTY_DRAFT, doc: "529.982.247-25" }, { company, docsInUse: ["52998224725"] }).doc).toMatch(/Já existe/);
    expect(draftErrors(0, { ...EMPTY_DRAFT, doc: "529.982.247-25" }, { company })).toEqual({});
  });

  it("dados: nome com sobrenome para CPF, responsável para CNPJ, e-mail", () => {
    const pf = draftErrors(1, { ...EMPTY_DRAFT, doc: "52998224725", name: "Marina", email: "x" }, { company });
    expect(pf).toMatchObject({ name: "Nome e sobrenome.", email: "E-mail inválido." });
    const pj = draftErrors(1, { ...EMPTY_DRAFT, doc: "11222333000181", name: "Loja Aurora Ltda", email: "a@exemplo.com" }, { company });
    expect(pj).toEqual({ responsible: "Nome e sobrenome do responsável." });
  });

  it("chave Pix de repasse: formato e, para CPF/CNPJ, do próprio seller", () => {
    expect(pixKeyProblem("email", "a@b")).toBe("E-mail inválido.");
    expect(pixKeyProblem("aleatoria", "123e4567-e89b-12d3-a456-426614174000")).toBeNull();
    expect(draftErrors(2, { ...EMPTY_DRAFT, doc: "52998224725", pixType: "cpf", pixKey: "111.444.777-35" }, { company }).pixKey).toMatch(/do próprio seller/);
    expect(draftErrors(2, { ...EMPTY_DRAFT, doc: "52998224725", pixType: "cpf", pixKey: "529.982.247-25" }, { company })).toEqual({});
  });

  it("limites não passam os da empresa e o por transação não passa o diário", () => {
    expect(draftErrors(3, { ...EMPTY_DRAFT, perTx: 300_000 }, { company }).perTx).toMatch(/limite da empresa/);
    expect(draftErrors(3, { ...EMPTY_DRAFT, perTx: 60_000, daily: 50_000 }, { company }).perTx).toMatch(/não pode passar o diário/);
    expect(draftErrors(3, { ...EMPTY_DRAFT }, { company })).toEqual({});
  });

  it("busca por nome sem acento, id externo e trecho do documento", () => {
    const s = { id: "sc_0001", name: "Mercado Ipê", externalId: "seller-554", email: "m@exemplo.com", doc: "***.982.247-**", status: "ativa", kycPending: [] } as unknown as Subconta;
    expect(filterSubcontas([s], { status: "todas", q: "ipe" })).toHaveLength(1);
    expect(filterSubcontas([s], { status: "todas", q: "554" })).toHaveLength(1);
    expect(filterSubcontas([s], { status: "todas", q: "982" })).toHaveLength(1);
    expect(filterSubcontas([s], { status: "bloqueada", q: "" })).toHaveLength(0);
  });
});

describe("convite da equipe", () => {
  const team = [
    { email: "ana@empresa.com", status: "ativo" as const },
    { email: "novo@empresa.com", status: "convidado" as const },
  ];
  it("recusa e-mail inválido, quem já está e convite repetido", () => {
    expect(inviteErrors({ email: "x", role: "leitura", approvalLimit: null }, team).email).toBe("E-mail inválido.");
    expect(inviteErrors({ email: "ANA@empresa.com", role: "leitura", approvalLimit: null }, team).email).toMatch(/já faz parte/);
    expect(inviteErrors({ email: "novo@empresa.com", role: "leitura", approvalLimit: null }, team).email).toMatch(/convite aberto/);
  });
  it("papel obrigatório e alçada só para quem aprova, sem passar a de quem convida", () => {
    expect(inviteErrors({ email: "b@empresa.com", role: "", approvalLimit: null }, team).role).toBe("Escolha um papel.");
    expect(inviteErrors({ email: "b@empresa.com", role: "dev", approvalLimit: null }, team)).toEqual({});
    expect(inviteErrors({ email: "b@empresa.com", role: "financeiro", approvalLimit: null }, team).approvalLimit).toMatch(/Informe a alçada/);
    expect(inviteErrors({ email: "b@empresa.com", role: "financeiro", approvalLimit: 90_000 }, team, 50_000).approvalLimit).toMatch(/sua alçada/);
    expect(inviteErrors({ email: "b@empresa.com", role: "financeiro", approvalLimit: 0 }, team)).toEqual({});
  });
  it("regra de aprovação e validade do convite", () => {
    expect([1_000, 60_000, 300_000].map((v) => approvalsNeeded(v, { one: 50_000, two: 250_000 }))).toEqual([0, 1, 2]);
    const now = new Date("2026-12-20T12:00:00Z");
    expect(inviteLeft("2026-12-22T15:00:00Z", now)).toBe("Expira em 2 dias");
    expect(inviteLeft("2026-12-20T11:00:00Z", now)).toBe("Convite expirado");
  });
  it("não desativa o único dono", () => {
    const owner = { id: "1", owner: true, status: "ativo" } as TeamMember;
    expect(canDeactivate(owner, [owner])).toMatch(/único dono/);
    expect(canDeactivate(owner, [owner, { ...owner, id: "2" }])).toBeNull();
  });
});

describe("logs da API", () => {
  it("mascara documento, e-mail, nome e segredos em qualquer profundidade", () => {
    const out = maskSensitive({ devedor: { nome: "João Pereira da Silva", cpf: "12345678909" }, chave: "joao.pereira@exemplo.com", client_secret: "cs_secret_8f2d0c9a77b14e3f", valor: 1990, itens: [{ email: "x.y@exemplo.com" }] }) as Record<string, unknown>;
    expect(out).toEqual({ devedor: { nome: "João P. d. S.", cpf: "***.456.789-**" }, chave: "jo***@exemplo.com", client_secret: "••••4e3f", valor: 1990, itens: [{ email: "x.***@exemplo.com" }] });
  });
  it("filtra por grupo de status e busca por request_id", () => {
    const l = (status: number, requestId: string) => ({ status, requestId, route: "/v1/saldo", ip: "1.1.1.1", errorCode: null, idempotencyKey: null, method: "GET", env: "producao", key: { prefix: "k" } }) as unknown as ApiLog;
    const list = [l(200, "req_a"), l(422, "req_b"), l(502, "req_c")];
    expect(filterLogs(list, { ...EMPTY_LOG_FILTER, status: "4xx" }).map((x) => x.requestId)).toEqual(["req_b"]);
    expect(filterLogs(list, { ...EMPTY_LOG_FILTER, q: "REQ_C" }).map((x) => x.status)).toEqual([502]);
  });
});
