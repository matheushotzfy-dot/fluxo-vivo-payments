/**
 * Efí (API Pix) — partes PURAS do cliente: configuração, conversão de valores, identificadores, montagem dos pedidos,
 * leitura das respostas e dos webhooks, tradução dos erros e cache do token. Sem Deno e sem rede, para o vitest
 * importar (testes em `src/test/efi-core.test.ts`). A parte que fala com a Efí (mTLS, fetch) fica em `efi.ts`.
 *
 * Formato oficial lido em https://dev.efipay.com.br/docs/api-pix/ (credenciais, cob, cobv, pix, devolução, envio
 * `PUT /v3/gn/pix/:idEnvio`, webhooks, saldo `GET /v2/gn/saldo`, infrações `GET /v2/gn/infracoes`). Onde a
 * documentação não mostra o campo (ex.: o webhook de envio), o leitor é tolerante e o ponto está marcado
 * "[confirmar na homologação]".
 */

/* ── Ambiente e configuração ─────────────────────────────────────── */

export type EfiEnv = "homologacao" | "producao";

export const EFI_BASE_URL: Record<EfiEnv, string> = {
  producao: "https://pix.api.efipay.com.br",
  homologacao: "https://pix-h.api.efipay.com.br",
};

/** Mensagem única para quando faltam os segredos: toda função falha fechada com ela. */
export const EFI_NOT_CONFIGURED = "Instituição parceira não configurada. Peça ao responsável para cadastrar as credenciais da Efí (ver docs/sub/configurar-efi.md).";

export interface EfiConfig {
  env: EfiEnv;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  /** Chave Pix da conta da Sub na Efí (recebe as cobranças e paga os envios). */
  pixKey: string;
  /** Certificado em PEM já pronto (EFI_CERT_PEM + EFI_KEY_PEM, base64) ou o .p12 em base64 para converter. */
  cert:
    | { kind: "p12"; p12Base64: string; password: string }
    | { kind: "pem"; certPem: string; keyPem: string }
    | { kind: "proxy" };
  /** Proxy mTLS na VPS (quando o servidor de funções não conseguir apresentar o certificado). */
  proxy?: { url: string; token: string };
}

export type EfiConfigResult = { ok: true; config: EfiConfig } | { ok: false; missing: string[]; message: string };

const b64decodeText = (v: string): string => {
  try { return atob(v.replace(/\s+/g, "")); } catch { return ""; }
};

/**
 * Lê os segredos. Obrigatórios: EFI_CLIENT_ID, EFI_CLIENT_SECRET, EFI_ENV (homologacao|producao), EFI_PIX_KEY e um
 * certificado: EFI_CERT_P12_BASE64 (com EFI_CERT_PASSWORD opcional) OU EFI_CERT_PEM_BASE64 + EFI_KEY_PEM_BASE64 OU,
 * no lugar do certificado, o proxy da VPS (EFI_MTLS_PROXY_URL + EFI_MTLS_PROXY_TOKEN).
 * Nunca devolve o valor de um segredo, só o NOME do que falta.
 */
export function efiConfigFromEnv(get: (name: string) => string | undefined): EfiConfigResult {
  const read = (n: string) => (get(n) ?? "").trim();
  const missing: string[] = [];
  const clientId = read("EFI_CLIENT_ID");
  const clientSecret = read("EFI_CLIENT_SECRET");
  const envRaw = read("EFI_ENV").toLowerCase();
  const pixKey = read("EFI_PIX_KEY");
  if (!clientId) missing.push("EFI_CLIENT_ID");
  if (!clientSecret) missing.push("EFI_CLIENT_SECRET");
  if (envRaw !== "homologacao" && envRaw !== "producao") missing.push("EFI_ENV");
  if (!pixKey) missing.push("EFI_PIX_KEY");

  const proxyUrl = read("EFI_MTLS_PROXY_URL");
  const proxyToken = read("EFI_MTLS_PROXY_TOKEN");
  const p12 = read("EFI_CERT_P12_BASE64");
  const certPem = b64decodeText(read("EFI_CERT_PEM_BASE64"));
  const keyPem = b64decodeText(read("EFI_KEY_PEM_BASE64"));

  let cert: EfiConfig["cert"] | null = null;
  let proxy: EfiConfig["proxy"];
  if (proxyUrl) {
    if (!/^https:\/\/[^\s/]+/i.test(proxyUrl)) missing.push("EFI_MTLS_PROXY_URL");
    if (proxyToken.length < 32) missing.push("EFI_MTLS_PROXY_TOKEN");
    proxy = { url: proxyUrl.replace(/\/+$/, ""), token: proxyToken };
    cert = { kind: "proxy" };
  } else if (certPem.includes("BEGIN CERTIFICATE") && keyPem.includes("PRIVATE KEY")) {
    cert = { kind: "pem", certPem, keyPem };
  } else if (p12) {
    cert = { kind: "p12", p12Base64: p12.replace(/\s+/g, ""), password: get("EFI_CERT_PASSWORD") ?? "" };
  } else {
    missing.push("EFI_CERT_P12_BASE64");
  }

  if (missing.length || !cert) return { ok: false, missing, message: EFI_NOT_CONFIGURED };
  const env = envRaw as EfiEnv;
  // Só para o teste local (scripts/efi/conferir.sh): servidor simulado em localhost, nunca em produção.
  const testBase = read("EFI_TEST_BASE_URL");
  const localTest = env === "homologacao" && /^https:\/\/localhost(:\d+)?$/.test(testBase) ? testBase : "";
  return { ok: true, config: { env, baseUrl: proxy ? proxy.url : localTest || EFI_BASE_URL[env], clientId, clientSecret, pixKey, cert, proxy } };
}

