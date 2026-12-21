/**
 * Dados de exemplo das telas de dinheiro da CoinPag Sub no modo vitrine (VITE_MOCK=1): extrato, cobranças,
 * transferências, lotes e agenda de liquidação de uma gateway que movimenta milhões. Tudo inventado (nomes,
 * documentos, IDs fim a fim); sorteio com semente fixa, então a mesma data gera sempre as mesmas linhas.
 * Só é carregado por `src/features/sub/useSubMoney.ts` quando o vitrine está ligado; nunca vai para produção.
 * O saldo de hoje bate com o saldo da Visão geral (`SUB_SHOWCASE.balance.available`).
 */
import type { AgendaItem, CobFiltro, Cobranca, CobrancaStatus, CobrancasPage, CobrancasParams, Envio, EnvioStatus, LancTipo, Lancamento, Lote, SubcontaRef } from "@/features/sub/moneyTypes";
import { SUB_SHOWCASE } from "./subShowcase";

/* ── sorteio com semente ───────────────────────────────────────────── */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Valor com cauda longa (muitos pequenos, poucos grandes). */
const logn = (r: () => number, median: number, spread = 1) => {
  const u = Math.max(1e-9, r()), v = r();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return round2(median * Math.exp(z * spread));
};
const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
const code = (r: () => number, n: number) => Array.from({ length: n }, () => pick(r, [...ALNUM])).join("");

