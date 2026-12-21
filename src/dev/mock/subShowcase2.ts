/**
 * Dados de exemplo das telas de operação da CoinPag Sub (modo vitrine, VITE_MOCK=1): subcontas, split, MED,
 * relatórios, logs da API, taxas e limites, equipe e configurações. Só é carregado por
 * `src/features/sub/ops/useOpsShowcase.ts` com o vitrine ligado; nunca vai para produção.
 * Tudo inventado (nomes, documentos, e-mails @exemplo.com, IPs de documentação, valores). Os números batem com
 * os da Visão geral (`subShowcase.ts`): 214 subcontas, 3 MEDs abertas com R$ 18.420,00 bloqueados, limite diário
 * de R$ 5 milhões. Volume e cobranças de 30 dias das subcontas somam as entradas dos 30 dias de `subWorld.ts` (as mesmas
 * do gráfico dos Relatórios e da Visão geral), e o saldo somado delas é a parte do saldo da conta que é das subcontas.
 */
import { SUB_SHOWCASE } from "./subShowcase";
import { ANCHOR, dayAgg, spDay as worldDay, sumDays } from "./subWorld";
import type {
  ApiLog, MedCase, ReportJob, SplitExecution, SplitRule, SubOpsShowcase, Subconta, SubcontaStatus, KycState, TeamMember,
} from "@/features/sub/ops/opsTypes";

/* gerador com semente fixa: os dados são sempre os mesmos */
let seed = 20261220;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;
const between = (a: number, b: number) => a + rnd() * (b - a);
const round2 = (n: number) => Math.round(n * 100) / 100;

const now = new Date();
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
const hoursAgo = (h: number) => minsAgo(h * 60);
const daysAgo = (d: number, hour = 10, min = 0) => { const x = new Date(now); x.setDate(x.getDate() - d); x.setHours(hour, min, 0, 0); return x.toISOString(); };
const inHours = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

/* ---------------- Subcontas ---------------- */
const FIRST = ["Loja", "Studio", "Casa", "Mercado", "Ateliê", "Empório", "Clube", "Oficina", "Boutique", "Armazém", "Espaço", "Rede", "Grupo", "Instituto", "Café", "Editora"];
const SECOND = ["Aurora", "Vento", "Brava", "Ipê", "Maré", "Sereno", "Cobalto", "Jabuti", "Lume", "Quintal", "Farol", "Trilha", "Âncora", "Pitanga", "Granito", "Alecrim", "Bambu", "Cerrado", "Orvalho", "Tucano", "Siena", "Avelã", "Coral", "Lavanda", "Ébano", "Juá", "Rosa-dos-Ventos", "Garoa"];
const PEOPLE = ["Marina Lopes", "Caio Ferraz", "Beatriz Nunes", "Rafael Prado", "Lívia Campos", "Diego Martins", "Helena Rocha", "Tiago Moura", "Paula Viana", "Otávio Leal", "Sofia Arantes", "Bruno Sales", "Clara Bastos", "Igor Paiva", "Renata Lins", "Vitor Seixas"];
const FIXED: Record<number, string> = { 142: "Loja Aurora", 87: "Mercado Ipê", 211: "Studio Vento", 19: "Casa Brava" };
const BLOCK_REASONS = ["Volume fora do perfil declarado", "Pedido do próprio seller", "Documento vencido", "Três MEDs em 30 dias"];
const MOVE_IN = ["Pix recebido, cobrança", "Pix recebido, cobrança", "Split recebido", "Pix recebido, cobrança"];
const MOVE_OUT = ["Pix enviado, repasse ao seller", "Tarifa Pix", "Devolução ao pagador", "Transferência para a conta principal"];

const digits = (n: number) => Array.from({ length: n }, () => Math.floor(rnd() * 10)).join("");
const maskCpf = () => `***.${digits(3)}.${digits(3)}-**`;
const maskCnpj = () => `${digits(2)}.${digits(3)}.***/0001-**`;
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

function statusFor(i: number): SubcontaStatus {
  if ([142, 87, 211, 19].includes(i)) return "ativa";
  if (i % 31 === 0) return "bloqueada";
  if (i % 17 === 0 || i === 213 || i === 209) return "analise";
  if (i % 71 === 0) return "encerrada";
  return "ativa";
}

