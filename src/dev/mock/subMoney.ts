/**
 * Dados de exemplo das telas de dinheiro da CoinPag Sub no modo vitrine (VITE_MOCK=1): extrato, cobranças,
 * transferências, saques para a conta da empresa, lotes e agenda de liquidação de uma gateway que movimenta milhões
 * por dia. Só é carregado por `src/features/sub/useSubMoney.ts` (e pelo banco falso) com o vitrine ligado; nunca vai
 * para produção. Tudo inventado (nomes, documentos, IDs fim a fim).
 *
 * ESCALA: os números de cada dia vêm de `subWorld.ts` (os mesmos da Visão geral, Relatórios e Subcontas). As linhas
 * são geradas por dia, sob demanda, e ajustadas para somar exatamente aqueles números: as cobranças pagas de hoje
 * são 12.483 e somam R$ 2.914.207,80; os Pix enviados (envios, o saque do dia e as devoluções) são 4.102 e somam
 * R$ 2.388.915,30; e o saldo depois da última linha de hoje é R$ 1.284.530,42. Como são dezenas de milhares de linhas
 * por dia, cada dia guarda só números (arrays tipados) e cada linha vira objeto só quando aparece na página.
 */
import type {
  AgendaItem, CobFiltro, Cobranca, CobrancaStatus, CobrancasPage, CobrancasParams, Conciliacao, Envio, EnvioFiltro, EnvioStatus,
  EnviosPage, ExtratoPage, ExtratoQuery, LancGrupo, LancTipo, Lancamento, Lote, SubcontaRef,
} from "@/features/sub/moneyTypes";
import { SUB_SHOWCASE } from "./subShowcase";
import { SUB_OPS_SHOWCASE } from "./subShowcase2";
import { ANCHOR, FEES, HIST_DAYS, HOUR_W, NOW, absDay, dayAgg, dayOf } from "./subWorld";

