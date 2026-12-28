/**
 * CoinPag Sub — regras PURAS do dinheiro e da API (sem Deno, para o vitest importar; testes em
 * `src/test/sub-core.test.ts`): validação dos pedidos de cobrança/devolução/envio, tradução dos erros do banco,
 * BR Code do ambiente de teste, assinatura HMAC das rotas de dinheiro, idempotência e limite por minuto.
 */

export type SubEnv = "producao" | "teste";

export interface ApiError { status: number; codigo: string; mensagem: string; campos?: { campo: string; codigo: string }[]; retryAfter?: number }
export type Result<T> = { ok: true; data: T; status?: number } | ({ ok: false } & ApiError);

export const fail = (status: number, codigo: string, mensagem: string, campos?: ApiError["campos"]): { ok: false } & ApiError =>
  ({ ok: false, status, codigo, mensagem, ...(campos?.length ? { campos } : {}) });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EXTERNAL_ID_RE = /^[A-Za-z0-9._:-]{1,64}$/;

/** Teto de uma cobrança/envio na Sub: R$ 1.000.000,00 (o banco aceita até R$ 1 bi; a empresa ainda tem os limites dela). */
export const MAX_CENTS = 100_000_000;

const onlyDigits = (v: string) => v.replace(/\D/g, "");
function validCpf(d: string): boolean {
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dig = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dig(9) === Number(d[9]) && dig(10) === Number(d[10]);
}
function validCnpj(d: string): boolean {
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}
export const validDocument = (raw: string) => { const d = onlyDigits(raw); return d.length === 11 ? validCpf(d) : d.length === 14 ? validCnpj(d) : false; };

/* ── Cobrança ─────────────────────────────────────────────────────── */

export interface ChargeInput {
  tipo: "imediata" | "vencimento";
  valor: number;
  expiracao_segundos: number;
  subconta_id: string | null;
  id_externo: string | null;
  devedor: { nome: string; documento: string } | null;
  mensagem_pagador: string | null;
  info_adicionais: { nome: string; valor: string }[];
  metadados: Record<string, unknown> | null;
  vencimento: string | null;
  validade_apos_vencimento_dias: number | null;
  multa: { modalidade: "percentual" | "fixo"; valor: number } | null;
  juros: { modalidade: "percentual" | "fixo"; valor: number } | null;
  desconto: { modalidade: "percentual" | "fixo"; valor: number } | null;
  abatimento: { modalidade: "percentual" | "fixo"; valor: number } | null;
  split_regra_id: string | null;
}

function encargo(v: unknown, campo: string, erros: ApiError["campos"] & object): ChargeInput["multa"] {
  if (v == null) return null;
  if (!isObj(v) || (v.modalidade !== "percentual" && v.modalidade !== "fixo") || !isInt(v.valor) || v.valor <= 0 || v.valor > (v.modalidade === "percentual" ? 10000 : MAX_CENTS)) {
    erros.push({ campo, codigo: "formato_invalido" });
    return null;
  }
  return { modalidade: v.modalidade, valor: v.valor };
}