const subcontas: Subconta[] = Array.from({ length: 214 }, (_, k) => {
  const i = 214 - k; // a mais nova primeiro
  const id = `sc_${String(i).padStart(4, "0")}`;
  const pj = FIXED[i] ? true : rnd() > 0.38;
  const name = FIXED[i] ?? (pj ? `${pick(FIRST)} ${pick(SECOND)}` : pick(PEOPLE));
  const status = statusFor(i);
  const big = FIXED[i] ? 4 : 1;
  const vol = status === "analise" ? round2(between(0, 2_000)) : status === "encerrada" ? 0 : round2(between(1_800, 160_000) * big * (rnd() > 0.85 ? 3 : 1));
  const kyc: KycState = status === "analise" ? (rnd() > 0.5 ? "pendente" : "basico") : vol > 50_000 ? "aprovado" : "basico";
  const kycPending = status === "analise" ? (kyc === "pendente" ? ["Documento com foto", "Selfie"] : ["Selfie"]) : vol > 50_000 && kyc !== "aprovado" ? ["Selfie"] : [];
  const balance = status === "encerrada" ? 0 : round2(vol * between(0.02, 0.12));
  const blocked = status === "bloqueada" ? round2(balance * 0.6) : i === 142 ? 9_870 : i === 211 ? 4_400 : i === 87 ? 4_150 : 0;
  const created = daysAgo(Math.round((214 - i) * 1.6 + 3), 9 + (i % 9), (i * 7) % 60);
  const moves = status === "analise" || status === "encerrada" ? [] : Array.from({ length: 7 }, (_, m) => {
    const dir = rnd() > 0.38 ? "in" as const : "out" as const;
    return {
      id: `${id}-m${m}`, at: minsAgo(18 + m * between(40, 400)), dir,
      desc: dir === "in" ? pick(MOVE_IN) : pick(MOVE_OUT),
      amount: dir === "in" ? round2(between(19.9, 2_400)) : -round2(between(4, 9_000)),
      status: m === 1 && i % 5 === 0 ? "run" as const : "ok" as const,
    };
  });
  const block = status === "bloqueada"
    ? { scope: (i % 2 ? "tudo" : "envios") as "tudo" | "envios", reason: pick(BLOCK_REASONS), by: (i % 3 === 0 ? "coinpag" : "voce") as "coinpag" | "voce", at: daysAgo(i % 9 + 1, 15) }
    : undefined;
  return {
    id, name, kind: pj ? "pj" : "pf", doc: pj ? maskCnpj() : maskCpf(), externalId: `seller-${1000 + i * 3}`,
    email: `${slug(name).slice(0, 14)}@exemplo.com`, status, block, kyc, kycPending,
    balance, toSettle: status === "ativa" ? round2(vol * between(0.01, 0.05)) : 0, blocked,
    volume30d: vol, count30d: Math.round(vol / between(60, 220)), createdAt: created,
    pixKey: pj ? `${digits(2)}.${digits(3)}.***/0001-**` : `${slug(name).slice(0, 5)}***@exemplo.com`,
    limits: { perTx: FIXED[i] ? 50_000 : 20_000, daily: FIXED[i] ? 500_000 : 100_000, nightly: FIXED[i] ? 50_000 : 10_000 },
    splitRule: FIXED[i] || i % 4 === 0 ? (i % 8 === 0 ? "sr_02" : "sr_01") : null,
    medOpen: i === 142 ? 1 : i === 211 ? 1 : i === 87 ? 1 : 0,
    moves,
    history: [
      { at: created, label: "Subconta criada pela API", tone: "neutral" as const },
      ...(status !== "analise" ? [{ at: new Date(new Date(created).getTime() + 3 * 3_600_000).toISOString(), label: "KYC básico aprovado, subconta ativa", tone: "ok" as const }] : [{ at: created, label: "Esperando documentos do seller", tone: "warn" as const }]),
      ...(block ? [{ at: block.at, label: `Bloqueada (${block.scope === "tudo" ? "tudo" : "só envios"}): ${block.reason}`, tone: "bad" as const }] : []),
    ],
  };
});