/* ── sorteio com semente ───────────────────────────────────────────── */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
/** Sorteio próprio de uma linha (dia absoluto, posição, sal): a mesma linha sai sempre igual. */
function rowRng(di: number, i: number, salt: number) {
  let h = (Math.imul(di, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt + 7, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return rng(h || 1);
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

/* ── subcontas (as mesmas da tela Subcontas) ───────────────────────── */

const ACTIVE = SUB_OPS_SHOWCASE.subcontas.filter((s) => s.status === "ativa" && s.volume30d > 0);
const SUBS: SubcontaRef[] = ACTIVE.map((s) => ({ id: s.id, nome: s.name }));
const SUB_INDEX = new Map(SUBS.map((s, i) => [s.id, i]));
const CUM = (() => { let acc = 0; return ACTIVE.map((s) => (acc += s.volume30d)); })();
/** Subconta sorteada com peso pelo volume de 30 dias (quem vende mais aparece mais). */
function pickSub(u: number): number {
  const x = u * CUM[CUM.length - 1]!;
  let lo = 0, hi = CUM.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (CUM[mid]! < x) lo = mid + 1; else hi = mid; }
  return lo;
}
const PRINCIPAL = 0xffff;
/** As subcontas que vão no filtro das telas: as 15 que mais movimentam. */
export const SUBCONTAS: SubcontaRef[] = [...ACTIVE].sort((a, b) => b.volume30d - a.volume30d).slice(0, 15).map((s) => ({ id: s.id, nome: s.name }));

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
const HOUR = 3_600_000;
const COMPANY = { nome: SUB_SHOWCASE.company.name, doc: "**.482.913/0001-**", banco: "Itaú Unibanco", destino: "Ag 0001 · Cc ***82-4" };

/** Horários de um dia, em ordem, no formato do dia (hoje só até agora). */
function dayTimes(k: number, n: number, seed: number): Float64Array {
  const a = dayAgg(k);
  const start = a.start.getTime(), end = a.end.getTime();
  const lastH = k === 0 ? NOW.getHours() : 23;
  const frac = k === 0 ? (NOW.getMinutes() * 60 + NOW.getSeconds()) / 3600 : 1;
  const w = HOUR_W.slice(0, lastH + 1).map((x, h) => (h === lastH ? x * Math.max(0.05, frac) : x));
  const cum: number[] = []; let acc = 0; for (const x of w) cum.push((acc += x));
  const r = rng(seed);
  const t = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = r() * acc; let h = 0; while (cum[h]! < x) h++;
    const within = h === lastH ? r() * Math.max(0.05, frac) : r();
    t[i] = Math.min(end, start + h * HOUR + Math.floor(within * HOUR));
  }
  return t.sort();
}
/** Posições com os `m` menores sorteios (exatamente `m`, sem empate na prática). */
function pickExactly(u: Float64Array, m: number): Uint8Array {
  const out = new Uint8Array(u.length);
  if (m <= 0) return out;
  const thr = Float64Array.from(u).sort()[Math.min(u.length, m) - 1]!;
  let left = m;
  for (let i = 0; i < u.length && left > 0; i++) if (u[i]! <= thr) { out[i] = 1; left--; }
  return out;
}

/* ── cobranças ─────────────────────────────────────────────────────── */

const COB_ST: CobrancaStatus[] = ["ativa", "paga", "devolvida_parcial", "devolvida", "expirada", "cancelada"];
interface CobDay {
  k: number; di: number; n: number;
  t: Float64Array; pay: Float64Array; cents: Float64Array; devCents: Float64Array; devAt: Float64Array;
  st: Uint8Array; sub: Uint16Array; venc: Uint8Array;
  devCnt: number; devSum: number;
}
const cobCache = new Map<number, CobDay>();
function cobDay(k: number): CobDay {
  const hit = cobCache.get(k); if (hit) return hit;
  const a = dayAgg(k), di = absDay(k);
  const paid = a.inCnt;
  const n = Math.round(paid / (0.84 + 0.05 * rng(di * 31 + 3)()));
  const t = dayTimes(k, n, di * 7919 + 17);
  const end = a.end.getTime();
  const uPay = new Float64Array(n), raw = new Float64Array(n), pay = new Float64Array(n), sub = new Uint16Array(n), venc = new Uint8Array(n);
  const uDev = new Float64Array(n), uMisc = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = rowRng(di, i, 1);
    uPay[i] = r(); venc[i] = r() < 0.08 ? 1 : 0;
    raw[i] = Math.max(1, logn(r, venc[i] ? 640 : 215, 0.95));
    sub[i] = pickSub(r());
    const want = t[i]! + 20_000 + r() * (venc[i] ? 4 * HOUR : 12 * 60_000);
    // Pagamento depois do fim do dia (ou de agora) fica perto do fim, sem empilhar todos no mesmo segundo.
    pay[i] = want <= end ? want : Math.max(t[i]! + 1_000, end - Math.floor(r() * 25_000));
    uDev[i] = r(); uMisc[i] = r();
  }
  const isPaid = pickExactly(uPay, paid);
  let rawSum = 0; for (let i = 0; i < n; i++) if (isPaid[i]) rawSum += raw[i]!;
  const factor = (a.in * 100) / rawSum;
  const cents = new Float64Array(n);
  let paidCents = 0, maxI = -1;
  for (let i = 0; i < n; i++) {
    cents[i] = Math.max(100, Math.round(raw[i]! * factor));
    if (isPaid[i]) { paidCents += cents[i]!; if (maxI < 0 || cents[i]! > cents[maxI]!) maxI = i; }
  }
  if (maxI >= 0) cents[maxI] = cents[maxI]! + Math.round(a.in * 100) - paidCents;
  const st = new Uint8Array(n), devCents = new Float64Array(n), devAt = new Float64Array(n);
  let devCnt = 0, devSum = 0;
  for (let i = 0; i < n; i++) {
    if (isPaid[i]) {
      st[i] = 1;
      if (uDev[i]! < 0.011) {
        const at = pay[i]! + HOUR * (1 + 5 * uMisc[i]!);
        if (at <= end) {
          const full = uMisc[i]! < 0.55;
          devCents[i] = full ? cents[i]! : Math.max(100, Math.round(cents[i]! * (0.2 + 0.5 * uDev[i]! / 0.011)));
          devAt[i] = at; st[i] = full ? 3 : 2; devCnt++; devSum += devCents[i]!;
        }
      }
    } else {
      pay[i] = 0;
      const expira = t[i]! + (venc[i] ? 5 * DAY : HOUR);
      st[i] = expira > NOW.getTime() ? 0 : uMisc[i]! < 0.95 ? 4 : 5;
    }
  }
  const d: CobDay = { k, di, n, t, pay, cents, devCents, devAt, st, sub, venc, devCnt, devSum: devSum / 100 };
  cobCache.set(k, d);
  return d;
}

