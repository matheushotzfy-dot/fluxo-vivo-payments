import { describe, expect, it } from "vitest";
import { bateBusca, extratoCsv, filtrarExtrato, FILTRO_INICIAL, grupoDe, lancamentoDoRazao, tipoDoRazao, totaisDoPeriodo, valorDaBusca } from "@/features/sub/extratoModel";
import {
  aprovacoesNecessarias, cnpjValido, cpfValido, detectarChave, envioStatusDoSaque, erroDoPasso, mascararChave, passoAnterior, proximoPasso,
  RASCUNHO_VAZIO, valorDoCopiaECola, type Rascunho,
} from "@/features/sub/transferModel";
import { dividirLinha, lerLote, lerValor, loteModeloCsv, relatorioErrosCsv, resumoDoLote } from "@/features/sub/loteModel";
import { agendaPorDia, devolvivel, resumoCobrancas, totaisAgenda } from "@/features/sub/agendaModel";
import { curve, preferBars } from "@/components/home/PixFlowChart";
import type { AgendaItem, Cobranca, Lancamento } from "@/features/sub/moneyTypes";

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  id: "l1", at: "2026-12-20T12:00:00Z", tipo: "pix_in", descricao: "Pix", subconta: null, contraparte: null, e2e: null, externo: null,
  valor: 10, saldoApos: null, status: { label: "Concluído", tone: "ok" }, conciliacao: null, ...p,
});

describe("extrato", () => {
  it("soma entradas e saídas e fecha o saldo final", () => {
    const rows = [lanc({ valor: 1250.5 }), lanc({ valor: -300.25, tipo: "pix_out" }), lanc({ valor: -0.89, tipo: "tarifa" }), lanc({ valor: 47 })];
    expect(totaisDoPeriodo(rows, 1000)).toEqual({ saldoInicial: 1000, entradas: 1297.5, saidas: 301.14, saldoFinal: 1996.36, qtd: 4 });
    expect(totaisDoPeriodo([], 52.1).saldoFinal).toBe(52.1);
  });

  it("agrupa por tipo para o filtro", () => {
    expect(grupoDe("tarifa", -1)).toBe("taxa");
    expect(grupoDe("med_desbloqueio", 10)).toBe("med");
    expect(grupoDe("split_out", -5)).toBe("saida");
    expect(grupoDe("interna_in", 5)).toBe("entrada");
  });

  it("lê o valor digitado na busca", () => {
    expect(valorDaBusca("1.250,00")).toBe(1250);
    expect(valorDaBusca("R$ 47")).toBe(47);
    expect(valorDaBusca("1.250")).toBe(1250);
    expect(valorDaBusca("12.5")).toBe(12.5);
    expect(valorDaBusca("E1823")).toBeNull();
  });

  it("busca por ID fim a fim, nome ou valor, e filtra por subconta e conciliação", () => {
    const a = lanc({ id: "a", e2e: "E18236120202612201200ABCDEFGH123", contraparte: { nome: "Mariana Souza" }, valor: 1250, subconta: { id: "sc_1", nome: "Loja" }, conciliacao: "ok" });
    const b = lanc({ id: "b", valor: -80, tipo: "pix_out", conciliacao: "diff" });
    expect(bateBusca(a, "abcdefgh")).toBe(true);
    expect(bateBusca(a, "mariana")).toBe(true);
    expect(bateBusca(a, "1.250,00")).toBe(true);
    expect(bateBusca(b, "80")).toBe(true);
    expect(bateBusca(b, "mariana")).toBe(false);
    expect(filtrarExtrato([a, b], { ...FILTRO_INICIAL, subconta: "principal" }).map((l) => l.id)).toEqual(["b"]);
    expect(filtrarExtrato([a, b], { ...FILTRO_INICIAL, subconta: "sc_1" }).map((l) => l.id)).toEqual(["a"]);
    expect(filtrarExtrato([a, b], { ...FILTRO_INICIAL, conciliacao: "diff" }).map((l) => l.id)).toEqual(["b"]);
    expect(filtrarExtrato([a, b], { ...FILTRO_INICIAL, grupo: "saida" }).map((l) => l.id)).toEqual(["b"]);
  });

  it("traduz o razão real sem inventar conciliação nem subconta", () => {
    expect(tipoDoRazao("sale_credit", 10)).toBe("pix_in");
    expect(tipoDoRazao("split_debit", -3)).toBe("split_out");
    expect(tipoDoRazao("withdrawal_debit", -50)).toBe("pix_out");
    expect(tipoDoRazao("platform_fee", -1)).toBe("tarifa");
    expect(tipoDoRazao("algo_novo", 5)).toBe("ajuste");
    const l = lancamentoDoRazao({ id: "x", entry_type: "sale_credit", amount: 99.9, balance_after: 500, description: "Venda aprovada", transaction_id: "t1", withdrawal_id: null, created_at: "2026-12-20T10:00:00Z" }, "Ana");
    expect(l).toMatchObject({ tipo: "pix_in", valor: 99.9, saldoApos: 500, conciliacao: null, subconta: null, contraparte: { nome: "Ana" } });
  });

  it("exporta CSV com ; , vírgula decimal e BOM", () => {
    const csv = extratoCsv([lanc({ valor: 1250.5, descricao: 'Pix; "teste"' }), lanc({ valor: -3, tipo: "tarifa", descricao: "Tarifa" })]);
    expect(csv.startsWith("\uFEFFdata_hora;tipo;")).toBe(true);
    expect(csv).toContain(';"Pix; ""teste""";');
    expect(csv).toContain(";1250,50;;");
    expect(csv).toContain(";;3,00;");
  });
});