export const SUBCONTAS: SubcontaRef[] = [
  { id: "sc_0142", nome: "Loja Aurora" }, { id: "sc_0087", nome: "Mercado Ipê" }, { id: "sc_0211", nome: "Studio Vento" },
  { id: "sc_0019", nome: "Casa Brava" }, { id: "sc_0056", nome: "Ótica Lume" }, { id: "sc_0103", nome: "Farmácia Rio Claro" },
  { id: "sc_0175", nome: "Café Serrano" }, { id: "sc_0198", nome: "Ateliê Maré" }, { id: "sc_0031", nome: "Pet Duna" },
  { id: "sc_0120", nome: "Livraria Pátio" }, { id: "sc_0064", nome: "Bike Norte" }, { id: "sc_0149", nome: "Doce Lar Móveis" },
];
const FIRST = ["Mariana", "João", "Larissa", "Pedro", "Camila", "Rafael", "Beatriz", "Lucas", "Fernanda", "Gustavo", "Juliana", "Thiago", "Patrícia", "Diego", "Aline", "Bruno", "Renata", "Felipe", "Carolina", "André"];
const LAST = ["Souza", "Oliveira", "Lima", "Costa", "Pereira", "Almeida", "Ferreira", "Rocha", "Barbosa", "Ribeiro", "Martins", "Carvalho", "Gomes", "Teixeira", "Moreira"];
const BANKS: Array<{ nome: string; ispb: string }> = [
  { nome: "Nu Pagamentos", ispb: "18236120" }, { nome: "Caixa Econômica", ispb: "00360305" }, { nome: "Itaú Unibanco", ispb: "60701190" },
  { nome: "Banco do Brasil", ispb: "00000000" }, { nome: "Bradesco", ispb: "60746948" }, { nome: "Banco Inter", ispb: "00416968" },
  { nome: "Santander", ispb: "90400888" }, { nome: "Mercado Pago", ispb: "10573521" }, { nome: "PicPay", ispb: "22896431" },
];
const person = (r: () => number) => `${pick(r, FIRST)} ${pick(r, LAST)}`;
const cpfMask = (r: () => number) => `***.${String(100 + Math.floor(r() * 900))}.${String(100 + Math.floor(r() * 900))}-**`;
const cnpjMask = (r: () => number) => `**.${String(100 + Math.floor(r() * 900))}.${String(100 + Math.floor(r() * 900))}/0001-**`;
const e2e = (r: () => number, ispb: string, at: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `E${ispb}${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}${p(at.getHours())}${p(at.getMinutes())}${code(r, 11)}`;
};
const DAY = 86_400_000;
const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
/** Número do dia no calendário local (estável entre chamadas). */
const dayIndex = (d: Date) => { const x = startOfDay(d); return Math.round((x.getTime() - x.getTimezoneOffset() * 60_000) / DAY); };
const dayStart = (idx: number) => { const d = new Date(idx * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

/* ── extrato ───────────────────────────────────────────────────────── */

/** Saldo no fim do dia (suave, entre ~1,1 e ~1,35 mi); hoje é o saldo da Visão geral. */
function targetBalance(idx: number, todayIdx: number): number {
  if (idx >= todayIdx) return SUB_SHOWCASE.balance.available;
  return round2(1_215_000 + 96_000 * Math.sin(idx / 5.3) + 41_000 * Math.cos(idx / 2.1));
}

const dayCache = new Map<number, Lancamento[]>();

/** Lançamentos de um dia, sem o saldo (o saldo é calculado em `extratoVitrine`). */
function dayEntries(idx: number, todayIdx: number, now: Date): Lancamento[] {
  const cached = dayCache.get(idx);
  if (cached) return cached;
  const r = rng(idx * 7919 + 17);
  const day = dayStart(idx);
  const isToday = idx === todayIdx;
  const limit = isToday ? now.getTime() - 60_000 : day.getTime() + DAY - 1;
  const n = 120 + Math.floor(r() * 50);
  const rows: Lancamento[] = [];
  const conc = (): Lancamento["conciliacao"] => {
    if (idx >= todayIdx) return "wait";
    if (idx === todayIdx - 1 && now.getHours() < 6) return "wait";
    return r() < 0.006 ? "diff" : "ok";
  };
  for (let i = 0; i < n; i++) {
    const hour = Math.max(0, Math.min(23, Math.floor(Math.pow(r(), 0.8) * 16 + 7 + (r() < 0.12 ? -6 : 0))));
    const at = new Date(day.getTime() + hour * 3_600_000 + Math.floor(r() * 3_600_000));
    if (at.getTime() > limit) continue;
    const sub = pick(r, SUBCONTAS);
    const bank = pick(r, BANKS);
    const x = r();
    let tipo: LancTipo, valor: number, contra: Lancamento["contraparte"], descricao: string;
    if (x < 0.66) { tipo = "pix_in"; valor = logn(r, 240, 1.05); contra = { nome: person(r), doc: cpfMask(r), banco: bank.nome }; descricao = "Pix recebido de cobrança"; }
    else if (x < 0.8) { tipo = "pix_out"; valor = -logn(r, 2600, 0.9); contra = { nome: `${sub.nome} Ltda`, doc: cnpjMask(r), banco: bank.nome }; descricao = "Saque do seller"; }
    else if (x < 0.88) { tipo = "tarifa"; valor = -round2(0.49 + r() * 1.2); contra = null; descricao = "Tarifa Pix"; }
    else if (x < 0.93) { const out = r() < 0.5; tipo = out ? "split_out" : "split_in"; valor = (out ? -1 : 1) * logn(r, 380, 0.8); contra = { nome: pick(r, SUBCONTAS).nome }; descricao = out ? "Split para subconta" : "Split recebido"; }
    else if (x < 0.955) { tipo = "devolucao_out"; valor = -logn(r, 160, 0.7); contra = { nome: person(r), doc: cpfMask(r), banco: bank.nome }; descricao = "Devolução ao pagador"; }
    else if (x < 0.975) { const m = r(); tipo = m < 0.5 ? "med_bloqueio" : m < 0.8 ? "med_desbloqueio" : "med_devolucao"; valor = (tipo === "med_desbloqueio" ? 1 : -1) * logn(r, 420, 0.6); contra = { nome: person(r), doc: cpfMask(r), banco: bank.nome }; descricao = tipo === "med_bloqueio" ? "Bloqueio cautelar por MED" : tipo === "med_desbloqueio" ? "MED encerrado a favor da conta" : "Devolução por MED"; }
    else { const out = r() < 0.5; tipo = out ? "interna_out" : "interna_in"; valor = (out ? -1 : 1) * logn(r, 1500, 0.8); contra = { nome: pick(r, SUBCONTAS).nome }; descricao = "Entre subcontas"; }
    const hasE2e = tipo === "pix_in" || tipo === "pix_out" || tipo === "devolucao_out" || tipo.startsWith("med_");
    const pending = isToday && tipo === "pix_out" && now.getTime() - at.getTime() < 4 * 60_000;
    rows.push({
      id: `lanc_${idx}_${i}`, at: at.toISOString(), tipo, descricao, subconta: sub, contraparte: contra,
      e2e: hasE2e ? e2e(r, tipo === "pix_in" ? bank.ispb : "18236120", at) : null,
      externo: tipo === "pix_in" ? `ped_${code(r, 8).toLowerCase()}` : tipo === "pix_out" ? `saque_${code(r, 6).toLowerCase()}` : null,
      valor, saldoApos: null,
      status: pending ? { label: "Processando", tone: "run" } : { label: "Concluído", tone: "ok" },
      conciliacao: conc(),
      linha: [
        { label: "Criado", at: new Date(at.getTime() - 2_000).toISOString() },
        { label: "Processado na instituição", at: pending ? null : new Date(at.getTime() + 1_400).toISOString() },
        { label: "Liquidado", at: pending ? null : new Date(at.getTime() + 2_100).toISOString() },
      ],
      origem: tipo === "pix_in" ? { label: "Abrir as cobranças", to: "/pix/cobrancas" } : tipo === "pix_out" ? { label: "Abrir as transferências", to: "/pix/transferencias" } : tipo.startsWith("med_") ? { label: "Abrir o MED", to: "/med" } : null,
    });
  }
  // Repasse ou aporte do dia: leva o saldo ao alvo (a gateway manda o excedente para a conta de liquidação dela).
  const net = round2(rows.reduce((s, l) => s + l.valor, 0));
  const want = round2(targetBalance(idx, todayIdx) - targetBalance(idx - 1, todayIdx));
  const fix = round2(want - net);
  if (Math.abs(fix) >= 0.01) {
    const at = isToday ? new Date(Math.max(day.getTime() + 60_000, Math.min(limit, now.getTime() - 25 * 60_000))) : new Date(day.getTime() + 23 * 3_600_000 + 40 * 60_000);
    rows.push({
      id: `lanc_${idx}_rep`, at: at.toISOString(), tipo: fix < 0 ? "pix_out" : "pix_in",
      descricao: fix < 0 ? "Repasse para a conta de liquidação da gateway" : "Aporte da gateway",
      subconta: null, contraparte: { nome: SUB_SHOWCASE.company.name, doc: "**.482.913/0001-**", banco: "Itaú Unibanco" },
      e2e: e2e(r, "60701190", at), externo: `rep_${String(idx).slice(-5)}`, valor: fix, saldoApos: null,
      status: { label: "Concluído", tone: "ok" }, conciliacao: idx >= todayIdx ? "wait" : "ok",
      linha: [{ label: "Criado", at: at.toISOString() }, { label: "Processado na instituição", at: at.toISOString() }, { label: "Liquidado", at: at.toISOString() }],
      origem: null,
    });
  }
  rows.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  dayCache.set(idx, rows);
  return rows;
}

/** Extrato do período (mais recente primeiro) com saldo após cada linha e o saldo inicial. */
export function extratoVitrine(from: Date, to: Date, now = new Date()): { rows: Lancamento[]; saldoInicial: number } {
  const todayIdx = dayIndex(now);
  const a = dayIndex(from), b = Math.min(dayIndex(to), todayIdx);
  let saldo = targetBalance(a - 1, todayIdx);
  const saldoInicial = saldo;
  const out: Lancamento[] = [];
  for (let i = a; i <= b; i++) {
    for (const l of dayEntries(i, todayIdx, now)) { saldo = round2(saldo + l.valor); out.push({ ...l, saldoApos: saldo }); }
  }
  return { rows: out.reverse(), saldoInicial };
}

/* ── cobranças ─────────────────────────────────────────────────────── */

let cobCache: Cobranca[] | null = null;
export function cobrancasVitrine(now = new Date()): Cobranca[] {
  if (cobCache) return cobCache;
  const r = rng(424242);
  const out: Cobranca[] = [];
  for (let d = 0; d < 45; d++) {
    const n = 40 + Math.floor(r() * 30);
    for (let i = 0; i < n; i++) {
      const at = new Date(now.getTime() - d * DAY - Math.floor(r() * DAY) - 30_000);
      const sub = pick(r, SUBCONTAS);
      const venc = r() < 0.08;
      const valor = logn(r, venc ? 680 : 190, 1);
      const expira = new Date(at.getTime() + (venc ? 5 * DAY : 3_600_000));
      const x = r();
      let status: CobrancaStatus;
      if (expira > now) status = x < 0.55 ? "paga" : "ativa";
      else status = x < 0.8 ? "paga" : x < 0.95 ? "expirada" : x < 0.97 ? "devolvida_parcial" : x < 0.985 ? "devolvida" : "cancelada";
      const paga = status === "paga" || status === "devolvida_parcial" || status === "devolvida";
      const pagaEm = paga ? new Date(Math.min(now.getTime() - 5_000, at.getTime() + 20_000 + Math.floor(r() * (venc ? 2 * DAY : 900_000)))).toISOString() : null;
      const bank = pick(r, BANKS);
      const devolvido = status === "devolvida" ? valor : status === "devolvida_parcial" ? round2(valor * (0.2 + r() * 0.5)) : 0;
      const nome = person(r);
      const linha: Cobranca["linha"] = [{ label: "Cobrança criada", at: at.toISOString() }];
      if (pagaEm) linha.push({ label: `Paga por ${nome}`, at: pagaEm, tone: "ok" });
      if (status === "expirada") linha.push({ label: "Expirou sem pagamento", at: expira.toISOString() });
      if (status === "cancelada") linha.push({ label: "Cancelada pela API", at: new Date(at.getTime() + 600_000).toISOString() });
      if (devolvido > 0 && pagaEm) linha.push({ label: status === "devolvida" ? "Devolvida inteira" : "Devolução parcial", at: new Date(Date.parse(pagaEm) + DAY / 3).toISOString(), tone: "run" });
      out.push({
        id: `cob_${d}_${i}`, txid: code(r, 26).toLowerCase(), externo: r() < 0.8 ? `ped_${code(r, 8).toLowerCase()}` : null, subconta: sub,
        tipo: venc ? "vencimento" : "imediata", valor, devolvido, status, criadaEm: at.toISOString(),
        expiraEm: venc ? null : expira.toISOString(), vencimento: venc ? expira.toISOString() : null, pagaEm,
        pagador: paga ? { nome, doc: cpfMask(r), banco: bank.nome } : venc ? { nome, doc: cpfMask(r) } : null,
        e2e: paga ? e2e(r, bank.ispb, new Date(pagaEm!)) : null, mensagem: r() < 0.3 ? `Pedido na ${sub.nome}` : null,
        split: r() < 0.12, linha,
      });
    }
  }
  cobCache = out.sort((a, b) => Date.parse(b.criadaEm) - Date.parse(a.criadaEm));
  return cobCache;
}

/** Página de cobranças com filtros (mesmo formato do site real). */
export function cobrancasQuery(p: CobrancasParams): CobrancasPage {
  const fromIso = p.from.toISOString(), toIso = p.to.toISOString();
  const all = cobrancasVitrine().filter((c) => c.criadaEm >= fromIso && c.criadaEm <= toIso);
  const grupo = (c: Cobranca): CobFiltro => c.status === "devolvida" || c.status === "devolvida_parcial" ? "devolvida" : c.status === "expirada" || c.status === "cancelada" ? "expirada" : c.status === "contestada" ? "contestada" : c.status;
  const counts: Partial<Record<CobFiltro, number>> = { todas: all.length, ativa: 0, paga: 0, devolvida: 0, expirada: 0 };
  let pagas = 0, recebido = 0;
  for (const c of all) {
    const g = grupo(c); counts[g] = (counts[g] ?? 0) + 1;
    if (c.pagaEm) { pagas += 1; recebido += c.valor; }
  }
  const q = p.busca.trim().toLowerCase();
  const rows = all.filter((c) => (p.st === "todas" || grupo(c) === p.st) && (p.tipo === "todas" || c.tipo === p.tipo) && (p.sub === "todas" || c.subconta?.id === p.sub)
    && (!q || [c.txid, c.externo, c.pagador?.nome, c.id].some((x) => x?.toLowerCase().includes(q)) || c.valor.toFixed(2).replace(".", ",") === q.replace(/^r\$\s*/, "")));
  return {
    rows: rows.slice((p.page - 1) * p.pageSize, p.page * p.pageSize), total: rows.length, all: all.length, counts,
    resumo: { criadas: all.length, pagas, conversao: all.length ? (pagas / all.length) * 100 : null, recebido: round2(recebido) },
  };
}
export const cobrancaById = (id: string): Cobranca | null => cobrancasVitrine().find((c) => c.id === id) ?? null;

/* ── envios (transferências) ───────────────────────────────────────── */

export const ALCADA = { a1: 50_000, a2: 200_000 };
export const MEMBROS = ["Rafael Mendes", "Ana Ribeiro", "Paula Nogueira", "Chave de API produção"];

let envCache: Envio[] | null = null;
export function enviosVitrine(now = new Date()): Envio[] {
  if (envCache) return envCache;
  const r = rng(90210);
  const out: Envio[] = [];
  for (let d = 0; d < 40; d++) {
    const n = 16 + Math.floor(r() * 14);
    for (let i = 0; i < n; i++) {
      const at = new Date(now.getTime() - d * DAY - Math.floor(r() * DAY) - 60_000);
      const sub = pick(r, SUBCONTAS);
      const big = r() < 0.06;
      const valor = big ? round2(55_000 + r() * 190_000) : logn(r, 3200, 0.9);
      const precisa = valor > ALCADA.a2 ? 2 : valor > ALCADA.a1 ? 1 : 0;
      const recent = now.getTime() - at.getTime() < 10 * 3_600_000;
      const x = r();
      let status: EnvioStatus = "concluido";
      if (precisa > 0 && recent) status = "aguardando_aprovacao";
      else if (now.getTime() - at.getTime() < 20 * 60_000 && x < 0.3) status = "processando";
      else if (x < 0.03) status = "falhou";
      else if (x < 0.04) status = "cancelado";
      else if (x < 0.045) status = "devolvido";
      const bank = pick(r, BANKS);
      const modo = r();
      const criadoPor = r() < 0.7 ? "Chave de API produção" : pick(r, MEMBROS.slice(0, 3));
      const pj = modo < 0.85;
      out.push({
        id: `env_${code(r, 10).toLowerCase()}`, criadoEm: at.toISOString(), subconta: sub,
        favorecido: { nome: pj ? `${sub.nome} Ltda` : person(r), doc: pj ? cnpjMask(r) : cpfMask(r), banco: bank.nome },
        destinoTipo: modo < 0.7 ? "chave" : modo < 0.9 ? "dados_bancarios" : "qrcode",
        destino: modo < 0.7 ? (r() < 0.5 ? cnpjMask(r) : `fi***@${sub.nome.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.com.br`) : modo < 0.9 ? `Ag ${String(1 + Math.floor(r() * 3000)).padStart(4, "0")} · Cc ***${Math.floor(r() * 90 + 10)}-${Math.floor(r() * 9)}` : "QR Code dinâmico",
        valor, tarifa: 0.89, status,
        motivo: status === "falhou" ? pick(r, ["A instituição do recebedor recusou", "Chave Pix não encontrada", "Conta do recebedor encerrada"]) : status === "cancelado" ? "Aprovação expirou em 24 h" : null,
        e2e: status === "concluido" || status === "devolvido" ? e2e(r, "18236120", at) : null,
        descricao: r() < 0.6 ? "Saque do seller" : "Pagamento a fornecedor",
        criadoPor, aprovadoPor: precisa > 0 && status !== "aguardando_aprovacao" ? MEMBROS.filter((m) => m !== criadoPor && !m.startsWith("Chave")).slice(0, precisa) : [],
        aprovacoesPrecisa: precisa,
      });
    }
  }
  // Os que pedem atenção agora: envios acima da alçada esperando aprovação e alguns saindo.
  const fresh: Array<[number, number, EnvioStatus, string, number]> = [
    [12, 248_900, "aguardando_aprovacao", "Paula Nogueira", 1], [38, 86_420.5, "aguardando_aprovacao", "Chave de API produção", 0],
    [74, 61_300, "aguardando_aprovacao", "Ana Ribeiro", 0], [140, 212_480.9, "aguardando_aprovacao", "Chave de API produção", 1],
    [2, 4_812.33, "processando", "Chave de API produção", 0], [3, 1_290, "processando", "Chave de API produção", 0],
  ];
  fresh.forEach(([min, valor, status, criadoPor, ja], i) => {
    const sub = SUBCONTAS[(i * 5 + 1) % SUBCONTAS.length]!;
    const precisa = valor > ALCADA.a2 ? 2 : valor > ALCADA.a1 ? 1 : 0;
    out.push({
      id: `env_now${i}${code(r, 6).toLowerCase()}`, criadoEm: new Date(now.getTime() - min * 60_000).toISOString(), subconta: sub,
      favorecido: { nome: `${sub.nome} Ltda`, doc: cnpjMask(r), banco: pick(r, BANKS).nome }, destinoTipo: "chave", destino: cnpjMask(r),
      valor, tarifa: 0.89, status, motivo: null, e2e: null, descricao: "Saque do seller", criadoPor,
      aprovadoPor: ja ? ["Rafael Mendes"] : [], aprovacoesPrecisa: precisa,
    });
  });
  envCache = out.sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm));
  return envCache;
}