function cobRow(d: CobDay, i: number): Cobranca {
  const r = rowRng(d.di, i, 2);
  const at = new Date(d.t[i]!);
  const status = COB_ST[d.st[i]!]!;
  const venc = d.venc[i] === 1;
  const valor = d.cents[i]! / 100;
  const paid = d.pay[i]! > 0;
  const nome = person(r), doc = cpfMask(r), bank = pick(r, BANKS);
  const txid = code(r, 26).toLowerCase();
  const externo = r() < 0.8 ? `ped_${code(r, 8).toLowerCase()}` : null;
  const msg = r() < 0.3;
  const split = r() < 0.12;
  const sub = SUBS[d.sub[i]!]!;
  const expira = new Date(at.getTime() + (venc ? 5 * DAY : HOUR));
  const linha: Cobranca["linha"] = [{ label: "Cobrança criada", at: at.toISOString() }];
  if (paid) linha.push({ label: `Paga por ${nome}`, at: new Date(d.pay[i]!).toISOString(), tone: "ok" });
  if (status === "expirada") linha.push({ label: "Expirou sem pagamento", at: expira.toISOString() });
  if (status === "cancelada") linha.push({ label: "Cancelada pela API", at: new Date(at.getTime() + 600_000).toISOString() });
  if (d.devCents[i]! > 0) linha.push({ label: status === "devolvida" ? "Devolvida inteira" : "Devolução parcial", at: new Date(d.devAt[i]!).toISOString(), tone: "run" });
  return {
    id: `cob_${d.di}_${i}`, txid, externo, subconta: sub, tipo: venc ? "vencimento" : "imediata", valor, devolvido: d.devCents[i]! / 100, status,
    criadaEm: at.toISOString(), expiraEm: venc ? null : expira.toISOString(), vencimento: venc ? expira.toISOString() : null,
    pagaEm: paid ? new Date(d.pay[i]!).toISOString() : null,
    pagador: paid ? { nome, doc, banco: bank.nome } : venc ? { nome, doc } : null,
    e2e: paid ? e2e(r, bank.ispb, new Date(d.pay[i]!)) : null, mensagem: msg ? `Pedido na ${sub.nome}` : null, split, linha,
  };
}

/** O nome do pagador sem montar a linha inteira (os dois primeiros sorteios de `cobRow`). */
const cobNome = (d: CobDay, i: number) => person(rowRng(d.di, i, 2));
const cobGrupo = (st: number): CobFiltro => (st === 0 ? "ativa" : st === 1 ? "paga" : st === 2 || st === 3 ? "devolvida" : "expirada");
/** Dias (do mais novo ao mais velho) que cruzam o período, dentro da história do vitrine. */
function daysIn(from: Date, to: Date): number[] {
  const k1 = Math.max(0, dayOf(to)), k0 = Math.min(HIST_DAYS - 1, dayOf(from));
  const out: number[] = []; for (let k = k1; k <= k0; k++) out.push(k);
  return out;
}

/** O texto digitado é um valor em reais? Devolve em centavos. */
function centsDaBusca(q: string): number | null {
  const t = q.trim().replace(/^r\$\s*/i, "");
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  const n = Number(norm);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Página de cobranças com filtros (mesmo formato do site real), contagens e resumo do período. */
export function cobrancasQuery(p: CobrancasParams): CobrancasPage {
  const from = p.from.getTime(), to = p.to.getTime();
  const subIdx = p.sub === "todas" ? -1 : SUB_INDEX.get(p.sub) ?? -2;
  const q = p.busca.trim().toLowerCase();
  const qCents = q ? centsDaBusca(q) : null;
  const idLike = /[\d_]/.test(q);
  const counts: Partial<Record<CobFiltro, number>> = { todas: 0, ativa: 0, paga: 0, devolvida: 0, expirada: 0 };
  let criadas = 0, pagas = 0, recebido = 0, total = 0;
  const skip = (p.page - 1) * p.pageSize;
  const rows: Cobranca[] = [];
  for (const k of daysIn(p.from, p.to)) {
    const d = cobDay(k);
    for (let i = d.n - 1; i >= 0; i--) {
      const t = d.t[i]!;
      if (t < from || t > to) continue;
      const g = cobGrupo(d.st[i]!);
      const paga = d.pay[i]! > 0;
      criadas++; counts[g]!++;
      if (paga) { pagas++; recebido += d.cents[i]!; }
      // "Pagas" (aba e indicador) = toda cobrança paga, inclusive as devolvidas depois: a mesma regra do servidor.
      if (p.st === "paga" ? !paga : p.st !== "todas" && g !== p.st) continue;
      if (p.tipo !== "todas" && (d.venc[i] === 1) !== (p.tipo === "vencimento")) continue;
      if (subIdx !== -1 && d.sub[i] !== subIdx) continue;
      let row: Cobranca | null = null;
      if (q && !(qCents !== null && Math.round(d.cents[i]!) === qCents)) {
        // Texto sem número procura só no nome (rápido); com número ou "_" procura também nos IDs.
        if (!idLike) { if (!(d.pay[i]! > 0 || d.venc[i]) || !cobNome(d, i).toLowerCase().includes(q)) continue; }
        else {
          row = cobRow(d, i);
          const hay = [row.id, row.txid, row.externo, row.pagador?.nome, row.e2e].filter(Boolean).map((x) => String(x).toLowerCase());
          if (!hay.some((h) => h.includes(q))) continue;
        }
      }
      if (total >= skip && rows.length < p.pageSize) rows.push(row ?? cobRow(d, i));
      total++;
    }
  }
  counts.todas = criadas;
  counts.paga = pagas;
  return { rows, total, all: criadas, counts, resumo: { criadas, pagas, conversao: criadas ? (pagas / criadas) * 100 : null, recebido: recebido / 100 } };
}

/** `cob_<dia>_<posição>`: abre o detalhe (avisos do sino, `?venda=`). */
export function cobrancaById(id: string): Cobranca | null {
  const m = /^cob_(\d+)_(\d+)$/.exec(id);
  if (!m) return null;
  const k = absDay(0) - Number(m[1]);
  if (k < 0 || k >= HIST_DAYS) return null;
  const d = cobDay(k), i = Number(m[2]);
  return i < d.n ? cobRow(d, i) : null;
}

/** As últimas cobranças pagas (para os avisos "Pix recebido" do sino). */
export function ultimasPagas(n: number): Cobranca[] {
  const d = cobDay(0);
  const idx = Array.from({ length: d.n }, (_, i) => i).filter((i) => d.pay[i]! > 0).sort((a, b) => d.pay[b]! - d.pay[a]!).slice(0, n);
  return idx.map((i) => cobRow(d, i));
}

/* ── envios (transferências) e o saque do dia ──────────────────────── */

export const ALCADA = { a1: 50_000, a2: 200_000 };
export const MEMBROS = ["Rafael Mendes", "Ana Ribeiro", "Paula Nogueira", "Chave de API produção"];

interface EnvDay {
  k: number; di: number; n: number;
  t: Float64Array; cents: Float64Array; sub: Uint16Array;
  /** 0 = saiu (concluído ou processando), 1 = falhou, 2 = cancelado. */
  fail: Uint8Array;
}
const envCache = new Map<number, EnvDay>();
function envDay(k: number): EnvDay {
  const hit = envCache.get(k); if (hit) return hit;
  const a = dayAgg(k), di = absDay(k), cd = cobDay(k);
  const ok = Math.max(0, a.outCnt - 1 - cd.devCnt);
  const n = ok + a.fails;
  const t = dayTimes(k, n, di * 104729 + 5);
  const raw = new Float64Array(n), sub = new Uint16Array(n), uFail = new Float64Array(n), uKind = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = rowRng(di, i, 11);
    const big = r() < 0.05;
    raw[i] = big ? 55_000 + r() * 150_000 : Math.max(5, logn(r, 3_100, 0.9));
    sub[i] = pickSub(r()); uFail[i] = r(); uKind[i] = r();
  }
  const failed = pickExactly(uFail, a.fails);
  const target = Math.round((a.out - a.saque.valor - cd.devSum) * 100);
  let rawSum = 0; for (let i = 0; i < n; i++) if (!failed[i]) rawSum += raw[i]!;
  const factor = rawSum > 0 ? target / rawSum : 0;
  const cents = new Float64Array(n);
  let s = 0, maxI = -1;
  for (let i = 0; i < n; i++) {
    cents[i] = Math.max(100, Math.round(raw[i]! * factor));
    if (!failed[i]) { s += cents[i]!; if (maxI < 0 || cents[i]! > cents[maxI]!) maxI = i; }
  }
  if (maxI >= 0) cents[maxI] = cents[maxI]! + target - s;
  const fail = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (failed[i]) fail[i] = uKind[i]! < 0.85 ? 1 : 2;
  const d: EnvDay = { k, di, n, t, cents, sub, fail };
  envCache.set(k, d);
  return d;
}