/** Confere o corpo de `POST /v1/pix/cobrancas` (e `-vencimento`, com `tipo` = vencimento). Valores em centavos inteiros. */
export function parseChargeInput(body: unknown, tipo: "imediata" | "vencimento" = "imediata", today = new Date().toISOString().slice(0, 10)): Result<ChargeInput> {
  if (!isObj(body)) return fail(400, "json_invalido", "O corpo precisa ser um objeto JSON.");
  const erros: { campo: string; codigo: string }[] = [];
  const valor = body.valor;
  if (valor === undefined) erros.push({ campo: "valor", codigo: "campo_obrigatorio" });
  else if (!isInt(valor) || valor < 1 || valor > MAX_CENTS) erros.push({ campo: "valor", codigo: "formato_invalido" });
  const exp = body.expiracao_segundos ?? 3600;
  if (tipo === "imediata" && (!isInt(exp) || exp < 60 || exp > 2_592_000)) erros.push({ campo: "expiracao_segundos", codigo: "formato_invalido" });
  const sub = body.subconta_id ?? null;
  if (sub !== null && (typeof sub !== "string" || !UUID_RE.test(sub))) erros.push({ campo: "subconta_id", codigo: "formato_invalido" });
  const ext = body.id_externo ?? null;
  if (ext !== null && (typeof ext !== "string" || !EXTERNAL_ID_RE.test(ext))) erros.push({ campo: "id_externo", codigo: "formato_invalido" });
  let devedor: ChargeInput["devedor"] = null;
  if (body.devedor != null) {
    const d = body.devedor;
    if (!isObj(d) || typeof d.nome !== "string" || d.nome.trim().length < 2 || d.nome.length > 200 || typeof d.documento !== "string" || !validDocument(d.documento)) {
      erros.push({ campo: "devedor", codigo: "formato_invalido" });
    } else devedor = { nome: d.nome.trim(), documento: onlyDigits(d.documento) };
  }
  if (tipo === "vencimento" && !devedor && !erros.some((e) => e.campo === "devedor")) erros.push({ campo: "devedor", codigo: "campo_obrigatorio" });
  const msg = body.mensagem_pagador ?? null;
  if (msg !== null && (typeof msg !== "string" || msg.length > 140)) erros.push({ campo: "mensagem_pagador", codigo: "formato_invalido" });
  const info: ChargeInput["info_adicionais"] = [];
  if (body.info_adicionais != null) {
    if (!Array.isArray(body.info_adicionais) || body.info_adicionais.length > 50) erros.push({ campo: "info_adicionais", codigo: "formato_invalido" });
    else for (const it of body.info_adicionais) {
      if (!isObj(it) || typeof it.nome !== "string" || typeof it.valor !== "string" || !it.nome || it.nome.length > 50 || it.valor.length > 200) { erros.push({ campo: "info_adicionais", codigo: "formato_invalido" }); break; }
      info.push({ nome: it.nome, valor: it.valor });
    }
  }
  let meta: Record<string, unknown> | null = null;
  if (body.metadados != null) {
    if (!isObj(body.metadados) || JSON.stringify(body.metadados).length > 4096) erros.push({ campo: "metadados", codigo: "formato_invalido" });
    else meta = body.metadados;
  }
  let venc: string | null = null;
  let validade: number | null = null;
  if (tipo === "vencimento") {
    const v = body.vencimento;
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) erros.push({ campo: "vencimento", codigo: "formato_invalido" });
    else if (v < today) erros.push({ campo: "vencimento", codigo: "data_no_passado" });
    else venc = v;
    const va = body.validade_apos_vencimento_dias ?? 30;
    if (!isInt(va) || va < 0 || va > 365) erros.push({ campo: "validade_apos_vencimento_dias", codigo: "formato_invalido" });
    else validade = va;
  }
  const multa = tipo === "vencimento" ? encargo(body.multa, "multa", erros) : null;
  const juros = tipo === "vencimento" ? encargo(body.juros, "juros", erros) : null;
  const desconto = tipo === "vencimento" ? encargo(body.desconto, "desconto", erros) : null;
  const abatimento = tipo === "vencimento" ? encargo(body.abatimento, "abatimento", erros) : null;
  let split: string | null = null;
  if (body.split != null) {
    const s = body.split;
    // Aceita o id da regra (uuid) ou o id público que aparece na tela de Split (sr_ + 12).
    if (!isObj(s) || typeof s.regra_id !== "string" || !(UUID_RE.test(s.regra_id) || /^sr_[0-9a-f]{12}$/.test(s.regra_id))) erros.push({ campo: "split", codigo: "formato_invalido" });
    else split = s.regra_id;
  }
  if (erros.length) return fail(400, erros[0].codigo === "campo_obrigatorio" ? "campo_obrigatorio" : "formato_invalido", "Confira os campos do pedido.", erros);
  return {
    ok: true,
    data: {
      tipo, valor: valor as number, expiracao_segundos: exp as number, subconta_id: sub as string | null, id_externo: ext as string | null, devedor,
      mensagem_pagador: msg as string | null, info_adicionais: info, metadados: meta, vencimento: venc, validade_apos_vencimento_dias: validade,
      multa, juros, desconto, abatimento, split_regra_id: split,
    },
  };
}

/* ── Devolução ───────────────────────────────────────────────────── */

export const REFUND_REASONS = ["produto_nao_entregue", "pedido_do_cliente", "cobranca_duplicada", "fraude", "outro"] as const;