/* ── lotes ─────────────────────────────────────────────────────────── */

export function lotesVitrine(now = new Date()): Lote[] {
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  return [
    { id: "lote_8F2K", arquivo: "saques-sellers-manha.csv", criadoEm: ago(1.2), criadoPor: "Paula Nogueira", itens: 120, total: 312480.1, status: "aguardando_aprovacao", concluidos: 0, falhas: 0, emAndamento: 0 },
    { id: "lote_7QWD", arquivo: "fornecedores-dezembro.csv", criadoEm: ago(2.6), criadoPor: "Ana Ribeiro", itens: 64, total: 158810.15, status: "aguardando_aprovacao", concluidos: 0, falhas: 0, emAndamento: 0 },
    { id: "lote_6TXA", arquivo: "saques-sellers-madrugada.csv", criadoEm: ago(5.1), criadoPor: "Paula Nogueira", itens: 418, total: 927364.8, status: "processando", concluidos: 262, falhas: 3, emAndamento: 153 },
    { id: "lote_5MRB", arquivo: "saques-sellers-ontem.csv", criadoEm: ago(27), criadoPor: "Paula Nogueira", itens: 503, total: 1184920.55, status: "concluido_falhas", concluidos: 497, falhas: 6, emAndamento: 0 },
    { id: "lote_4HZN", arquivo: "saques-sellers-semana.csv", criadoEm: ago(51), criadoPor: "Rafael Mendes", itens: 471, total: 1032118.4, status: "concluido", concluidos: 471, falhas: 0, emAndamento: 0 },
    { id: "lote_3CPE", arquivo: "repasses-parceiros.csv", criadoEm: ago(70), criadoPor: "Ana Ribeiro", itens: 88, total: 41290.0, status: "cancelado", concluidos: 0, falhas: 0, emAndamento: 0 },
    { id: "lote_2LUV", arquivo: "saques-sellers-quinzena.csv", criadoEm: ago(75), criadoPor: "Paula Nogueira", itens: 455, total: 986402.75, status: "concluido", concluidos: 455, falhas: 0, emAndamento: 0 },
  ];
}