function envRow(d: EnvDay, i: number): Envio {
  const r = rowRng(d.di, i, 12);
  const at = new Date(d.t[i]!);
  const valor = d.cents[i]! / 100;
  const sub = SUBS[d.sub[i]!]!;
  const precisa = valor > ALCADA.a2 ? 2 : valor > ALCADA.a1 ? 1 : 0;
  // Os três primeiros sorteios (tipo, nome, descrição) são os de `envFav`: a busca usa sem montar a linha.
  const modo = r();
  const pj = modo < 0.85;
  const pf = person(r);
  const descricao = r() < 0.6 ? "Saque do seller" : "Pagamento a fornecedor";
  const bank = pick(r, BANKS);
  const criadoPor = r() < 0.7 ? "Chave de API produção" : pick(r, MEMBROS.slice(0, 3));
  const f = d.fail[i]!;
  const status: EnvioStatus = f === 1 ? "falhou" : f === 2 ? "cancelado" : d.k === 0 && NOW.getTime() - d.t[i]! < 4 * 60_000 ? "processando" : "concluido";
  const favNome = pj ? `${sub.nome} Ltda` : pf;
  return {
    id: `env_${d.di}_${i}`, criadoEm: at.toISOString(), subconta: sub,
    favorecido: { nome: favNome, doc: pj ? cnpjMask(r) : cpfMask(r), banco: bank.nome },
    destinoTipo: modo < 0.7 ? "chave" : modo < 0.9 ? "dados_bancarios" : "qrcode",
    destino: modo < 0.7 ? (r() < 0.5 ? cnpjMask(r) : `fi***@${sub.nome.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.com.br`) : modo < 0.9 ? `Ag ${String(1 + Math.floor(r() * 3000)).padStart(4, "0")} · Cc ***${Math.floor(r() * 90 + 10)}-${Math.floor(r() * 9)}` : "QR Code dinâmico",
    valor, tarifa: FEES.out, status,
    motivo: status === "falhou" ? pick(r, ["A instituição do recebedor recusou", "Chave Pix não encontrada", "Conta do recebedor encerrada"]) : status === "cancelado" ? "Aprovação expirou em 24 h" : null,
    e2e: status === "concluido" ? e2e(r, "18236120", at) : null,
    descricao,
    criadoPor, aprovadoPor: precisa > 0 ? MEMBROS.filter((m) => m !== criadoPor && !m.startsWith("Chave")).slice(0, precisa) : [],
    aprovacoesPrecisa: precisa,
  };
}