export function parseRefundInput(body: unknown): Result<{ valor: number; motivo: string; descricao: string | null }> {
  if (!isObj(body)) return fail(400, "json_invalido", "O corpo precisa ser um objeto JSON.");
  const erros: { campo: string; codigo: string }[] = [];
  if (!isInt(body.valor) || body.valor < 1 || body.valor > MAX_CENTS) erros.push({ campo: "valor", codigo: body.valor === undefined ? "campo_obrigatorio" : "formato_invalido" });
  const motivo = body.motivo ?? "pedido_do_cliente";
  if (typeof motivo !== "string" || !(REFUND_REASONS as readonly string[]).includes(motivo)) erros.push({ campo: "motivo", codigo: "formato_invalido" });
  const desc = body.descricao ?? null;
  if (desc !== null && (typeof desc !== "string" || desc.length > 140)) erros.push({ campo: "descricao", codigo: "formato_invalido" });
  if (erros.length) return fail(400, erros[0].codigo, "Confira os campos do pedido.", erros);
  return { ok: true, data: { valor: body.valor as number, motivo: motivo as string, descricao: desc as string | null } };
}

/* ── Envio ───────────────────────────────────────────────────────── */

export type Destino =
  | { tipo: "chave"; chave: string }
  | { tipo: "qrcode"; pix_copia_e_cola: string };

export interface TransferInput {
  subconta_id: string | null;
  valor: number | null;
  descricao: string | null;
  id_externo: string | null;
  destino: Destino;
  exigir_documento: string | null;
}

/** Chave Pix no formato do DICT: CPF/CNPJ só números, e-mail, +55 telefone, aleatória (UUID). */
export function normalizePixKey(raw: string): string | null {
  const k = raw.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return k.toLowerCase();
  if (/^\+[1-9]\d{10,13}$/.test(k)) return k;
  if (k.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)) return k.toLowerCase();
  const d = onlyDigits(k);
  if (/^[\d.\-/\s]+$/.test(k) && (d.length === 11 || d.length === 14) && validDocument(d)) return d;
  return null;
}

/** Lê o valor fixo de um BR Code (campo 54) e confere o CRC. `null` = QR sem valor ou inválido. */
export function brCodeInfo(code: string): { valid: boolean; amountCents: number | null } {
  const c = code.trim();
  if (c.length < 30 || c.length > 512 || !/^000201/.test(c)) return { valid: false, amountCents: null };
  const body = c.slice(0, -4);
  if (crc16(body) !== c.slice(-4).toUpperCase()) return { valid: false, amountCents: null };
  let i = 0; let amount: number | null = null;
  while (i + 4 <= body.length - 4) {
    const id = body.slice(i, i + 2); const len = Number(body.slice(i + 2, i + 4));
    if (!Number.isFinite(len)) return { valid: false, amountCents: null };
    const val = body.slice(i + 4, i + 4 + len);
    if (id === "54" && /^\d+(\.\d{1,2})?$/.test(val)) { const [r, cc = "0"] = val.split("."); amount = Number(r) * 100 + Number(cc.padEnd(2, "0")); }
    if (id === "63") break;
    i += 4 + len;
  }
  return { valid: true, amountCents: amount };
}