// Escala: o volume de 30 dias das subcontas soma as entradas Pix dos últimos 30 dias da conta (subWorld), as
// cobranças pagas também, e o saldo somado é o saldo da conta menos a parte que fica na conta principal.
{
  const in30 = sumDays(0, 29, (d) => d.in), cnt30 = sumDays(0, 29, (d) => d.inCnt);
  const volSum = subcontas.reduce((a, x) => a + x.volume30d, 0);
  const cntSum = subcontas.reduce((a, x) => a + x.count30d, 0);
  const balSum = subcontas.reduce((a, x) => a + x.balance, 0);
  const principal = 116_384.27;
  const fv = in30 / volSum, fc = cnt30 / cntSum, fb = (ANCHOR.balance - principal) / balSum;
  for (const x of subcontas) {
    x.volume30d = round2(x.volume30d * fv); x.count30d = Math.round(x.count30d * fc);
    x.balance = round2(x.balance * fb); x.toSettle = round2(x.toSettle * fb);
    // MED aberta continua com o valor da infração; bloqueio de subconta bloqueada acompanha o saldo.
    if (x.status === "bloqueada") x.blocked = round2(x.balance * 0.6);
  }
  // Arredondamentos: a diferença vai para a maior subconta, para os totais baterem no centavo.
  const top = [...subcontas].sort((a, b) => b.volume30d - a.volume30d)[0]!;
  top.volume30d = round2(top.volume30d + in30 - subcontas.reduce((a, x) => a + x.volume30d, 0));
  top.count30d += cnt30 - subcontas.reduce((a, x) => a + x.count30d, 0);
  top.balance = round2(top.balance + (ANCHOR.balance - principal) - subcontas.reduce((a, x) => a + x.balance, 0));
}

/* ---------------- Split ---------------- */
const rules: SplitRule[] = [
  { id: "sr_01", name: "Seller + taxa da gateway", revision: 3, status: "ativa", payer: "dono", uses: 18_204, createdAt: daysAgo(120), updatedAt: daysAgo(12),
    destinations: [{ target: "seller", label: "Seller da cobrança", mode: "pct", value: 95.5, owner: true }, { target: "principal", label: "Conta principal (sua taxa)", mode: "pct", value: 4.5 }] },
  { id: "sr_02", name: "Seller, coprodutor e gateway", revision: 1, status: "ativa", payer: "rateado", uses: 2_311, createdAt: daysAgo(64), updatedAt: daysAgo(64),
    destinations: [{ target: "seller", label: "Seller da cobrança", mode: "pct", value: 65, owner: true }, { target: "sc_0087", label: "Mercado Ipê (coprodutor)", mode: "pct", value: 30 }, { target: "principal", label: "Conta principal (sua taxa)", mode: "pct", value: 5 }] },
  { id: "sr_03", name: "Taxa fixa por pedido", revision: 2, status: "ativa", payer: "principal", uses: 954, createdAt: daysAgo(40), updatedAt: daysAgo(5),
    destinations: [{ target: "principal", label: "Conta principal (sua taxa)", mode: "fixed", value: 2.49 }, { target: "seller", label: "Seller da cobrança", mode: "pct", value: 100, owner: true }] },
  { id: "sr_04", name: "Campanha de dezembro", revision: 1, status: "pausada", payer: "dono", uses: 0, createdAt: daysAgo(3), updatedAt: daysAgo(3),
    destinations: [{ target: "seller", label: "Seller da cobrança", mode: "pct", value: 97, owner: true }, { target: "principal", label: "Conta principal (sua taxa)", mode: "pct", value: 3 }] },
];
const execNames = ["Loja Aurora", "Studio Vento", "Casa Brava", "Mercado Ipê", "Clube Lume", "Ateliê Maré", "Empório Farol"];
const executions: SplitExecution[] = Array.from({ length: 24 }, (_, k) => {
  const rule = k % 5 === 1 ? rules[1]! : k % 7 === 2 ? rules[2]! : rules[0]!;
  const amount = round2(between(29.9, 1_890));
  const fee = round2(amount * 0.0099 + 0.1);
  const net = amount - fee;
  const who = execNames[k % execNames.length]!;
  let parts: Array<{ label: string; amount: number }>;
  if (rule.id === "sr_02") parts = [{ label: who, amount: round2(amount * 0.65 - fee / 3) }, { label: "Mercado Ipê", amount: round2(amount * 0.3 - fee / 3) }, { label: "Conta principal", amount: round2(amount * 0.05 - fee / 3) }];
  else if (rule.id === "sr_03") parts = [{ label: "Conta principal", amount: round2(2.49 - fee) }, { label: who, amount: round2(amount - 2.49) }];
  else parts = [{ label: who, amount: round2(net - amount * 0.045) }, { label: "Conta principal", amount: round2(amount * 0.045) }];
  return { id: `sx_${9000 - k}`, at: minsAgo(3 + k * 37), chargeId: `cob_01J${digits(6)}`, ruleId: rule.id, ruleName: rule.name, revision: rule.revision, amount, fee, parts, status: k === 4 ? "run" : "ok" };
});