/* ── agenda de liquidação ──────────────────────────────────────────── */

export function agendaVitrine(now = new Date()): AgendaItem[] {
  const r = rng(31337);
  const items: AgendaItem[] = [];
  const split = (total: number, parts: number) => {
    const w = Array.from({ length: parts }, () => 0.4 + r());
    const s = w.reduce((a, b) => a + b, 0);
    const vals = w.map((x) => round2((total * x) / s));
    vals[0] = round2(total - vals.slice(1).reduce((a, b) => a + b, 0));
    return vals;
  };
  SUB_SHOWCASE.settlements.forEach((st, i) => {
    const parts = 5 - i;
    const vals = split(st.amount, parts);
    // Quantidade de cobranças de cada parte proporcional ao valor, somando o total do dia.
    const qtds = vals.map((v) => Math.max(1, Math.round((st.count * v) / st.amount)));
    qtds[0] = Math.max(1, st.count - qtds.slice(1).reduce((a, b) => a + b, 0));
    vals.forEach((v, k) => items.push({
      id: `ag_${i}_${k}`, data: st.at, valor: v, motivo: i === 0 ? "reserva" : "prazo_cliente", status: "prevista",
      subconta: SUBCONTAS[(i * 3 + k) % SUBCONTAS.length]!, origem: `${qtds[k]!.toLocaleString("pt-BR")} ${qtds[k] === 1 ? "cobrança Pix" : "cobranças Pix"}`, qtd: qtds[k],
    }));
  });
  for (let d = 4; d <= 28; d += 3) {
    const at = new Date(now); at.setDate(at.getDate() + d); at.setHours(6, 0, 0, 0);
    items.push({ id: `ag_f${d}`, data: at.toISOString(), valor: logn(r, 9000 / (1 + d / 10), 0.4), motivo: "reserva", status: "prevista", subconta: pick(r, SUBCONTAS), origem: "Reserva de 5% por 30 dias" });
  }
  items.push(
    { id: "ag_r1", data: null, valor: 12480.0, motivo: "retencao_cautelar", status: "retida", subconta: SUBCONTAS[2]!, origem: "Volume fora do padrão em uma subconta" },
    { id: "ag_r2", data: null, valor: 3920.5, motivo: "retencao_cautelar", status: "retida", subconta: SUBCONTAS[8]!, origem: "Documento da subconta em revisão" },
  );
  for (let d = 1; d <= 30; d++) {
    const at = new Date(now); at.setDate(at.getDate() - d); at.setHours(6, 0, 0, 0);
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) items.push({ id: `ag_p${d}_${k}`, data: at.toISOString(), valor: logn(r, 38_000, 0.7), motivo: r() < 0.7 ? "prazo_cliente" : "reserva", status: d === 9 && k === 0 ? "usada_med" : "liberada", subconta: pick(r, SUBCONTAS), origem: `${(400 + Math.floor(r() * 3000)).toLocaleString("pt-BR")} cobranças Pix` });
  }
  return items;
}