/* ── Valores (a API da Sub usa centavos; a Efí usa "150.00") ──────── */

export function centsToEfi(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new RangeError("valor em centavos inválido");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/** "150.00" → 15000. Recusa formato fora do padrão do BC (`\d{1,10}\.\d{2}`) em vez de arredondar. */
export function efiToCents(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,10}\.\d{2}$/.test(value)) return null;
  const [r, c] = value.split(".");
  const n = Number(r) * 100 + Number(c);
  return Number.isSafeInteger(n) ? n : null;
}

/* ── Identificadores ──────────────────────────────────────────────── */

export const TXID_RE = /^[a-zA-Z0-9]{26,35}$/;
/** `idEnvio` do envio e `id` da devolução seguem o mesmo padrão da Efí. */
export const ID_ENVIO_RE = /^[a-zA-Z0-9]{1,35}$/;

const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** txid aleatório de 32 caracteres (sorteio sem viés). `rand` só é trocado nos testes. */
export function newTxid(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const limit = 256 - (256 % ALNUM.length);
  let out = "";
  while (out.length < 32) {
    for (const b of rand(48)) {
      if (b >= limit) continue;
      out += ALNUM[b % ALNUM.length];
      if (out.length === 32) break;
    }
  }
  return out;
}

/**
 * `idEnvio` (e id de devolução) a partir do UUID da linha no banco: 32 caracteres hexadecimais, estável.
 * A linha nasce ANTES da chamada (com a Idempotency-Key), então qualquer nova tentativa manda o MESMO idEnvio e a
 * Efí não paga duas vezes.
 */
export function idFromUuid(uuid: string): string {
  const hex = uuid.toLowerCase().replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/.test(hex)) throw new TypeError("uuid inválido");
  return hex;
}

/* ── Documento e chave ────────────────────────────────────────────── */

export const onlyDigits = (v: string) => v.replace(/\D/g, "");

/** CPF `***.456.789-**`, CNPJ `**.345.678/0001-**` (mesma máscara da documentação da API). */
export function maskDocument(doc: string | null | undefined): string | null {
  if (!doc) return null;
  const d = onlyDigits(doc);
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  // A Efí às vezes já manda mascarado ("***.456.789-**"): mantém.
  return /\*/.test(doc) ? doc.slice(0, 20) : null;
}

export type PixKeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

/** Tipo da chave pelo formato (o mesmo critério do DICT). Telefone sempre no formato +55DDNNNNNNNNN. */
export function pixKeyType(key: string): PixKeyType | null {
  const k = key.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return "aleatoria";
  if (/^\+[1-9]\d{10,13}$/.test(k)) return "telefone";
  if (k.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)) return "email";
  if (/^\d{11}$/.test(k)) return "cpf";
  if (/^\d{14}$/.test(k)) return "cnpj";
  return null;
}

/** Chave para mostrar: e-mail `an***@exemplo.com`, telefone `+55 44 *****-0000`, documento mascarado, aleatória com o começo. */
export function maskPixKey(key: string): string {
  const t = pixKeyType(key);
  if (t === "cpf" || t === "cnpj") return maskDocument(key) ?? "***";
  if (t === "email") { const [u, d] = key.split("@"); return `${u.slice(0, 2)}***@${d}`; }
  if (t === "telefone") return `${key.slice(0, 3)} ${key.slice(3, 5)} *****-${key.slice(-4)}`;
  if (t === "aleatoria") return `${key.slice(0, 8)}-****-****-****-************`;
  return "***";
}