/** Favorecido e descrição de um envio sem montar a linha. */
function envFav(d: EnvDay, i: number): string {
  const r = rowRng(d.di, i, 12);
  const pj = r() < 0.85; const pf = person(r); const desc = r() < 0.6 ? "Saque do seller" : "Pagamento a fornecedor";
  return `${pj ? `${SUBS[d.sub[i]!]!.nome} Ltda` : pf} ${desc}`;
}

/** O saque do dia para a conta bancária da empresa (sai no extrato como Pix enviado). */
/** Tarifa do saque para a conta da empresa no vitrine (a mesma de cada saque do Extrato). */
export const SAQUE_TARIFA: number = FEES.saque;

function saqueRow(k: number): Envio {
  const a = dayAgg(k), di = absDay(k);
  const r = rowRng(di, 0, 21);
  return {
    id: `saq_${di}`, criadoEm: a.saque.at.toISOString(), subconta: null,
    favorecido: { nome: COMPANY.nome, doc: COMPANY.doc, banco: COMPANY.banco }, destinoTipo: "conta_propria", destino: COMPANY.destino,
    valor: a.saque.valor, tarifa: FEES.saque, status: "concluido", motivo: null, e2e: e2e(r, "18236120", a.saque.at),
    descricao: "Saque para a conta da empresa", criadoPor: "Paula Nogueira", aprovadoPor: ["Rafael Mendes", "Ana Ribeiro"], aprovacoesPrecisa: 2,
  };
}

/** Envios acima da alçada esperando aprovação agora (ainda não saíram do saldo). */
const FRESH: Envio[] = ([[12, 248_900, "Paula Nogueira", 1], [38, 86_420.5, "Chave de API produção", 0], [74, 61_300, "Ana Ribeiro", 0], [140, 212_480.9, "Chave de API produção", 1]] as const).map(([min, valor, criadoPor, ja], i) => {
  const r = rowRng(absDay(0), i, 31);
  const sub = SUBS[pickSub(r())]!;
  return {
    id: `env_now${i}${code(r, 6).toLowerCase()}`, criadoEm: new Date(NOW.getTime() - min * 60_000).toISOString(), subconta: sub,
    favorecido: { nome: `${sub.nome} Ltda`, doc: cnpjMask(r), banco: pick(r, BANKS).nome }, destinoTipo: "chave", destino: cnpjMask(r),
    valor, tarifa: FEES.out, status: "aguardando_aprovacao", motivo: null, e2e: null, descricao: "Saque do seller", criadoPor,
    aprovadoPor: ja ? ["Rafael Mendes"] : [], aprovacoesPrecisa: valor > ALCADA.a2 ? 2 : 1,
  } satisfies Envio;
});

/** Dias de envios na tela Transferências. */
export const ENVIOS_DIAS = 40;
const envGrupo = (st: EnvioStatus): EnvioFiltro => (st === "aguardando_aprovacao" ? "aprovar" : st === "processando" || st === "aprovado" ? "andamento" : st === "concluido" ? "concluido" : "falhou");