/* ---------------- MED ---------------- */
const medCases: MedCase[] = [
  { id: "med_01JF8Q2K", e2e: "E18236120202612190412s0141F9", txid: "7f3c0a9be1d24c0f", chargeId: "cob_01JF7Z1", subconta: { id: "sc_0142", name: "Loja Aurora" }, payer: "***.482.115-**", amount: 9_870, blocked: 9_870,
    reason: "Golpe, o pagador diz que foi enganado em uma venda pelas redes sociais", status: "aberta", openedAt: hoursAgo(38), subDeadline: inHours(15), partnerDeadline: inHours(63), paidAt: daysAgo(6, 21, 14),
    timeline: [{ at: daysAgo(6, 21, 14), label: "Pix recebido", tone: "ok" }, { at: hoursAgo(38), label: "Infração aberta pelo banco do pagador", tone: "bad" }, { at: hoursAgo(38), label: "R$ 9.870,00 bloqueados na subconta", tone: "warn" }],
    defense: null, decision: null },
  { id: "med_01JF9A7M", e2e: "E00360305202612181938s07C2", txid: "b81d22e0c3a74f19", chargeId: "cob_01JF6X8", subconta: { id: "sc_0211", name: "Studio Vento" }, payer: "***.090.776-**", amount: 4_400, blocked: 4_400,
    reason: "Produto não entregue", status: "aberta", openedAt: hoursAgo(20), subDeadline: inHours(40), partnerDeadline: inHours(88), paidAt: daysAgo(9, 14, 2),
    timeline: [{ at: daysAgo(9, 14, 2), label: "Pix recebido", tone: "ok" }, { at: hoursAgo(20), label: "Infração aberta pelo banco do pagador", tone: "bad" }, { at: hoursAgo(20), label: "R$ 4.400,00 bloqueados na subconta", tone: "warn" }],
    defense: null, decision: null },
  { id: "med_01JFAC3T", e2e: "E60701190202612170855s0A15", txid: "c9e4a1f07d2b4e88", chargeId: "cob_01JF5R2", subconta: { id: "sc_0087", name: "Mercado Ipê" }, payer: "***.317.904-**", amount: 4_150, blocked: 4_150,
    reason: "Pagamento feito sob coação", status: "defesa", openedAt: hoursAgo(70), subDeadline: inHours(98), partnerDeadline: inHours(146), paidAt: daysAgo(12, 8, 55),
    timeline: [{ at: daysAgo(12, 8, 55), label: "Pix recebido", tone: "ok" }, { at: hoursAgo(70), label: "Infração aberta pelo banco do pagador", tone: "bad" }, { at: hoursAgo(70), label: "R$ 4.150,00 bloqueados na subconta", tone: "warn" }, { at: hoursAgo(26), label: "Defesa enviada por Ana Ribeiro", tone: "run" }],
    defense: { text: "Pedido 88231 entregue no endereço do comprador em 15/12 (rastreio BR882310045BR, assinado pelo próprio). Conversa no WhatsApp em anexo mostra o comprador confirmando o recebimento e elogiando o produto.", files: [{ name: "comprovante-entrega.pdf", size: 412_000 }, { name: "conversa-whatsapp.png", size: 1_820_000 }], at: hoursAgo(26), by: "Ana Ribeiro" },
    decision: null },
  ...Array.from({ length: 9 }, (_, k): MedCase => {
    const won = k % 3 !== 0; const cancelled = k === 7;
    const amount = round2(between(80, 6_200)); const opened = daysAgo(14 + k * 6, 11);
    const name = execNames[(k + 2) % execNames.length]!;
    return {
      id: `med_01JE${String(k).padStart(2, "0")}X${digits(2)}`, e2e: `E1823612020261${digits(3)}s0${digits(4)}`, txid: digits(16), chargeId: `cob_01JE${digits(4)}`,
      subconta: { id: `sc_0${100 + k * 9}`, name }, payer: `***.${digits(3)}.${digits(3)}-**`, amount, blocked: 0,
      reason: pick(["Golpe", "Produto não entregue", "Pagamento por engano", "Conta invadida"]),
      status: cancelled ? "cancelada" : won ? "rejeitada" : "aceita", openedAt: opened, subDeadline: null, partnerDeadline: null, paidAt: daysAgo(20 + k * 6),
      timeline: [{ at: opened, label: "Infração aberta", tone: "bad" }, { at: daysAgo(13 + k * 6, 16), label: "Defesa enviada", tone: "run" }, { at: daysAgo(9 + k * 6, 10), label: cancelled ? "Cancelada pela instituição" : won ? "Decidida a seu favor, valor liberado" : `Aceita, ${amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} devolvidos`, tone: won || cancelled ? "ok" : "bad" }],
      defense: { text: "Comprovante de entrega e conversa com o comprador.", files: [{ name: "comprovante.pdf", size: 250_000 }], at: daysAgo(13 + k * 6, 16), by: k % 2 ? "Ana Ribeiro" : "Pedro Lima" },
      decision: { at: daysAgo(9 + k * 6, 10), label: cancelled ? "Cancelada" : won ? "Rejeitada (a seu favor)" : "Aceita (devolvido)", refunded: won || cancelled ? 0 : amount },
    };
  }),
];