/* ── Pedidos ─────────────────────────────────────────────────────── */

export interface Devedor { nome: string; documento: string }

function devedorEfi(d?: Devedor | null) {
  if (!d) return undefined;
  const doc = onlyDigits(d.documento);
  return doc.length === 14 ? { cnpj: doc, nome: d.nome.slice(0, 200) } : { cpf: doc, nome: d.nome.slice(0, 200) };
}

export interface CobInput {
  valorCentavos: number;
  expiracaoSegundos: number;
  chave: string;
  devedor?: Devedor | null;
  solicitacaoPagador?: string | null;
  infoAdicionais?: { nome: string; valor: string }[];
}

/** Corpo do `PUT /v2/cob/:txid`. */
export function buildCobBody(i: CobInput) {
  return {
    calendario: { expiracao: Math.max(60, Math.min(Math.trunc(i.expiracaoSegundos), 2_592_000)) },
    ...(i.devedor ? { devedor: devedorEfi(i.devedor) } : {}),
    valor: { original: centsToEfi(i.valorCentavos), modalidadeAlteracao: 0 },
    chave: i.chave,
    ...(i.solicitacaoPagador ? { solicitacaoPagador: i.solicitacaoPagador.slice(0, 140) } : {}),
    ...(i.infoAdicionais?.length ? { infoAdicionais: i.infoAdicionais.slice(0, 50).map((x) => ({ nome: x.nome.slice(0, 50), valor: x.valor.slice(0, 200) })) } : {}),
  };
}

export interface Encargo { modalidade: "percentual" | "fixo"; valor: number }

export interface CobvInput extends Omit<CobInput, "expiracaoSegundos"> {
  devedor: Devedor;
  vencimento: string; // AAAA-MM-DD
  validadeAposVencimentoDias?: number;
  multa?: Encargo | null;
  juros?: Encargo | null;
  desconto?: Encargo | null;
  abatimento?: Encargo | null;
}

/**
 * Corpo do `PUT /v2/cobv/:txid`. Na Efí: multa modalidade 1 = fixo (R$), 2 = percentual; juros 1 = valor por dia,
 * 2 = percentual ao dia (usamos esses dois); desconto e abatimento fixo/percentual. Percentual da Sub vem em
 * centésimos de ponto (250 = 2,50%).
 */
export function buildCobvBody(i: CobvInput) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.vencimento)) throw new TypeError("vencimento inválido");
  const enc = (e: Encargo | null | undefined, fixo: number, pct: number) => e
    ? { modalidade: e.modalidade === "fixo" ? fixo : pct, valorPerc: e.modalidade === "fixo" ? centsToEfi(e.valor) : (e.valor / 100).toFixed(2) }
    : undefined;
  const valor: Record<string, unknown> = { original: centsToEfi(i.valorCentavos) };
  const multa = enc(i.multa, 1, 2); if (multa) valor.multa = multa;
  const juros = enc(i.juros, 1, 2); if (juros) valor.juros = juros;
  const abat = enc(i.abatimento, 1, 2); if (abat) valor.abatimento = abat;
  if (i.desconto) {
    valor.desconto = i.desconto.modalidade === "fixo"
      ? { modalidade: 1, descontoDataFixa: [{ data: i.vencimento, valorPerc: centsToEfi(i.desconto.valor) }] }
      : { modalidade: 2, descontoDataFixa: [{ data: i.vencimento, valorPerc: (i.desconto.valor / 100).toFixed(2) }] };
  }
  return {
    calendario: { dataDeVencimento: i.vencimento, validadeAposVencimento: Math.max(0, Math.min(i.validadeAposVencimentoDias ?? 30, 365)) },
    devedor: devedorEfi(i.devedor),
    valor,
    chave: i.chave,
    ...(i.solicitacaoPagador ? { solicitacaoPagador: i.solicitacaoPagador.slice(0, 140) } : {}),
    ...(i.infoAdicionais?.length ? { infoAdicionais: i.infoAdicionais.slice(0, 50) } : {}),
  };
}

export interface EnvioInput {
  valorCentavos: number;
  chavePagador: string;
  infoPagador?: string | null;
  favorecido: { chave: string; documento?: string | null };
}