describe("nova transferência", () => {
  it("reconhece o tipo da chave", () => {
    expect(detectarChave("123.456.789-09")).toBe("cpf");
    expect(detectarChave("11.222.333/0001-81")).toBe("cnpj");
    expect(detectarChave("financeiro@empresa.com.br")).toBe("email");
    expect(detectarChave("+5511987654321")).toBe("celular");
    expect(detectarChave("11987654321")).toBe("celular");
    expect(detectarChave("7d9f0c2e-3b1a-4c5d-9e8f-1a2b3c4d5e6f")).toBe("aleatoria");
    expect(detectarChave("11.222.333/0001-80")).toBeNull();
    expect(detectarChave("abc")).toBeNull();
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("11222333000181")).toBe(true);
  });

  it("mascara a chave antes de mostrar", () => {
    expect(mascararChave("123.456.789-09", "cpf")).toBe("***.456.789-**");
    expect(mascararChave("financeiro@empresa.com.br", "email")).toBe("fi***@empresa.com.br");
    expect(mascararChave("11987654321", "celular")).toBe("(**) *****-4321");
  });

  it("não deixa sair do passo sem os dados certos", () => {
    const r: Rascunho = { ...RASCUNHO_VAZIO };
    expect(erroDoPasso("destino", r, null)).toMatch(/chave Pix válida/);
    expect(erroDoPasso("destino", { ...r, chave: "11.222.333/0001-81" }, null)).toBeNull();
    expect(erroDoPasso("destino", { ...r, modo: "qrcode", copiaECola: "abc" }, null)).toMatch(/copia e cola/);
    expect(erroDoPasso("destino", { ...r, modo: "dados", dados: { banco: "00360305", agencia: "0001", conta: "12345-6", tipoConta: "corrente", documento: "123.456.789-09", nome: "Ana" } }, null)).toMatch(/Nome completo/);
    expect(erroDoPasso("destino", { ...r, modo: "dados", dados: { banco: "00360305", agencia: "0001", conta: "12345-6", tipoConta: "corrente", documento: "123.456.789-09", nome: "Ana Souza" } }, null)).toBeNull();
    expect(erroDoPasso("valor", { ...r, valor: 0 }, 100)).toMatch(/valor/);
    expect(erroDoPasso("valor", { ...r, valor: 150 }, 100)).toMatch(/saldo disponível/);
    expect(erroDoPasso("valor", { ...r, valor: 10.555 }, 100)).toMatch(/duas casas/);
    expect(erroDoPasso("valor", { ...r, valor: 99.9 }, 100)).toBeNull();
    expect(proximoPasso("destino")).toBe("valor");
    expect(proximoPasso("revisao")).toBe("feito");
    expect(passoAnterior("revisao")).toBe("valor");
  });

  it("lê o valor do copia e cola e decide a alçada", () => {
    const code = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865406150.005802BR5913LOJA EXEMPLO6009SAO PAULO62070503***6304ABCD";
    expect(valorDoCopiaECola(code)).toBe(150);
    expect(aprovacoesNecessarias(10_000, { a1: 50_000, a2: 200_000 })).toBe(0);
    expect(aprovacoesNecessarias(60_000, { a1: 50_000, a2: 200_000 })).toBe(1);
    expect(aprovacoesNecessarias(250_000, { a1: 50_000, a2: 200_000 })).toBe(2);
    expect(aprovacoesNecessarias(250_000, null)).toBe(0);
  });

  it("saque real pendente aparece como em análise, nunca como aguardando aprovação dupla", () => {
    expect(envioStatusDoSaque("pending")).toBe("processando");
    expect(envioStatusDoSaque("approved")).toBe("concluido");
    expect(envioStatusDoSaque("rejected")).toBe("falhou");
  });
});