/* ---------------- Relatórios ---------------- */
// Linhas dos arquivos prontos: as mesmas contas do Extrato (um Pix por linha, tarifas por hora, MED por infração).
const extratoLines = (k0: number, k1: number) => Math.round(sumDays(k0, k1, (d) => d.inCnt + d.outCnt + d.feeLines.length + d.medLines.length));
const aurora = () => subcontas.find((x) => x.id === "sc_0142")?.count30d ?? 0;
const jobs: ReportJob[] = [
  { id: "rp_118", kind: "extrato", format: "ofx", from: daysAgo(30, 0), to: daysAgo(1, 23, 59), scope: "Conta principal", status: "pronto", requestedAt: hoursAgo(2), by: "Ana Ribeiro", size: 0, rows: 0, expiresAt: inHours(166) },
  { id: "rp_117", kind: "med", format: "csv", from: daysAgo(90, 0), to: daysAgo(1, 23, 59), scope: "Todas as subcontas", status: "pronto", requestedAt: hoursAgo(26), by: "Pedro Lima", size: 38_000, rows: 41, expiresAt: inHours(142) },
  { id: "rp_116", kind: "subcontas", format: "pdf", from: daysAgo(0, 0), to: daysAgo(0, 0), scope: "Todas as subcontas", status: "falhou", requestedAt: hoursAgo(30), by: "Ana Ribeiro", size: null, rows: null, expiresAt: null },
  { id: "rp_115", kind: "tarifas", format: "csv", from: daysAgo(60, 0), to: daysAgo(31, 23, 59), scope: "Conta principal", status: "pronto", requestedAt: daysAgo(4, 9), by: "Juliana Costa", size: 0, rows: 0, expiresAt: inHours(70) },
  { id: "rp_114", kind: "cobrancas", format: "csv", from: daysAgo(30, 0), to: daysAgo(1, 23, 59), scope: "Loja Aurora", status: "expirado", requestedAt: daysAgo(9, 16), by: "Pedro Lima", size: 0, rows: 0, expiresAt: daysAgo(2, 16) },
];
{
  // Tamanho de cada arquivo pelo número de linhas (≈ 80 bytes por linha no OFX/CSV).
  const set = (id: string, rows: number, bytes: number) => { const j = jobs.find((x) => x.id === id)!; j.rows = rows; j.size = Math.round(rows * bytes); };
  set("rp_118", extratoLines(1, 30), 78);
  set("rp_115", 30 * 24, 72);
  set("rp_114", aurora(), 86);
}
/** Dia do calendário de São Paulo ("2026-12-20"): `toISOString` dava o dia seguinte depois das 21 h. */
const spDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
// Volume por dia: as entradas e saídas Pix de cada dia (subWorld), as mesmas do Extrato e da Visão geral.
const daily = Array.from({ length: 30 }, (_, i) => { const d = dayAgg(29 - i); return { day: worldDay(d.start), in: d.in, out: d.out, inCnt: d.inCnt, fee: d.fee }; });
const bySub = [...subcontas].sort((a, b) => b.volume30d - a.volume30d).slice(0, 8).map((s) => ({ id: s.id, name: s.name, volume: s.volume30d }));