/**
 * Corpo do `PUT /v3/gn/pix/:idEnvio`. `favorecido.cpf`/`cnpj`, quando mandado, faz a Efí recusar o envio se a chave
 * não for daquele documento (proteção contra chave trocada) [confirmar na homologação].
 */
export function buildEnvioBody(i: EnvioInput) {
  const fav: Record<string, string> = { chave: i.favorecido.chave.trim() };
  const doc = i.favorecido.documento ? onlyDigits(i.favorecido.documento) : "";
  if (doc.length === 11) fav.cpf = doc;
  else if (doc.length === 14) fav.cnpj = doc;
  return {
    valor: centsToEfi(i.valorCentavos),
    pagador: { chave: i.chavePagador, ...(i.infoPagador ? { infoPagador: i.infoPagador.slice(0, 140) } : {}) },
    favorecido: fav,
  };
}

/** Corpo do `PUT /v2/gn/pix/:idEnvio/qrcode` (pagar copia e cola). */
export function buildQrPayBody(i: { chavePagador: string; pixCopiaECola: string; infoPagador?: string | null }) {
  return { pagador: { chave: i.chavePagador, ...(i.infoPagador ? { infoPagador: i.infoPagador.slice(0, 140) } : {}) }, pixCopiaECola: i.pixCopiaECola.trim() };
}

/** Corpo do `PUT /v2/pix/:e2eId/devolucao/:id`. */
export function buildDevolucaoBody(i: { valorCentavos: number; descricao?: string | null }) {
  return { valor: centsToEfi(i.valorCentavos), ...(i.descricao ? { descricao: i.descricao.slice(0, 140) } : {}) };
}

/* ── Respostas ───────────────────────────────────────────────────── */

export type CobStatusSub = "ativa" | "paga" | "cancelada" | "expirada";

/** ATIVA, CONCLUIDA, REMOVIDA_PELO_USUARIO_RECEBEDOR, REMOVIDA_PELO_PSP (o PSP remove a vencida). */
export function mapCobStatus(s: unknown): CobStatusSub | null {
  switch (s) {
    case "ATIVA": return "ativa";
    case "CONCLUIDA": return "paga";
    case "REMOVIDA_PELO_USUARIO_RECEBEDOR": return "cancelada";
    case "REMOVIDA_PELO_PSP": return "expirada";
    default: return null;
  }
}