export function parseTransferInput(body: unknown): Result<TransferInput> {
  if (!isObj(body)) return fail(400, "json_invalido", "O corpo precisa ser um objeto JSON.");
  const erros: { campo: string; codigo: string }[] = [];
  const sub = body.subconta_id ?? null;
  if (sub !== null && (typeof sub !== "string" || !UUID_RE.test(sub))) erros.push({ campo: "subconta_id", codigo: "formato_invalido" });
  const valor = body.valor ?? null;
  if (valor !== null && (!isInt(valor) || valor < 1 || valor > MAX_CENTS)) erros.push({ campo: "valor", codigo: "formato_invalido" });
  const desc = body.descricao ?? null;
  if (desc !== null && (typeof desc !== "string" || desc.length > 140)) erros.push({ campo: "descricao", codigo: "formato_invalido" });
  const ext = body.id_externo ?? null;
  if (ext !== null && (typeof ext !== "string" || !EXTERNAL_ID_RE.test(ext))) erros.push({ campo: "id_externo", codigo: "formato_invalido" });
  const exig = body.exigir_documento ?? null;
  if (exig !== null && (typeof exig !== "string" || !validDocument(exig))) erros.push({ campo: "exigir_documento", codigo: "formato_invalido" });
  let destino: Destino | null = null;
  const d = body.destino;
  if (!isObj(d)) erros.push({ campo: "destino", codigo: "campo_obrigatorio" });
  else if (d.tipo === "chave") {
    const k = typeof d.chave === "string" ? normalizePixKey(d.chave) : null;
    if (!k) erros.push({ campo: "destino.chave", codigo: "chave_invalida" }); else destino = { tipo: "chave", chave: k };
  } else if (d.tipo === "qrcode") {
    const q = typeof d.pix_copia_e_cola === "string" ? d.pix_copia_e_cola.trim() : "";
    const info = brCodeInfo(q);
    if (!info.valid) erros.push({ campo: "destino.pix_copia_e_cola", codigo: "qrcode_invalido" });
    else {
      destino = { tipo: "qrcode", pix_copia_e_cola: q };
      if (info.amountCents != null && valor != null && valor !== info.amountCents) erros.push({ campo: "valor", codigo: "valor_diverge_do_qrcode" });
    }
  } else if (d.tipo === "dados_bancarios") {
    erros.push({ campo: "destino.tipo", codigo: "nao_suportado" });
  } else erros.push({ campo: "destino.tipo", codigo: "formato_invalido" });
  if (destino?.tipo === "chave" && valor === null) erros.push({ campo: "valor", codigo: "campo_obrigatorio" });
  if (erros.length) {
    const first = erros[0].codigo;
    return fail(first === "valor_diverge_do_qrcode" ? 422 : 400, first === "nao_suportado" ? "destino_nao_suportado" : first === "valor_diverge_do_qrcode" ? first : erros[0].codigo === "campo_obrigatorio" ? "campo_obrigatorio" : "formato_invalido",
      first === "nao_suportado" ? "Envio por dados bancários ainda não está disponível: use chave Pix ou QR Code." : "Confira os campos do pedido.", erros);
  }
  return { ok: true, data: { subconta_id: sub as string | null, valor: valor as number | null, descricao: desc as string | null, id_externo: ext as string | null, destino: destino!, exigir_documento: exig ? onlyDigits(exig as string) : null } };
}

/** Faixas do ambiente de teste (iguais às da Efí): até R$ 10 conclui; R$ 10,01 a R$ 20 falha por webhook; acima falha na hora. */
export function sandboxTransferOutcome(cents: number): "concluido" | "falha_depois" | "falha_agora" {
  return cents <= 1000 ? "concluido" : cents <= 2000 ? "falha_depois" : "falha_agora";
}

/* ── Erros do banco → API ─────────────────────────────────────────── */

const DB_ERRORS: Record<string, [number, string]> = {
  saldo_insuficiente: [422, "Saldo insuficiente."],
  empresa_nao_aprovada: [403, "A empresa só opera em produção depois da aprovação do cadastro. Use o ambiente de teste."],
  conta_bloqueada: [403, "A conta da empresa está bloqueada."],
  subconta_invalida: [422, "Subconta não encontrada ou não está ativa."],
  split_invalido: [422, "Regra de split não encontrada nesta conta e neste ambiente."],
  split_pausado: [422, "A regra de split está pausada. Reative em Split ou crie a cobrança sem ela."],
  subconta_bloqueada: [403, "A subconta está bloqueada para envios."],
  documento_invalido: [400, "Documento do devedor inválido."],
  id_externo_repetido: [409, "Já existe uma operação com este id_externo."],
  nao_encontrado: [404, "Não encontrado."],
  valor_acima_do_devolvivel: [422, "O valor passa do que ainda pode ser devolvido deste Pix."],
  prazo_de_devolucao_expirado: [422, "O prazo de 90 dias para devolver este Pix terminou."],
  estado_invalido: [409, "A operação não pode ser feita na situação atual."],
  limite_transacao_excedido: [422, "O valor passa do limite por transação."],
  limite_diario_excedido: [422, "O valor passa do limite diário de envios."],
  limite_noturno_excedido: [422, "O valor passa do limite de envios no período noturno."],
  favorecido_bloqueado: [422, "Este favorecido está bloqueado."],
  aprovacao_propria: [403, "Quem criou o envio não pode aprová-lo."],
  alcada_insuficiente: [403, "Sua alçada não cobre o valor deste envio."],
  ja_aprovado: [409, "Você já aprovou este envio."],
  aprovacao_expirada: [409, "O prazo de aprovação deste envio terminou."],
  saque_chave_cpf: [422, "O saque vai para a conta da empresa: use uma chave Pix do CNPJ, e-mail, telefone ou aleatória da empresa, não um CPF."],
  saque_chave_outro_cnpj: [422, "Esta chave Pix é de outro CNPJ. O saque só vai para uma chave da própria empresa."],
  saque_chave_invalida: [422, "Chave Pix não encontrada entre as cadastradas pelo dono da conta."],
  saque_sem_cnpj: [422, "O CNPJ da empresa não está no cadastro. Fale com o suporte."],
  saque_invalido: [400, "Pedido de saque inválido."],
};