describe("saque em lote", () => {
  const head = "subconta_id;tipo_destino;chave;ispb;agencia;conta;tipo_conta;documento;nome;valor;descricao;id_externo";
  const ctx = { subcontasAtivas: new Set(["sc_1", "sc_2"]) };

  it("o modelo para baixar passa na própria validação (sem conferir subconta)", () => {
    const r = lerLote(loteModeloCsv(), { subcontasAtivas: null });
    expect(r.ok).toBe(true);
    expect(r.linhas.every((l) => l.erros.length === 0)).toBe(true);
  });

  it("divide colunas com aspas e lê valores em reais", () => {
    expect(dividirLinha('a;"b;c";"d ""e"""')).toEqual(["a", "b;c", 'd "e"']);
    expect(lerValor("1.250,00")).toBe(1250);
    expect(lerValor("12,5")).toBe(12.5);
    expect(lerValor("10.555")).toBeNull();
    expect(lerValor("abc")).toBeNull();
  });

  it("aponta linha, coluna e motivo de cada erro", () => {
    const csv = [head,
      "sc_1;chave;financeiro@loja.com.br;;;;;11222333000181;Loja Ltda;1.000,00;;x1",
      "sc_9;chave;nada;;;;;12345678900;Al;0;;x1",
      "sc_2;dados_bancarios;;123;0001;12-3;corrente;12345678909;João Silva;50,00;;x2",
      "sc_2;pix;;;;;;12345678909;João Silva;50,00;;x3",
    ].join("\n");
    const r = lerLote(csv, ctx);
    expect(r.ok).toBe(true);
    const [l1, l2, l3, l4] = r.linhas;
    expect(l1!.erros).toEqual([]);
    expect(l2!.linha).toBe(3);
    expect(l2!.erros.map((e) => e.coluna)).toEqual(["subconta_id", "chave", "documento", "nome", "valor", "id_externo"]);
    expect(l3!.erros.map((e) => e.coluna)).toEqual(["ispb", "conta"]);
    expect(l4!.erros.map((e) => e.coluna)).toEqual(["tipo_destino"]);
    const res = resumoDoLote(r.linhas);
    expect(res).toMatchObject({ validas: 1, invalidas: 3, total: 1000 });
    expect(res.porSubconta).toEqual([{ subconta: "sc_1", qtd: 1, total: 1000 }]);
    expect(relatorioErrosCsv(r.linhas)).toContain("3;subconta_id;Subconta não existe ou não está ativa.");
  });

  it("recusa arquivo que não é o modelo", () => {
    expect(lerLote("", ctx).erroArquivo).toMatch(/vazio/);
    expect(lerLote("nome,valor\nx,1", ctx).erroArquivo).toMatch(/CSV com ;/);
    expect(lerLote("tipo_destino;valor;nome\nchave;1;x", ctx).erroArquivo).toMatch(/Faltam colunas/);
    expect(lerLote(head, ctx, 6 * 1024 * 1024).erroArquivo).toMatch(/5 MB/);
  });
});