/** Página de envios dos últimos 40 dias (mais novos primeiro), com contagens e somas. */
export function enviosQuery(p: { f: EnvioFiltro; busca: string; page: number; pageSize: number }): EnviosPage {
  const q = p.busca.trim().toLowerCase();
  const qCents = q ? centsDaBusca(q) : null;
  const counts: Record<EnvioFiltro, number> = { todas: 0, aprovar: 0, andamento: 0, concluido: 0, falhou: 0 };
  const sums = { aprovar: 0, andamento: 0, enviado30: 0, enviado30Cnt: 0 };
  const skip = (p.page - 1) * p.pageSize;
  const rows: Envio[] = [];
  let total = 0;
  const idLike = /[\d_]/.test(q);
  const visit = (get: () => Envio, st: EnvioStatus, cents: number, k: number, quick?: () => string) => {
    const g = envGrupo(st);
    counts.todas++; counts[g]++;
    if (g === "aprovar") sums.aprovar += cents;
    if (g === "andamento") sums.andamento += cents;
    if (g === "concluido" && k < 30) { sums.enviado30 += cents; sums.enviado30Cnt++; }
    if (p.f !== "todas" && g !== p.f) return;
    let row: Envio | null = null;
    if (q && !(qCents !== null && Math.round(cents) === qCents)) {
      if (!idLike && quick) { if (!quick().toLowerCase().includes(q)) return; }
      else {
      row = get();
      const hay = [row.id, row.e2e, row.favorecido.nome, row.descricao, row.destino].filter(Boolean).map((x) => String(x).toLowerCase());
      if (!hay.some((h) => h.includes(q))) return;
      }
    }
    if (total >= skip && rows.length < p.pageSize) rows.push(row ?? get());
    total++;
  };
  for (let k = 0; k < ENVIOS_DIAS; k++) {
    const d = envDay(k);
    const saque = dayAgg(k).saque;
    const extras: Array<{ at: number; row: Envio }> = [{ at: saque.at.getTime(), row: saqueRow(k) }];
    if (k === 0) for (const e of FRESH) extras.push({ at: Date.parse(e.criadoEm), row: e });
    extras.sort((x, y) => y.at - x.at);
    let x = 0;
    for (let i = d.n - 1; i >= -1; i--) {
      const t = i >= 0 ? d.t[i]! : -Infinity;
      while (x < extras.length && extras[x]!.at >= t) { const e = extras[x++]!.row; visit(() => e, e.status, Math.round(e.valor * 100), k); }
      if (i < 0) break;
      const f = d.fail[i]!;
      const st: EnvioStatus = f === 1 ? "falhou" : f === 2 ? "cancelado" : k === 0 && NOW.getTime() - t < 4 * 60_000 ? "processando" : "concluido";
      visit(() => envRow(d, i), st, d.cents[i]!, k, () => envFav(d, i));
    }
  }
  return { rows, total, all: counts.todas, counts, sums: { aprovar: sums.aprovar / 100, andamento: sums.andamento / 100, enviado30: sums.enviado30 / 100, enviado30Cnt: sums.enviado30Cnt } };
}

/** Saques para a conta da empresa (um por dia), do mais novo ao mais velho: a tela Sacar do vitrine. */
export function saquesVitrine(dias = ENVIOS_DIAS): Envio[] {
  return Array.from({ length: dias }, (_, k) => saqueRow(k));
}

/* ── extrato ───────────────────────────────────────────────────────── */

/** Tipos de linha do extrato do vitrine. */
const K_IN = 0, K_DEV = 1, K_ENV = 2, K_SAQ = 3, K_FEE = 4, K_MED = 5;
interface LancDay {
  k: number; di: number; n: number;
  t: Float64Array; kind: Uint8Array; ref: Int32Array;
  /** Valor com sinal e saldo depois da linha, em centavos. */
  val: Float64Array; saldo: Float64Array; sub: Uint16Array;
}
const lancCache = new Map<number, LancDay>();
function lancDay(k: number): LancDay {
  const hit = lancCache.get(k); if (hit) return hit;
  const a = dayAgg(k), di = absDay(k), cd = cobDay(k), ed = envDay(k);
  const tt: number[] = [], kk: number[] = [], rr: number[] = [], vv: number[] = [], ss: number[] = [];
  const push = (t: number, kind: number, ref: number, val: number, sub: number) => { tt.push(t); kk.push(kind); rr.push(ref); vv.push(val); ss.push(sub); };
  for (let i = 0; i < cd.n; i++) {
    if (cd.pay[i]! > 0) push(cd.pay[i]!, K_IN, i, cd.cents[i]!, cd.sub[i]!);
    if (cd.devCents[i]! > 0) push(cd.devAt[i]!, K_DEV, i, -cd.devCents[i]!, cd.sub[i]!);
  }
  for (let i = 0; i < ed.n; i++) if (!ed.fail[i]) push(ed.t[i]!, K_ENV, i, -ed.cents[i]!, ed.sub[i]!);
  push(a.saque.at.getTime(), K_SAQ, 0, -Math.round(a.saque.valor * 100), PRINCIPAL);
  a.feeLines.forEach((f, j) => push(a.start.getTime() + f.hour * HOUR + HOUR - 1000, K_FEE, j, -Math.round(f.valor * 100), PRINCIPAL));
  a.medLines.forEach((m, j) => push(m.at.getTime(), K_MED, j, -Math.round(m.amount * 100), SUB_INDEX.get(m.sub) ?? PRINCIPAL));
  const order = Array.from({ length: tt.length }, (_, i) => i).sort((x, y) => tt[x]! - tt[y]! || x - y);
  const n = order.length;
  const d: LancDay = { k, di, n, t: new Float64Array(n), kind: new Uint8Array(n), ref: new Int32Array(n), val: new Float64Array(n), saldo: new Float64Array(n), sub: new Uint16Array(n) };
  let saldo = Math.round(a.saldoIni * 100);
  order.forEach((o, pos) => {
    d.t[pos] = tt[o]!; d.kind[pos] = kk[o]!; d.ref[pos] = rr[o]!; d.val[pos] = vv[o]!; d.sub[pos] = ss[o]!;
    saldo += vv[o]!; d.saldo[pos] = saldo;
  });
  lancCache.set(k, d);
  return d;
}
const lancGrupo = (kind: number): LancGrupo => (kind === K_IN ? "entrada" : kind === K_FEE ? "taxa" : kind === K_MED ? "med" : "saida");
function conc(d: LancDay, pos: number): Conciliacao {
  if (d.k === 0 || (d.k === 1 && NOW.getHours() < 6)) return "wait";
  return rowRng(d.di, pos, 41)() < 0.0004 ? "diff" : "ok";
}