/* ---------------- Logs da API ---------------- */
const ROUTES: Array<{ m: ApiLog["method"]; r: string; ok: number; w: number }> = [
  { m: "POST", r: "/v1/pix/cobrancas", ok: 201, w: 34 },
  { m: "GET", r: "/v1/pix/cobrancas/{id}", ok: 200, w: 22 },
  { m: "POST", r: "/v1/pix/envios", ok: 202, w: 12 },
  { m: "GET", r: "/v1/saldo", ok: 200, w: 9 },
  { m: "POST", r: "/v1/subcontas", ok: 201, w: 4 },
  { m: "GET", r: "/v1/extrato", ok: 200, w: 6 },
  { m: "POST", r: "/v1/pix/recebidos/{e2e}/devolucoes", ok: 201, w: 3 },
  { m: "GET", r: "/v1/med/infracoes", ok: 200, w: 3 },
  { m: "POST", r: "/oauth/token", ok: 200, w: 7 },
];
const ERRORS: Array<{ status: number; code: string; msg: string }> = [
  { status: 400, code: "valor_invalido", msg: "O valor precisa ser um inteiro em centavos, maior que zero." },
  { status: 401, code: "token_expirado", msg: "O token de acesso expirou. Peça um novo em /oauth/token." },
  { status: 403, code: "ip_nao_liberado", msg: "O IP de origem não está na lista de IPs liberados desta credencial." },
  { status: 409, code: "idempotencia_conflito", msg: "Esta chave de idempotência já foi usada com outro corpo." },
  { status: 422, code: "saldo_insuficiente", msg: "Saldo disponível insuficiente para este envio." },
  { status: 429, code: "limite_de_chamadas", msg: "Muitas chamadas. Tente de novo em 12 segundos." },
  { status: 502, code: "parceira_indisponivel", msg: "A instituição parceira não respondeu a tempo." },
];
const KEYS = [{ name: "Servidor de produção", prefix: "pk_live_8f3a41c7b92ed605", env: "producao" as const }, { name: "Worker de saques", prefix: "pk_live_c21d07aa5e44b318", env: "producao" as const }, { name: "Homologação", prefix: "pk_live_05be83f1a7c29d64", env: "teste" as const }];
const IPS = ["203.0.113.24", "203.0.113.25", "198.51.100.7", "192.0.2.140"];
const totalW = ROUTES.reduce((s, r) => s + r.w, 0);
const pickRoute = () => { let x = rnd() * totalW; for (const r of ROUTES) { x -= r.w; if (x <= 0) return r; } return ROUTES[0]!; };
const logs: ApiLog[] = Array.from({ length: 140 }, (_, k) => {
  const route = pickRoute();
  const key = k % 9 === 4 ? KEYS[2]! : k % 4 === 1 ? KEYS[1]! : KEYS[0]!;
  const err = rnd() < 0.11 ? pick(ERRORS) : null;
  const status = err ? err.status : route.ok;
  const reqId = `req_01JF${digits(4)}${"ABCDEFGHJK"[k % 10]}${digits(5)}`;
  const writes = route.m !== "GET";
  const cents = Math.round(between(19.9, 2_400) * 100);
  const request = route.r === "/v1/pix/cobrancas" ? { valor: cents, expiracao: 3600, subconta_id: "sc_0142", devedor: { nome: "João Pereira da Silva", cpf: "12345678909" }, id_externo: `pedido-${digits(5)}` }
    : route.r === "/v1/pix/envios" ? { valor: cents * 4, chave: "joao.pereira@exemplo.com", tipo_chave: "email", subconta_id: "sc_0211", id_externo: `saque-${digits(5)}` }
    : route.r === "/v1/subcontas" ? { tipo_pessoa: "fisica", nome: "Marina Lopes", documento: "98765432100", email: "marina@exemplo.com", telefone: "+5544999990000", id_externo: `seller-${digits(3)}` }
    : route.r === "/oauth/token" ? { grant_type: "client_credentials", client_id: `${key.prefix}…`, client_secret: "cs_secret_8f2d0c9a77b14e3f" }
    : null;
  const response = err ? { erro: { codigo: err.code, mensagem: err.msg, request_id: reqId } }
    : route.r === "/v1/pix/cobrancas" ? { id: `cob_01JF${digits(6)}`, status: "ativa", valor: cents, txid: digits(16), pix_copia_e_cola: "00020101021226…6304A1B2", devedor: { nome: "João Pereira da Silva", cpf: "12345678909" } }
    : route.r === "/v1/saldo" ? { disponivel: 128_453_042, a_liquidar: 31_290_815, bloqueado_med: 1_842_000 }
    : route.r === "/oauth/token" ? { access_token: "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjc19saXZl…", token_type: "Bearer", expires_in: 3600 }
    : route.r === "/v1/pix/envios" ? { id: `env_01JF${digits(6)}`, status: "em_processamento", valor: cents * 4, e2e_id: null }
    : { dados: [], proxima_pagina: null };
  return {
    id: `log_${k}`, at: minsAgo(k * between(0.4, 4.2) + 0.2), method: route.m, route: route.r, status,
    latency: Math.round(err?.status === 502 ? between(8_000, 10_000) : between(38, route.m === "POST" ? 420 : 160)),
    ip: k % 13 === 6 && err?.status === 403 ? "45.160.12.9" : IPS[k % IPS.length]!, key: { name: key.name, prefix: key.prefix }, env: key.env, requestId: reqId,
    idempotencyKey: writes && route.r !== "/oauth/token" ? `idem-${digits(8)}` : null, errorCode: err?.code ?? null,
    headers: { "content-type": "application/json", authorization: "Bearer eyJhbGciOiJSUzI1NiIs…", "x-coinpag-signature": "t=1766271000,v1=9b1f0c…", "user-agent": "gateway-exemplo/3.4 (node 22)", ...(writes ? { "idempotency-key": `idem-${digits(8)}` } : {}) },
    request, response,
  };
}).sort((a, b) => b.at.localeCompare(a.at));