describe("liquidação e cobranças", () => {
  const hoje = new Date("2026-12-20T15:00:00-03:00");
  const item = (p: Partial<AgendaItem>): AgendaItem => ({ id: "i", data: "2026-12-21T09:00:00Z", valor: 100, motivo: "reserva", status: "prevista", subconta: null, origem: "x", ...p });

  it("agrupa por dia e soma hoje, 7 e 30 dias, retido e sem data", () => {
    const itens = [
      item({ id: "a", data: "2026-12-20T09:00:00Z", valor: 10 }),
      item({ id: "b", data: "2026-12-21T09:00:00Z", valor: 20 }),
      item({ id: "c", data: "2026-12-21T12:00:00Z", valor: 5.5 }),
      item({ id: "d", data: "2027-01-10T09:00:00Z", valor: 40 }),
      item({ id: "e", data: "2027-03-01T09:00:00Z", valor: 1000 }),
      item({ id: "f", data: null, valor: 7 }),
      item({ id: "g", data: null, valor: 300, status: "retida" }),
      item({ id: "h", data: "2026-12-18T09:00:00Z", valor: 999, status: "liberada" }),
    ];
    expect(totaisAgenda(itens, hoje)).toEqual({ hoje: 10, d7: 35.5, d30: 75.5, retido: 300, semData: 7 });
    const dias = agendaPorDia(itens);
    expect(dias.map((d) => d.dia)).toEqual(["2026-12-20", "2026-12-21", "2027-01-10", "2027-03-01", null]);
    expect(dias[1]).toMatchObject({ total: 25.5 });
    expect(dias.at(-1)!.itens.map((i) => i.id)).toEqual(["f", "g"]);
  });

  it("resume cobranças e calcula o que ainda dá para devolver", () => {
    const c = (status: Cobranca["status"], valor = 100, devolvido = 0) => ({ status, valor, devolvido }) as Cobranca;
    expect(resumoCobrancas([c("paga"), c("ativa"), c("expirada"), c("devolvida_parcial", 50, 10)])).toEqual({ criadas: 4, pagas: 2, conversao: 50, recebido: 150 });
    expect(resumoCobrancas([]).conversao).toBeNull();
    expect(devolvivel(c("devolvida_parcial", 50, 10))).toBe(40);
    expect(devolvivel(c("ativa"))).toBe(0);
  });
});

describe("gráfico Fluxo Pix", () => {
  const ys = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((_, i) => i % 2 === 1);

  it("a curva nunca passa do maior nem do menor ponto (sem vale abaixo de zero)", () => {
    const pts: Array<[number, number]> = [[0, 200], [10, 200], [20, 20], [30, 200], [40, 200], [50, 200]];
    const all = ys(curve(pts));
    expect(Math.min(...all)).toBeGreaterThanOrEqual(20 - 1e-6);
    expect(Math.max(...all)).toBeLessThanOrEqual(200 + 1e-6);
  });

  it("poucos pontos com valor viram barras", () => {
    const p = (vals: number[]) => vals.map((v) => ({ in: v, out: 0 }));
    expect(preferBars(p([0, 0, 0, 500, 0, 0, 0]))).toBe(true);
    expect(preferBars(p([1, 2, 3, 4, 5, 6, 7]))).toBe(false);
    expect(preferBars(p([0, 0, 0, 0]))).toBe(false);
    expect(preferBars(p(Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? 10 : 0))))).toBe(true);
  });
});

describe("extrato pelo razão da Sub", () => {
  it("traduz cada tipo do razão, centavos em reais e a conferência do dia", async () => {
    const { lancamentoDoSubRazao, tipoDoSubRazao, concDoDia } = await import("@/features/sub/extratoModel");
    const row = { id: "l1", at: "2026-12-28T15:00:00Z", kind: "pix_recebido", amount_cents: 19700, description: null, e2e_id: "E1", ref_type: "cobranca", ref_id: "c1",
      subaccount_id: null, subconta_nome: null, saldo_apos: 50000, contraparte: { nome: "Maria Souza", doc: "***.456.789-**", externo: "pedido-1" } };
    const l = lancamentoDoSubRazao(row, concDoDia("ok"));
    expect(l).toMatchObject({ tipo: "pix_in", valor: 197, saldoApos: 500, e2e: "E1", externo: "pedido-1", conciliacao: "ok", contraparte: { nome: "Maria Souza" } });
    expect(tipoDoSubRazao("envio_reservado", -100)).toBe("pix_out");
    expect(tipoDoSubRazao("liquidacao", -100)).toBe("ajuste");
    expect(tipoDoSubRazao("liquidacao", 100)).toBe("liberacao");
    expect(tipoDoSubRazao("bloqueio_med", -100)).toBe("med_bloqueio");
    expect(tipoDoSubRazao("transferencia_interna", -1)).toBe("interna_out");
    expect(lancamentoDoSubRazao({ ...row, kind: "envio_estornado", ref_type: "envio", contraparte: { chave: "cl***@x.com" } }).descricao).toBe("Envio não feito, valor de volta");
    expect(concDoDia("com_pendencias")).toBe("wait");
    expect(concDoDia("divergente")).toBe("diff");
    expect(concDoDia("sem_parceira")).toBeNull();
  });
});