/** Erro de RPC do PostgREST (mensagem da exceção do banco) → erro da API. Nunca devolve texto interno. */
export function translateDbError(err: { message?: string; code?: string } | null | undefined): { ok: false } & ApiError {
  const msg = (err?.message ?? "").trim();
  if (/^reautentica/i.test(msg)) return fail(401, "senha_recente", "Confirme sua senha para continuar.");
  const key = Object.keys(DB_ERRORS).find((k) => msg === k || msg.startsWith(k + " ") || msg.startsWith(k + ":"));
  if (key) return fail(DB_ERRORS[key][0], key, DB_ERRORS[key][1]);
  if (err?.code === "42501") {
    if (/papel/.test(msg)) return fail(403, "escopo_insuficiente", "Seu papel na empresa não permite esta ação.");
    return fail(403, "proibido", "Sem permissão para esta ação.");
  }
  if (err?.code === "23505") return fail(409, "conflito", "Operação repetida.");
  if (err?.code === "22023" || err?.code === "22P02") return fail(400, "formato_invalido", "Pedido inválido.");
  return fail(500, "erro_interno", "Erro interno. Tente de novo; se continuar, fale com o suporte com o X-Request-Id.");
}

/* ── BR Code do ambiente de teste ─────────────────────────────────── */

const tlv = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;
export function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** BR Code de TESTE: formato certo, recebedor "COINPAG SUB TESTE" e endereço `.invalid`, não paga nada em banco nenhum. */
export function sandboxBrCode(amountCents: number, txid: string): string {
  const valor = `${Math.floor(amountCents / 100)}.${String(amountCents % 100).padStart(2, "0")}`;
  const body = [
    tlv("00", "01"), tlv("01", "12"),
    tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("25", `sandbox.coinpag.invalid/qr/${txid.slice(0, 32)}`)),
    tlv("52", "0000"), tlv("53", "986"), tlv("54", valor), tlv("58", "BR"),
    tlv("59", "COINPAG SUB TESTE"), tlv("60", "SAO PAULO"), tlv("62", tlv("05", "***")),
  ].join("") + "6304";
  return body + crc16(body);
}