function lancRow(d: LancDay, pos: number): Lancamento {
  const kind = d.kind[pos]!, ref = d.ref[pos]!;
  const at = new Date(d.t[pos]!);
  const valor = d.val[pos]! / 100;
  const sub = d.sub[pos] === PRINCIPAL ? null : SUBS[d.sub[pos]!] ?? null;
  const c = conc(d, pos);
  const base = { id: `lanc_${d.di}_${pos}`, at: at.toISOString(), valor, saldoApos: d.saldo[pos]! / 100, subconta: sub, conciliacao: c } as const;
  const linha = (pending: boolean) => [
    { label: "Criado", at: new Date(at.getTime() - 2_000).toISOString() },
    { label: "Processado na instituição", at: pending ? null : new Date(at.getTime() + 1_400).toISOString() },
    { label: "Liquidado", at: pending ? null : new Date(at.getTime() + 2_100).toISOString() },
  ];
  if (kind === K_IN || kind === K_DEV) {
    const cob = cobRow(cobDay(d.k), ref);
    const tipo: LancTipo = kind === K_IN ? "pix_in" : "devolucao_out";
    return {
      ...base, tipo, descricao: kind === K_IN ? "Pix recebido de cobrança" : "Devolução ao pagador",
      contraparte: cob.pagador, e2e: kind === K_IN ? cob.e2e : e2e(rowRng(d.di, pos, 42), "18236120", at), externo: cob.externo,
      status: { label: "Concluído", tone: "ok" }, linha: linha(false), origem: { label: "Abrir a cobrança", to: `/pix/cobrancas?venda=${cob.id}` },
    };
  }
  if (kind === K_ENV || kind === K_SAQ) {
    const env = kind === K_ENV ? envRow(envDay(d.k), ref) : saqueRow(d.k);
    const pending = env.status === "processando";
    return {
      ...base, tipo: "pix_out", descricao: env.descricao ?? "Pix enviado", contraparte: env.favorecido, e2e: env.e2e, externo: kind === K_SAQ ? null : `saque_${env.id.slice(-6)}`,
      status: pending ? { label: "Processando", tone: "run" } : { label: "Concluído", tone: "ok" }, linha: linha(pending),
      origem: kind === K_SAQ ? { label: "Abrir Sacar", to: "/financeiro/saques" } : { label: "Abrir as transferências", to: "/pix/transferencias" },
    };
  }
  if (kind === K_FEE) {
    const h = dayAgg(d.k).feeLines[ref]!.hour;
    const hh = String(h).padStart(2, "0");
    return { ...base, tipo: "tarifa", descricao: `Tarifas Pix das ${hh}h às ${hh}h59`, contraparte: null, e2e: null, externo: null, status: { label: "Concluído", tone: "ok" }, origem: { label: "Ver Taxas e limites", to: "/taxas" } };
  }
  const m = dayAgg(d.k).medLines[ref]!;
  return {
    ...base, tipo: "med_bloqueio", descricao: "Bloqueio cautelar por MED", contraparte: { nome: `Pagador ${m.payer}` }, e2e: null, externo: m.id,
    status: { label: "Bloqueado", tone: "warn" }, linha: linha(false), origem: { label: "Abrir o MED", to: "/med" },
  };
}

/** Nome e descrição de uma linha do extrato sem montar a linha (busca por texto). */
function lancTexto(d: LancDay, pos: number): string {
  const kind = d.kind[pos]!, ref = d.ref[pos]!;
  if (kind === K_IN) return `${cobNome(cobDay(d.k), ref)} Pix recebido de cobrança`;
  if (kind === K_DEV) return `${cobNome(cobDay(d.k), ref)} Devolução ao pagador`;
  if (kind === K_ENV) return envFav(envDay(d.k), ref);
  if (kind === K_SAQ) return `${COMPANY.nome} Saque para a conta da empresa`;
  if (kind === K_FEE) return "Tarifas Pix";
  return "Bloqueio cautelar por MED";
}