/* ---------------- Equipe ---------------- */
const members: TeamMember[] = [
  { id: "tm1", name: "Ana Ribeiro", email: "ana@gatewayexemplo.com.br", role: "admin", owner: true, approvalLimit: null, twoFactor: true, lastAccess: minsAgo(2), status: "ativo" },
  { id: "tm2", name: "Pedro Lima", email: "pedro@gatewayexemplo.com.br", role: "financeiro", approvalLimit: 50_000, twoFactor: true, lastAccess: hoursAgo(3), status: "ativo" },
  { id: "tm3", name: "Juliana Costa", email: "juliana@gatewayexemplo.com.br", role: "financeiro", approvalLimit: 250_000, twoFactor: true, lastAccess: hoursAgo(20), status: "ativo" },
  { id: "tm4", name: "Rodrigo Alves", email: "rodrigo@gatewayexemplo.com.br", role: "dev", approvalLimit: null, twoFactor: true, lastAccess: minsAgo(48), status: "ativo" },
  { id: "tm5", name: "Camila Torres", email: "camila@gatewayexemplo.com.br", role: "operador", approvalLimit: 5_000, twoFactor: false, lastAccess: daysAgo(2, 17), status: "ativo" },
  { id: "tm6", name: "Fernando Dias", email: "fernando@gatewayexemplo.com.br", role: "leitura", approvalLimit: null, twoFactor: true, lastAccess: daysAgo(41, 9), status: "desativado" },
  { id: "tm7", name: "", email: "contabilidade@escritorioexemplo.com.br", role: "leitura", approvalLimit: null, twoFactor: false, lastAccess: null, status: "convidado", invitedAt: hoursAgo(20), expiresAt: inHours(52) },
  { id: "tm8", name: "", email: "lucas.suporte@gatewayexemplo.com.br", role: "operador", approvalLimit: 2_000, twoFactor: false, lastAccess: null, status: "convidado", invitedAt: hoursAgo(70), expiresAt: inHours(2) },
];