/** e2e de teste no formato do BC (E + ISPB 8 + data/hora 12 + 11 aleatórios) com ISPB 00000000. */
export function sandboxE2e(now = new Date(), rand = () => Math.random()): string {
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  const stamp = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}${p(now.getUTCHours())}${p(now.getUTCMinutes())}`;
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  let tail = ""; for (let i = 0; i < 11; i++) tail += abc[Math.floor(rand() * abc.length)];
  return `E00000000${stamp}${tail}`;
}

/* ── API: assinatura, idempotência e limite ───────────────────────── */

/** Texto assinado nas rotas de dinheiro: `timestamp.METODO.caminho_com_query.sha256_hex(corpo)`. */
export const signingString = (ts: string, method: string, pathWithQuery: string, bodySha256Hex: string) =>
  `${ts}.${method.toUpperCase()}.${pathWithQuery}.${bodySha256Hex}`;

/** Lê `v1=<hex>` de X-CPS-Signature e confere a janela de 5 min do X-CPS-Timestamp. */
export function parseSignatureHeaders(ts: string | null, sig: string | null, nowSeconds = Math.floor(Date.now() / 1000)): Result<{ ts: string; v1: string }> {
  if (!ts || !sig) return fail(401, "assinatura_invalida", "Rotas que movem dinheiro exigem X-CPS-Timestamp e X-CPS-Signature.");
  if (!/^\d{10}$/.test(ts) || Math.abs(nowSeconds - Number(ts)) > 300) return fail(401, "assinatura_invalida", "X-CPS-Timestamp fora da janela de 5 minutos.");
  const m = sig.match(/(?:^|,)\s*v1=([0-9a-f]{64})\s*(?:,|$)/i);
  if (!m) return fail(401, "assinatura_invalida", "X-CPS-Signature precisa ser v1=<hex>.");
  return { ok: true, data: { ts, v1: m[1].toLowerCase() } };
}

export const IDEMPOTENCY_RE = /^[A-Za-z0-9_.:-]{10,64}$/;

/** Balde de fichas por minuto (contador por janela). Devolve se passa e os cabeçalhos RateLimit-*. */
export function rateWindow(count: number, limit: number, windowStartMs: number, nowMs: number, windowMs = 60_000) {
  const reset = Math.max(0, Math.ceil((windowStartMs + windowMs - nowMs) / 1000));
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), reset, headers: { "RateLimit-Limit": String(limit), "RateLimit-Remaining": String(Math.max(0, limit - count)), "RateLimit-Reset": String(reset) } };
}

/** Grupo de limite da rota (api.md 8), por minuto. */
export function rateGroup(method: string, route: string): { group: string; perMinute: number } {
  if (route === "/v1/oauth/token") return { group: "token", perMinute: 30 };
  if (method === "GET") return { group: "consulta", perMinute: 6000 };
  if (route.startsWith("/v1/pix/lotes")) return { group: "lotes", perMinute: 5 };
  if (route.startsWith("/v1/pix/envios") || route.includes("/devolucoes")) return { group: "envio", perMinute: 1200 };
  return { group: "escrita", perMinute: 3000 };
}

/* ── Máscara para os logs ─────────────────────────────────────────── */

const SENSITIVE_KEYS = /^(documento|cpf|cnpj|chave|pix_copia_e_cola|client_secret|secret|segredo|senha|password|token|access_token|authorization|exigir_documento)$/i;

/** Copia o corpo para o log trocando documento, chave, QR e segredos por máscara; corta strings e profundidade. */
export function maskForLog(v: unknown, depth = 0): unknown {
  if (depth > 5) return "[…]";
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => maskForLog(x, depth + 1));
  if (isObj(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v).slice(0, 50)) {
      if (SENSITIVE_KEYS.test(k) && x != null) out[k] = typeof x === "string" ? `***${x.length > 8 ? x.slice(-2) : ""}` : "***";
      else out[k] = maskForLog(x, depth + 1);
    }
    return out;
  }
  if (typeof v === "string") return v.length > 200 ? v.slice(0, 200) + "…" : v.replace(/\b\d{11}\b|\b\d{14}\b/g, "***");
  return v;
}

/* ── Lote ────────────────────────────────────────────────────────── */

export type KeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
/** Tipo da chave JÁ normalizada por `normalizePixKey`. */
export function keyTypeOf(k: string): KeyType {
  if (/^[0-9a-f]{8}-/.test(k)) return "aleatoria";
  if (k.startsWith("+")) return "telefone";
  if (k.includes("@")) return "email";
  return k.length === 14 ? "cnpj" : "cpf";
}

export interface BatchRowIn { linha?: unknown; chave?: unknown; valor?: unknown; descricao?: unknown; id_externo?: unknown }
export interface BatchItem { line: number; amount_cents: number | null; dest_key_type: KeyType | null; dest_value: string; description: string | null; external_id: string | null; errors: { campo: string; codigo: string }[] }

export const BATCH_MAX_ITEMS = 1000;

/**
 * Confere as linhas do lote no servidor (o navegador também confere, mas quem vale é aqui): chave no formato do DICT,
 * valor em centavos inteiros, descrição até 140, id_externo único no arquivo. Linha com erro fica no lote como inválida.
 */
export function validateBatchRows(rows: unknown): Result<{ items: BatchItem[]; validos: number; invalidos: number; total: number }> {
  if (!Array.isArray(rows) || rows.length === 0) return fail(400, "campo_obrigatorio", "O lote precisa de pelo menos uma linha.", [{ campo: "itens", codigo: "campo_obrigatorio" }]);
  if (rows.length > BATCH_MAX_ITEMS) return fail(400, "lote_grande_demais", `O lote aceita até ${BATCH_MAX_ITEMS} linhas por envio.`);
  const seenExt = new Set<string>();
  const items: BatchItem[] = rows.map((r: BatchRowIn, i) => {
    const errors: { campo: string; codigo: string }[] = [];
    const line = isInt(r?.linha) && (r.linha as number) >= 1 && (r.linha as number) <= BATCH_MAX_ITEMS ? (r.linha as number) : i + 1;
    const key = typeof r?.chave === "string" ? normalizePixKey(r.chave) : null;
    if (!key) errors.push({ campo: "chave", codigo: "chave_invalida" });
    const amount = isInt(r?.valor) && (r.valor as number) >= 1 && (r.valor as number) <= MAX_CENTS ? (r.valor as number) : null;
    if (amount == null) errors.push({ campo: "valor", codigo: "formato_invalido" });
    const desc = typeof r?.descricao === "string" ? r.descricao.trim().slice(0, 140) || null : null;
    let ext: string | null = null;
    if (r?.id_externo != null && r.id_externo !== "") {
      if (typeof r.id_externo !== "string" || !EXTERNAL_ID_RE.test(r.id_externo)) errors.push({ campo: "id_externo", codigo: "formato_invalido" });
      else if (seenExt.has(r.id_externo)) errors.push({ campo: "id_externo", codigo: "id_externo_repetido" });
      else { ext = r.id_externo; seenExt.add(ext); }
    }
    return { line, amount_cents: amount, dest_key_type: key ? keyTypeOf(key) : null, dest_value: key ?? "", description: desc, external_id: ext, errors };
  });
  const lines = new Set<number>();
  for (const it of items) { if (lines.has(it.line)) it.errors.push({ campo: "linha", codigo: "linha_repetida" }); lines.add(it.line); }
  const ok = items.filter((x) => !x.errors.length);
  return { ok: true, data: { items, validos: ok.length, invalidos: items.length - ok.length, total: ok.reduce((s, x) => s + (x.amount_cents ?? 0), 0) } };
}

/* ── Rotas da API ────────────────────────────────────────────────── */

export interface RouteDef { method: string; pattern: string; name: string; scope: string | null; money: boolean; sandboxOnly?: boolean }

/** As rotas que funcionam nesta versão (api.md 5). 💸 = `money` (assinatura HMAC + IP + escopo de escrita). */
export const API_ROUTES: RouteDef[] = [
  { method: "POST", pattern: "/v1/pix/cobrancas", name: "cobranca_criar", scope: "cobrancas.escrever", money: false },
  { method: "POST", pattern: "/v1/pix/cobrancas-vencimento", name: "cobrancav_criar", scope: "cobrancas.escrever", money: false },
  { method: "GET", pattern: "/v1/pix/cobrancas", name: "cobranca_listar", scope: "cobrancas.ler", money: false },
  { method: "GET", pattern: "/v1/pix/cobrancas/txid/{txid}", name: "cobranca_txid", scope: "cobrancas.ler", money: false },
  { method: "GET", pattern: "/v1/pix/cobrancas/externo/{externo}", name: "cobranca_externo", scope: "cobrancas.ler", money: false },
  { method: "GET", pattern: "/v1/pix/cobrancas/{id}", name: "cobranca_ver", scope: "cobrancas.ler", money: false },
  { method: "POST", pattern: "/v1/pix/cobrancas/{id}/cancelar", name: "cobranca_cancelar", scope: "cobrancas.escrever", money: false },
  { method: "GET", pattern: "/v1/pix/recebidos/{e2e}", name: "recebido_ver", scope: "cobrancas.ler", money: false },
  { method: "POST", pattern: "/v1/pix/recebidos/{e2e}/devolucoes", name: "devolucao_criar", scope: "devolucoes.escrever", money: true },
  { method: "GET", pattern: "/v1/pix/devolucoes/{id}", name: "devolucao_ver", scope: "cobrancas.ler", money: false },
  { method: "POST", pattern: "/v1/pix/envios", name: "envio_criar", scope: "envios.escrever", money: true },
  { method: "GET", pattern: "/v1/pix/envios", name: "envio_listar", scope: "envios.ler", money: false },
  { method: "GET", pattern: "/v1/pix/envios/{id}", name: "envio_ver", scope: "envios.ler", money: false },
  { method: "POST", pattern: "/v1/pix/envios/{id}/cancelar", name: "envio_cancelar", scope: "envios.escrever", money: true },
  { method: "POST", pattern: "/v1/pix/chaves/consultar", name: "chave_consultar", scope: "envios.ler", money: false },
  { method: "POST", pattern: "/v1/pix/lotes", name: "lote_criar", scope: "lotes.escrever", money: true },
  { method: "POST", pattern: "/v1/pix/lotes/{id}/confirmar", name: "lote_confirmar", scope: "lotes.escrever", money: true },
  { method: "GET", pattern: "/v1/pix/lotes/{id}", name: "lote_ver", scope: "envios.ler", money: false },
  { method: "GET", pattern: "/v1/pix/lotes/{id}/itens", name: "lote_itens", scope: "envios.ler", money: false },
  { method: "POST", pattern: "/v1/pix/lotes/{id}/cancelar", name: "lote_cancelar", scope: "lotes.escrever", money: true },
  { method: "GET", pattern: "/v1/saldo", name: "saldo", scope: "saldo.ler", money: false },
  { method: "GET", pattern: "/v1/extrato", name: "extrato", scope: "extrato.ler", money: false },
  { method: "POST", pattern: "/v1/sandbox/cobrancas/{id}/pagar", name: "sandbox_pagar", scope: "cobrancas.escrever", money: false, sandboxOnly: true },
];

/** Caminho da API a partir do endereço da função (`/functions/v1/sub-api/v1/...` ou `/sub-api/v1/...`). */
export function apiPath(pathname: string): string {
  const i = pathname.indexOf("/sub-api");
  const p = i >= 0 ? pathname.slice(i + "/sub-api".length) : pathname;
  return (p || "/").replace(/\/+$/, "") || "/";
}

export function matchRoute(method: string, path: string): { route: RouteDef; params: Record<string, string> } | { route: null; methodNotAllowed: boolean } {
  let pathKnown = false;
  for (const r of API_ROUTES) {
    const pp = r.pattern.split("/"), sp = path.split("/");
    if (pp.length !== sp.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < pp.length; i++) {
      if (pp[i].startsWith("{")) {
        if (!/^[A-Za-z0-9._:-]{1,80}$/.test(sp[i])) { ok = false; break; }
        params[pp[i].slice(1, -1)] = decodeURIComponent(sp[i]);
      } else if (pp[i] !== sp[i]) { ok = false; break; }
    }
    if (!ok) continue;
    // Rota fixa ganha da com parâmetro ("txid/{txid}" antes de "{id}"): a lista já está nessa ordem.
    if (r.method === method) return { route: r, params };
    pathKnown = true;
  }
  return { route: null, methodNotAllowed: pathKnown };
}

/** Cursor opaco das listas: a data do último item (base64url). */
export const encodeCursor = (iso: string) => btoa(iso).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function decodeCursor(c: string | null): string | null {
  if (!c) return null;
  try { const s = atob(c.replace(/-/g, "+").replace(/_/g, "/")); return Number.isNaN(Date.parse(s)) ? null : s; } catch { return null; }
}

/** `inicio`/`fim` (AAAA-MM-DD, dia de São Paulo) → intervalo ISO; no máximo 31 dias; padrão: últimos 7 dias. */
export function dayRange(inicio: string | null, fim: string | null, now = new Date()): Result<{ from: string; to: string }> {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if ((inicio && !re.test(inicio)) || (fim && !re.test(fim))) return fail(400, "formato_invalido", "Use datas no formato AAAA-MM-DD.");
  const sp = (d: string, end: boolean) => new Date(`${d}T${end ? "23:59:59.999" : "00:00:00.000"}-03:00`).toISOString();
  const today = new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
  const f = fim ?? today;
  const i = inicio ?? new Date(Date.parse(`${f}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  if (i > f) return fail(400, "formato_invalido", "`inicio` precisa ser antes de `fim`.");
  if ((Date.parse(f) - Date.parse(i)) / 86_400_000 > 31) return fail(400, "intervalo_grande_demais", "O intervalo máximo é de 31 dias.");
  return { ok: true, data: { from: sp(i, false), to: sp(f, true) } };
}