/** Página do extrato do período, com contagens por tipo e os totais do período (saldo inicial e final). */
export function extratoQuery(p: { from: Date; to: Date; f: ExtratoQuery; page: number; pageSize: number }): ExtratoPage {
  const from = p.from.getTime(), to = p.to.getTime();
  const days = daysIn(p.from, p.to);
  const counts: Record<"todos" | LancGrupo, number> = { todos: 0, entrada: 0, saida: 0, taxa: 0, med: 0 };
  let entradas = 0, saidas = 0, total = 0;
  let saldoIni: number | null = null, saldoFim: number | null = null;
  const subIdx = p.f.subconta === "todas" ? -1 : p.f.subconta === "principal" ? PRINCIPAL : SUB_INDEX.get(p.f.subconta) ?? -2;
  const q = p.f.busca.trim().toLowerCase();
  const qCents = q ? centsDaBusca(q) : null;
  const idLike = /[\d_]/.test(q);
  const skip = (p.page - 1) * p.pageSize;
  const rows: Lancamento[] = [];
  for (const k of days) {
    const d = lancDay(k);
    for (let pos = d.n - 1; pos >= 0; pos--) {
      const t = d.t[pos]!;
      if (t > to) continue;
      if (t < from) { if (saldoIni === null) saldoIni = d.saldo[pos]!; break; }
      if (saldoFim === null) saldoFim = d.saldo[pos]!;
      saldoIni = d.saldo[pos]! - d.val[pos]!;
      const g = lancGrupo(d.kind[pos]!);
      counts.todos++; counts[g]++;
      if (d.val[pos]! >= 0) entradas += d.val[pos]!; else saidas -= d.val[pos]!;
      if (p.f.grupo !== "todos" && g !== p.f.grupo) continue;
      if (subIdx !== -1 && d.sub[pos] !== subIdx) continue;
      if (p.f.conciliacao !== "todas" && conc(d, pos) !== p.f.conciliacao) continue;
      let row: Lancamento | null = null;
      if (q && !(qCents !== null && Math.abs(d.val[pos]!) === qCents)) {
        if (!idLike) { if (!lancTexto(d, pos).toLowerCase().includes(q)) continue; }
        else {
        row = lancRow(d, pos);
        const hay = [row.e2e, row.externo, row.id, row.contraparte?.nome, row.descricao].filter(Boolean).map((x) => String(x).toLowerCase());
        if (!hay.some((h) => h.includes(q))) continue;
        }
      }
      if (total >= skip && rows.length < p.pageSize) rows.push(row ?? lancRow(d, pos));
      total++;
    }
  }
  // Período sem nenhuma linha: o saldo é o do começo do dia mais antigo (ou o de hoje).
  const k0 = days.length ? days[days.length - 1]! : 0;
  const ini = saldoIni ?? Math.round(dayAgg(Math.min(HIST_DAYS - 1, k0)).saldoIni * 100);
  const fim = saldoFim ?? ini;
  return {
    rows, total, all: counts.todos, counts,
    totais: { saldoInicial: ini / 100, entradas: entradas / 100, saidas: saidas / 100, saldoFinal: fim / 100 },
  };
}

/** Todas as linhas do extrato que batem com o filtro (exportação), até `max`. */
export function extratoExport(from: Date, to: Date, f: ExtratoQuery, max: number): { rows: Lancamento[]; total: number } {
  const r = extratoQuery({ from, to, f, page: 1, pageSize: max });
  return { rows: r.rows, total: r.total };
}

/** Últimas linhas de hoje (Pix recebidos e enviados), para a Visão geral. */
export function ultimosMovimentos(n: number): Lancamento[] {
  const d = lancDay(0);
  const out: Lancamento[] = [];
  for (let pos = d.n - 1; pos >= 0 && out.length < n; pos--) if (d.kind[pos] === K_IN || d.kind[pos] === K_ENV || d.kind[pos] === K_SAQ) out.push(lancRow(d, pos));
  return out;
}

/** Entradas e saídas Pix de hoje, por hora (o gráfico "24h" da Visão geral). */
export function hojePorHora(): { in: number[]; out: number[] } {
  const d = lancDay(0);
  const inn = Array.from({ length: 24 }, () => 0), out = Array.from({ length: 24 }, () => 0);
  for (let pos = 0; pos < d.n; pos++) {
    const h = new Date(d.t[pos]!).getHours(), kind = d.kind[pos]!;
    if (kind === K_IN) inn[h] += d.val[pos]!;
    else if (kind === K_ENV || kind === K_SAQ || kind === K_DEV) out[h] -= d.val[pos]!;
  }
  return { in: inn.map((c) => c / 100), out: out.map((c) => c / 100) };
}

/** Confere que o vitrine fecha (usado pelo teste): entradas, saídas Pix e saldo de hoje iguais aos da Visão geral. */
export function conferenciaDeHoje() {
  const d = lancDay(0);
  let inn = 0, inCnt = 0, out = 0, outCnt = 0;
  for (let pos = 0; pos < d.n; pos++) {
    const kind = d.kind[pos]!;
    if (kind === K_IN) { inn += d.val[pos]!; inCnt++; }
    if (kind === K_ENV || kind === K_SAQ || kind === K_DEV) { out -= d.val[pos]!; outCnt++; }
  }
  return { in: inn / 100, inCnt, out: out / 100, outCnt, saldo: d.saldo[d.n - 1]! / 100, anchor: ANCHOR };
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