export interface CobParsed {
  txid: string;
  status: CobStatusSub;
  valorCentavos: number;
  pixCopiaECola: string | null;
  locId: number | null;
  criacao: string | null;
  expiracaoSegundos: number | null;
  revisao: number | null;
  /** Pix já recebidos dessa cobrança (a consulta devolve a lista `pix`). */
  pix: PixRecebidoParsed[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function parseCob(body: unknown): CobParsed | null {
  if (!isObj(body)) return null;
  const txid = str(body.txid);
  const status = mapCobStatus(body.status);
  const valor = isObj(body.valor) ? efiToCents(body.valor.original) : null;
  if (!txid || !status || valor == null) return null;
  const cal = isObj(body.calendario) ? body.calendario : {};
  const loc = isObj(body.loc) ? body.loc : {};
  return {
    txid, status, valorCentavos: valor,
    pixCopiaECola: str(body.pixCopiaECola),
    locId: typeof loc.id === "number" ? loc.id : null,
    criacao: str(cal.criacao),
    expiracaoSegundos: typeof cal.expiracao === "number" ? cal.expiracao : null,
    revisao: typeof body.revisao === "number" ? body.revisao : null,
    pix: Array.isArray(body.pix) ? body.pix.map(parsePixRecebido).filter((x): x is PixRecebidoParsed => !!x) : [],
  };
}

export interface DevolucaoParsed {
  id: string;
  rtrId: string | null;
  valorCentavos: number;
  status: "em_processamento" | "devolvida" | "nao_realizada";
  natureza: string | null;
  motivo: string | null;
  solicitacao: string | null;
  liquidacao: string | null;
}

export function mapDevolucaoStatus(s: unknown): DevolucaoParsed["status"] | null {
  return s === "EM_PROCESSAMENTO" ? "em_processamento" : s === "DEVOLVIDO" ? "devolvida" : s === "NAO_REALIZADO" ? "nao_realizada" : null;
}

export function parseDevolucao(d: unknown): DevolucaoParsed | null {
  if (!isObj(d)) return null;
  const id = str(d.id), valor = efiToCents(d.valor), status = mapDevolucaoStatus(d.status);
  if (!id || valor == null || !status) return null;
  const h = isObj(d.horario) ? d.horario : {};
  return { id, rtrId: str(d.rtrId), valorCentavos: valor, status, natureza: str(d.natureza), motivo: str(d.motivo), solicitacao: str(h.solicitacao), liquidacao: str(h.liquidacao) };
}

export interface PixRecebidoParsed {
  e2e: string;
  txid: string | null;
  chave: string | null;
  valorCentavos: number;
  horario: string | null;
  infoPagador: string | null;
  pagadorNome: string | null;
  pagadorDocMasked: string | null;
  pagadorBanco: string | null;
  tarifaCentavos: number | null;
  splitId: string | null;
  devolucoes: DevolucaoParsed[];
}

export function parsePixRecebido(p: unknown): PixRecebidoParsed | null {
  if (!isObj(p)) return null;
  const e2e = str(p.endToEndId), valor = efiToCents(p.valor);
  if (!e2e || valor == null) return null;
  const extras = isObj(p.gnExtras) ? p.gnExtras : {};
  const pag = isObj(extras.pagador) ? extras.pagador : {};
  const split = isObj(extras.split) ? extras.split : {};
  return {
    e2e, valorCentavos: valor,
    txid: str(p.txid), chave: str(p.chave), horario: str(p.horario), infoPagador: str(p.infoPagador),
    pagadorNome: str(pag.nome),
    pagadorDocMasked: maskDocument(str(pag.cpf) ?? str(pag.cnpj)),
    pagadorBanco: str(pag.codigoBanco),
    tarifaCentavos: efiToCents(extras.tarifa),
    splitId: str(split.id),
    devolucoes: Array.isArray(p.devolucoes) ? p.devolucoes.map(parseDevolucao).filter((x): x is DevolucaoParsed => !!x) : [],
  };
}

export type EnvioStatusEfi = "em_processamento" | "concluido" | "falhou";

/** EM_PROCESSAMENTO, REALIZADO, NAO_REALIZADO. */
export function mapEnvioStatus(s: unknown): EnvioStatusEfi | null {
  return s === "EM_PROCESSAMENTO" ? "em_processamento" : s === "REALIZADO" ? "concluido" : s === "NAO_REALIZADO" ? "falhou" : null;
}

export interface EnvioParsed {
  idEnvio: string | null;
  e2e: string | null;
  valorCentavos: number | null;
  status: EnvioStatusEfi;
  favorecidoNome: string | null;
  favorecidoDocMasked: string | null;
  motivoFalha: string | null;
}

/** Resposta do `PUT /v3/gn/pix/:idEnvio` e das consultas `GET /v2/gn/pix/enviados/...`. */
export function parseEnvio(b: unknown): EnvioParsed | null {
  if (!isObj(b)) return null;
  const status = mapEnvioStatus(b.status);
  if (!status) return null;
  const fav = isObj(b.favorecido) ? b.favorecido : {};
  const ident = isObj(fav.identificacao) ? fav.identificacao : {};
  const extras = isObj(b.gnExtras) ? b.gnExtras : {};
  const erro = isObj(extras.erro) ? extras.erro : isObj(b.erro) ? b.erro : {};
  return {
    idEnvio: str(b.idEnvio) ?? str(extras.idEnvio),
    e2e: str(b.e2eId) ?? str(b.endToEndId),
    valorCentavos: efiToCents(b.valor),
    status,
    favorecidoNome: str(ident.nome),
    favorecidoDocMasked: maskDocument(str(ident.cpf) ?? str(ident.cnpj)),
    motivoFalha: str(erro.motivo) ?? str(erro.mensagem) ?? str(b.motivo) ?? null,
  };
}

/* ── Webhook da Efí ───────────────────────────────────────────────── */

export type EfiWebhookEvent =
  | { kind: "pix_recebido"; dedup: string; pix: PixRecebidoParsed }
  | { kind: "devolucao"; dedup: string; e2e: string; devolucao: DevolucaoParsed }
  | { kind: "envio"; dedup: string; envio: EnvioParsed }
  | { kind: "envio_devolvido"; dedup: string; e2e: string; valorCentavos: number | null; idEnvio: string | null }
  | { kind: "desconhecido"; dedup: string; raw: unknown };

/**
 * O corpo é `{"pix":[...]}`. Cada item vira um evento:
 *  - Pix recebido: tem `endToEndId` e `valor` (com ou sem `txid`); se trouxer `devolucoes`, cada devolução vira um
 *    evento próprio (é assim que a Efí avisa a devolução que a Sub pediu).
 *  - Envio: `tipo` "SOLICITACAO" com `status` REALIZADO/NAO_REALIZADO e `gnExtras.idEnvio`.
 *  - Devolução de um envio pelo recebedor: `tipo` "DEVOLUCAO" [confirmar na homologação].
 * A chave `dedup` é única por fato (vai para a coluna única da tabela de eventos brutos).
 */
export function parseEfiWebhook(body: unknown): EfiWebhookEvent[] {
  if (!isObj(body) || !Array.isArray(body.pix)) return [];
  const out: EfiWebhookEvent[] = [];
  for (const item of body.pix) {
    if (!isObj(item)) continue;
    const tipo = str(item.tipo);
    if (tipo === "SOLICITACAO") {
      const env = parseEnvio(item);
      if (env && (env.idEnvio || env.e2e)) { out.push({ kind: "envio", dedup: `envio:${env.idEnvio ?? env.e2e}:${env.status}`, envio: env }); continue; }
    }
    if (tipo === "DEVOLUCAO") {
      const e2e = str(item.endToEndId);
      const extras = isObj(item.gnExtras) ? item.gnExtras : {};
      if (e2e) { out.push({ kind: "envio_devolvido", dedup: `envio_dev:${e2e}:${str(item.devolucaoId) ?? str(item.horario) ?? ""}`, e2e, valorCentavos: efiToCents(item.valor), idEnvio: str(extras.idEnvio) }); continue; }
    }
    const pix = parsePixRecebido(item);
    if (pix) {
      if (pix.devolucoes.length) {
        for (const d of pix.devolucoes) out.push({ kind: "devolucao", dedup: `dev:${d.id}:${d.status}`, e2e: pix.e2e, devolucao: d });
      } else {
        out.push({ kind: "pix_recebido", dedup: `pix:${pix.e2e}`, pix });
      }
      continue;
    }
    out.push({ kind: "desconhecido", dedup: `raw:${JSON.stringify(item).slice(0, 200)}`, raw: item });
  }
  return out;
}

/** IP de onde a Efí chama o webhook (documentação, "IP atualmente utilizado"). Pode ser trocado pelo segredo EFI_WEBHOOK_IPS. */
export const EFI_WEBHOOK_IPS = ["34.193.116.226"];

export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * O servidor de funções não faz mTLS na ENTRADA, então o webhook é cadastrado com `x-skip-mtls-checking: true`
 * (permitido pela Efí) e a origem é conferida como a Efí recomenda: IP de origem + um segredo na URL (`?hmac=`).
 * Os dois precisam bater. Em homologação o IP pode ser outro: `allowAnyIp` só é aceito lá.
 */
export function checkWebhookOrigin(o: { ip: string | null; hmacParam: string | null; secret: string; allowedIps: string[]; allowAnyIp?: boolean }): { ok: true } | { ok: false; reason: "segredo" | "ip" } {
  if (!o.secret || o.secret.length < 32 || !o.hmacParam || !timingSafeEqualStr(o.hmacParam, o.secret)) return { ok: false, reason: "segredo" };
  if (!o.allowAnyIp && (!o.ip || !o.allowedIps.includes(o.ip))) return { ok: false, reason: "ip" };
  return { ok: true };
}

/* ── Saldo e MED ─────────────────────────────────────────────────── */

export interface SaldoParsed { saldoCentavos: number; bloqueioJudicial: number; bloqueioMed: number; bloqueioTotal: number }

export function parseSaldo(b: unknown): SaldoParsed | null {
  if (!isObj(b)) return null;
  const saldo = efiToCents(b.saldo);
  if (saldo == null) return null;
  const bl = isObj(b.bloqueios) ? b.bloqueios : {};
  return { saldoCentavos: saldo, bloqueioJudicial: efiToCents(bl.judicial) ?? 0, bloqueioMed: efiToCents(bl.med) ?? 0, bloqueioTotal: efiToCents(bl.total) ?? 0 };
}

export type InfracaoStatusSub = "aberta" | "em_defesa" | "aceita" | "rejeitada" | "cancelada";
export function mapInfracaoStatus(s: unknown): InfracaoStatusSub | null {
  switch (s) {
    case "ABERTA": return "aberta";
    case "EM_DEFESA": return "em_defesa";
    case "ACEITA": return "aceita";
    case "REJEITADA": return "rejeitada";
    case "CANCELADA_EFI": return "cancelada";
    default: return null;
  }
}

export interface InfracaoParsed {
  idInfracao: string; e2e: string | null; valorCentavos: number | null; status: InfracaoStatusSub; statusBruto: string;
  razao: string | null; tipoFraude: string | null; protocolo: string | null; identificadorTicket: string | null;
  abertura: string | null; prazoFinalizacao: string | null; criadoEm: string | null;
}

export function parseInfracoes(b: unknown): InfracaoParsed[] {
  const list = isObj(b) && Array.isArray(b.infracoes) ? b.infracoes : [];
  const out: InfracaoParsed[] = [];
  for (const i of list) {
    if (!isObj(i)) continue;
    const id = str(i.idInfracao) ?? (typeof i.idInfracao === "number" ? String(i.idInfracao) : null);
    const status = mapInfracaoStatus(i.status);
    if (!id || !status) continue;
    const da = isObj(i.dadosAnalise) ? i.dadosAnalise : {};
    out.push({
      idInfracao: id, e2e: str(i.endToEndId), valorCentavos: efiToCents(i.valor), status, statusBruto: String(i.status),
      razao: str(i.razao), tipoFraude: str(i.tipoFraude), protocolo: str(i.protocolo), identificadorTicket: str(i.identificadorTicket),
      abertura: str(da.abertura), prazoFinalizacao: str(da.prazoFinalizacao), criadoEm: str(i.criadoEm),
    });
  }
  return out;
}

/**
 * O que a Sub faz com cada infração listada pela Efí: abrir (prender o valor) e, se já tem resultado, decidir.
 * `aceita` = a devolução MED aconteceu na Efí (valor = o da infração; nulo deixa o banco usar o valor aberto).
 * Sem e2e ou sem valor não dá para ligar ao Pix: ignora (fica no log da varredura).
 */
export interface MedPlan {
  open: { partnerId: string; e2e: string; amountCents: number; reason: string; deadline: string | null; protocol: string | null } | null;
  decide: { partnerId: string; result: "aceita" | "rejeitada" | "cancelada"; refundedCents: number | null; partnerStatus: string } | null;
}
export function medPlan(i: InfracaoParsed): MedPlan {
  if (!i.e2e || !i.valorCentavos || i.valorCentavos <= 0) return { open: null, decide: null };
  const open = {
    partnerId: i.idInfracao, e2e: i.e2e, amountCents: i.valorCentavos,
    reason: (i.razao ?? i.tipoFraude ?? "Infração MED").slice(0, 300), deadline: i.prazoFinalizacao, protocol: i.protocolo,
  };
  const decide = i.status === "aceita" || i.status === "rejeitada" || i.status === "cancelada"
    ? { partnerId: i.idInfracao, result: i.status, refundedCents: i.status === "aceita" ? i.valorCentavos : null, partnerStatus: i.statusBruto }
    : null;
  return { open, decide };
}

/** Defesa da empresa vai como contestação ("rejeitado") com o texto; anexos não passam pela API da Efí. */
export function buildDefesaBody(texto: string): { analise: "rejeitado"; justificativa: string } {
  return { analise: "rejeitado", justificativa: texto.replace(/\s+/g, " ").trim().slice(0, 2000) };
}

/* ── Erros ───────────────────────────────────────────────────────── */

export interface EfiError {
  /** Código estável da API da Sub (`docs/sub/api.md` 7). */
  codigo: string;
  mensagem: string;
  /** Status HTTP que a Sub devolve. */
  status: number;
  /** Pode tentar de novo com o MESMO identificador. */
  retryable: boolean;
  /**
   * O resultado é desconhecido (5XX ou queda depois de mandar): num envio, a Efí pode ter pago. Nunca estornar nem
   * reenviar com outro idEnvio; consultar `GET /v2/gn/pix/enviados/id-envio/:idEnvio` antes.
   */
  ambiguous: boolean;
  /** Detalhe da Efí, sem dado pessoal, para o log. */
  detalhe?: string;
  retryAfterSeconds?: number;
}

/**
 * A Efí devolve dois formatos: o do BC (`{type, title, status, detail, violacoes}`) nas rotas padrão e
 * `{nome, mensagem}` nas rotas exclusivas (`/v2/gn/...`, `/v3/gn/...`). Tradução para a mensagem da Sub.
 */
export function translateEfiError(httpStatus: number, body: unknown, opts: { moneyMoving?: boolean; retryAfter?: string | null } = {}): EfiError {
  const b = isObj(body) ? body : {};
  const type = str(b.type) ?? "";
  const nome = str(b.nome) ?? "";
  const detail = (str(b.detail) ?? str(b.mensagem) ?? str(b.title) ?? "").slice(0, 300);
  const props = Array.isArray(b.violacoes) ? b.violacoes.map((v) => (isObj(v) ? str(v.propriedade) ?? "" : "")).join(" ") : "";
  const tag = `${type} ${nome} ${props}`.toLowerCase();
  const retryAfterSeconds = opts.retryAfter && /^\d+$/.test(opts.retryAfter) ? Number(opts.retryAfter) : undefined;
  const mk = (codigo: string, mensagem: string, status: number, retryable = false, ambiguous = false): EfiError =>
    ({ codigo, mensagem, status, retryable, ambiguous, detalhe: detail || undefined, retryAfterSeconds });

  if (httpStatus === 429) return mk("muitas_requisicoes", "A instituição parceira pediu para esperar um pouco. Tente de novo em instantes.", 429, true);
  if (httpStatus >= 500 || httpStatus === 0) {
    return opts.moneyMoving
      ? mk("provedor_indisponivel", "A instituição parceira não confirmou a operação. Vamos consultar o resultado antes de qualquer nova tentativa.", 502, true, true)
      : mk("provedor_indisponivel", "A instituição parceira está fora do ar no momento. Tente de novo em alguns minutos.", 502, true);
  }
  if (httpStatus === 401) return mk("provedor_nao_autorizado", "A instituição parceira recusou as credenciais da Sub. Confira o client_id, o segredo e o certificado.", 502);
  if (httpStatus === 403) return mk("provedor_escopo", "A aplicação na Efí não tem permissão para esta operação (escopo). Libere o escopo na conta Efí.", 502);
  if (tag.includes("saldo") || /saldo insuficiente/i.test(detail)) return mk("saldo_insuficiente", "Saldo insuficiente na conta da instituição parceira.", 422);
  if (tag.includes("chave") && (tag.includes("nao_encontrada") || tag.includes("invalida")) || /chave.*(n[aã]o encontrada|inv[aá]lida)/i.test(detail)) {
    return mk("chave_nao_encontrada", "Chave Pix não encontrada ou inválida.", 422);
  }
  if (/documento|cpf|cnpj/i.test(detail) && /diverg|n[aã]o pertence|diferente/i.test(detail)) return mk("documento_diverge", "A chave Pix não pertence ao documento informado.", 422);
  if (httpStatus === 409 || tag.includes("txidduplicado") || tag.includes("id_envio_duplicado") || /j[aá] (existe|utilizado)/i.test(detail)) {
    return mk("conflito_no_provedor", "Este identificador já foi usado na instituição parceira.", 409);
  }
  if (httpStatus === 404) return mk("nao_encontrado", "Não encontrado na instituição parceira.", 404);
  if (/\bvalor\b|\.valor|valor_/.test(tag) || /\bvalor\b/i.test(detail)) return mk("valor_invalido", "Valor recusado pela instituição parceira.", 422);
  if (httpStatus === 400 || httpStatus === 422) return mk("pedido_recusado", "A instituição parceira recusou o pedido.", 422);
  return mk("erro_provedor", "Erro inesperado na instituição parceira.", 502, false, !!opts.moneyMoving);
}

/* ── Token ───────────────────────────────────────────────────────── */

/** Cache do token OAuth (vale 3600 s na Efí). Renova 120 s antes de vencer. */
export class TokenCache {
  private token: string | null = null;
  private exp = 0;
  constructor(private marginMs = 120_000) {}
  get(now = Date.now()): string | null { return this.token && now < this.exp - this.marginMs ? this.token : null; }
  set(token: string, expiresInSeconds: number, now = Date.now()) {
    this.token = token;
    this.exp = now + Math.max(60, Number.isFinite(expiresInSeconds) ? expiresInSeconds : 3600) * 1000;
  }
  clear() { this.token = null; this.exp = 0; }
}

export function parseToken(b: unknown): { token: string; expiresIn: number } | null {
  if (!isObj(b) || typeof b.access_token !== "string" || !b.access_token) return null;
  return { token: b.access_token, expiresIn: typeof b.expires_in === "number" ? b.expires_in : 3600 };
}

/** Cabeçalho `Authorization: Basic` do pedido de token. */
export const basicAuth = (id: string, secret: string) => `Basic ${btoa(`${id}:${secret}`)}`;