export const SUB_OPS_SHOWCASE: SubOpsShowcase = {
  subcontas,
  companyLimits: { perTx: 200_000, daily: 5_000_000, nightly: 1_000_000 },
  split: { rules, executions, fee: { pct: 0.99, fixed: 0.1 } },
  med: { cases: medCases, rate30d: 0.08, rateLimit: 0.5 },
  reports: { jobs, daily, bySub },
  logs,
  fees: [
    { id: "pix_in", label: "Pix recebido", note: "Por cobrança paga", pct: 0.99, fixed: 0.1, min: 0.2, max: 9.9 },
    { id: "pix_out", label: "Pix enviado", note: "Por envio concluído", pct: null, fixed: 0.49 },
    { id: "refund", label: "Devolução", note: "Por devolução ao pagador", pct: null, fixed: 0.49 },
    { id: "med", label: "MED recebida", note: "Por infração aberta contra a conta", pct: null, fixed: 15 },
    { id: "withdraw", label: "Saque para a conta da empresa", note: "Por saque", pct: null, fixed: 3.5 },
    { id: "internal", label: "Transferência entre subcontas", note: "Sem Pix, dentro da conta", pct: null, fixed: 0 },
  ],
  limits: [
    { id: "per_charge", label: "Valor máximo por cobrança", note: "Vale para cada QR Code", used: null, limit: 50_000, resets: "—" },
    { id: "per_tx", label: "Envio por transação", note: "Cada Pix enviado", used: null, limit: 500_000, resets: "—" },
    { id: "daily", label: "Envios por dia", note: "Soma dos Pix enviados hoje", used: ANCHOR.out.amount, limit: 5_000_000, resets: "00:00" },
    { id: "nightly", label: "Envios no horário noturno", note: "Das 20h às 6h", used: 186_420.5, limit: 1_000_000, resets: "20:00" },
    { id: "monthly", label: "Envios no mês", note: "Soma do mês corrente", used: sumDays(0, now.getDate() - 1, (d) => d.out), limit: 120_000_000, resets: "1º de janeiro" },
    { id: "count", label: "Quantidade de envios por dia", note: "Pix enviados hoje", used: ANCHOR.out.count, limit: 20_000, resets: "00:00", unit: "count" },
  ],
  limitRequests: [
    { id: "lr_3", limitId: "daily", label: "Envios por dia", from: 3_000_000, to: 5_000_000, reason: "Black Friday e fim de ano", status: "aprovado", at: daysAgo(28, 11) },
    { id: "lr_4", limitId: "nightly", label: "Envios no horário noturno", from: 1_000_000, to: 2_000_000, reason: "Sellers de delivery vendem à noite", status: "analise", at: hoursAgo(5) },
  ],
  team: { members, rule: { one: 50_000, two: 200_000 } },
  settings: {
    company: { legalName: "Gateway Exemplo Ltda", tradeName: "Gateway Exemplo", cnpj: "34.482.913/0001-20", email: "financeiro@gatewayexemplo.com.br", phone: "(41) 3000-0000", address: "Avenida das Indústrias, 1200, Centro Empresarial, Curitiba, PR", since: daysAgo(214), kyb: "Aprovado" },
    notify: [
      { id: "med", label: "MED aberta ou perto do prazo", desc: "Na abertura e 48 h e 12 h antes do prazo", email: true, webhook: true, event: "med.aberta" },
      { id: "out_ok", label: "Envio aprovado ou recusado", desc: "Cada Pix enviado que muda de situação", email: false, webhook: true, event: "envio.atualizado" },
      { id: "lote", label: "Lote esperando aprovação", desc: "Quando alguém monta um lote", email: true, webhook: false, event: null },
      { id: "webhook_fail", label: "Webhook falhando", desc: "Depois de 10 falhas seguidas no mesmo endereço", email: true, webhook: false, event: null },
      { id: "limit", label: "Limite perto do fim", desc: "Ao passar de 80% de um limite diário", email: true, webhook: true, event: "limite.proximo" },
      { id: "key", label: "Chave de API vencendo", desc: "14 dias e 2 dias antes de vencer", email: true, webhook: false, event: null },
      { id: "subconta", label: "Subconta mudou de situação", desc: "Aprovada, bloqueada ou encerrada", email: false, webhook: true, event: "subconta.atualizada" },
    ],
    notifyEmails: ["financeiro@gatewayexemplo.com.br", "ana@gatewayexemplo.com.br"],
    webhookUrl: "https://api.gatewayexemplo.com.br/webhooks/coinpag",
    night: { start: "20:00", end: "06:00", limit: 1_000_000 },
    ips: [
      { id: "ip1", cidr: "203.0.113.24/31", label: "Servidores de produção", env: "producao", scope: "tudo", createdAt: daysAgo(90) },
      { id: "ip2", cidr: "198.51.100.7", label: "Worker de saques", env: "producao", scope: "dinheiro", createdAt: daysAgo(40) },
      { id: "ip3", cidr: "192.0.2.0/24", label: "Escritório (homologação)", env: "teste", scope: "tudo", createdAt: daysAgo(120) },
    ],
    sandbox: { clientId: "cs_test_4Lm0…", keys: 1, lastUse: hoursAgo(6) },
  },
};
