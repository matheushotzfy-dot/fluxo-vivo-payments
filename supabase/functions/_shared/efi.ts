/**
 * Cliente da Efí (API Pix) para as edge functions da Sub: OAuth2 client credentials + mTLS com o certificado da conta.
 *
 * Como o certificado chega à conexão (conferido em Deno 2 contra um servidor que exige certificado do cliente):
 *  - O .p12 (EFI_CERT_P12_BASE64, senha opcional em EFI_CERT_PASSWORD) é convertido para PEM aqui com `node-forge`
 *    (aceita os .p12 novos, AES/PBKDF2, e os antigos, RC2/3DES) e entregue a `Deno.createHttpClient({ cert, key })`.
 *  - Ou o dono cadastra o PEM já convertido (EFI_CERT_PEM_BASE64 + EFI_KEY_PEM_BASE64) e a conversão não roda.
 *  - Se o servidor de funções não oferecer `Deno.createHttpClient` com certificado, use o proxy mTLS da VPS
 *    (EFI_MTLS_PROXY_URL + EFI_MTLS_PROXY_TOKEN; ver docs/sub/configurar-efi.md): a função fala https comum com o
 *    proxy, e o proxy apresenta o certificado à Efí.
 * Sem configuração completa, `getEfi()` devolve `{ ok:false }` com `EFI_NOT_CONFIGURED` e nada é chamado.
 */
import {
  basicAuth, efiConfigFromEnv, EFI_NOT_CONFIGURED, parseToken, TokenCache, translateEfiError,
  type EfiConfig, type EfiError,
} from "./efi-core.ts";

export * from "./efi-core.ts";

type HttpClient = { close(): void };
type DenoLike = {
  env: { get(k: string): string | undefined };
  createHttpClient?: (o: Record<string, unknown>) => HttpClient;
};
const D = (globalThis as unknown as { Deno: DenoLike }).Deno;

async function p12ToPem(p12Base64: string, password: string): Promise<{ cert: string; key: string }> {
  const forgeMod = await import("npm:node-forge@1.3.1");
  // deno-lint-ignore no-explicit-any
  const forge: any = (forgeMod as any).default ?? forgeMod;
  const der = forge.util.decode64(p12Base64);
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), false, password);
  const oids = forge.pki.oids;
  const shrouded = p12.getBags({ bagType: oids.pkcs8ShroudedKeyBag })[oids.pkcs8ShroudedKeyBag] ?? [];
  const plain = p12.getBags({ bagType: oids.keyBag })[oids.keyBag] ?? [];
  const keyObj = (shrouded[0] ?? plain[0])?.key;
  const certs = p12.getBags({ bagType: oids.certBag })[oids.certBag] ?? [];
  if (!keyObj || !certs.length) throw new Error("certificado .p12 sem chave privada ou sem certificado");
  // deno-lint-ignore no-explicit-any
  return { key: forge.pki.privateKeyToPem(keyObj), cert: certs.map((b: any) => forge.pki.certificateToPem(b.cert)).join("\n") };
}

export type EfiResult<T> = { ok: true; data: T; status: number; headers: Headers } | { ok: false; error: EfiError };

export interface EfiClient {
  readonly env: EfiConfig["env"];
  readonly pixKey: string;
  request<T = unknown>(method: string, path: string, opts?: { body?: unknown; moneyMoving?: boolean; headers?: Record<string, string>; timeoutMs?: number }): Promise<EfiResult<T>>;
}

let cached: { fingerprint: string; client: EfiClient } | null = null;

/** Monta (uma vez por instância da função) o cliente. Falha fechada com mensagem clara. */
export async function getEfi(): Promise<{ ok: true; efi: EfiClient } | { ok: false; message: string; missing: string[] }> {
  const res = efiConfigFromEnv((k) => D.env.get(k));
  if (!res.ok) return { ok: false, message: res.message, missing: res.missing };
  const cfg = res.config;
  const fingerprint = `${cfg.env}|${cfg.clientId}|${cfg.baseUrl}|${cfg.cert.kind}`;
  if (cached?.fingerprint === fingerprint) return { ok: true, efi: cached.client };

  let http: HttpClient | undefined;
  if (cfg.cert.kind !== "proxy") {
    if (typeof D.createHttpClient !== "function") {
      return { ok: false, missing: ["EFI_MTLS_PROXY_URL"], message: "O servidor de funções não aceita certificado de cliente. Configure o proxy mTLS da VPS (EFI_MTLS_PROXY_URL)." };
    }
    let pem: { cert: string; key: string };
    try {
      pem = cfg.cert.kind === "pem" ? { cert: cfg.cert.certPem, key: cfg.cert.keyPem } : await p12ToPem(cfg.cert.p12Base64, cfg.cert.password);
    } catch (e) {
      if (D.env.get("EFI_DEBUG") === "1") console.error("efi: certificado", e);
      return { ok: false, missing: ["EFI_CERT_P12_BASE64"], message: "Não foi possível abrir o certificado da Efí (arquivo ou senha). " + EFI_NOT_CONFIGURED };
    }
    // `cert`/`key` (Deno 1.46+/2.x); `certChain`/`privateKey` são os nomes antigos, aceitos por versões anteriores.
    http = D.createHttpClient({ cert: pem.cert, key: pem.key, certChain: pem.cert, privateKey: pem.key });
  }

  const tokens = new TokenCache();
  const baseHeaders = (): Record<string, string> => (cfg.proxy ? { "x-proxy-token": cfg.proxy.token } : {});

  async function rawFetch(url: string, init: RequestInit & { client?: HttpClient }, timeoutMs: number): Promise<Response> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: ctrl.signal, ...(http ? { client: http } : {}) } as RequestInit);
    } finally {
      clearTimeout(t);
    }
  }

  async function token(force = false): Promise<{ ok: true; token: string } | { ok: false; error: EfiError }> {
    const hit = !force && tokens.get();
    if (hit) return { ok: true, token: hit };
    let res: Response;
    try {
      res = await rawFetch(`${cfg.baseUrl}/oauth/token`, {
        method: "POST",
        headers: { ...baseHeaders(), Authorization: basicAuth(cfg.clientId, cfg.clientSecret), "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "client_credentials" }),
      }, 15_000);
    } catch {
      return { ok: false, error: translateEfiError(0, null) };
    }
    const body = await res.json().catch(() => null);
    const tk = res.ok ? parseToken(body) : null;
    if (!tk) return { ok: false, error: translateEfiError(res.ok ? 502 : res.status, body) };
    tokens.set(tk.token, tk.expiresIn);
    return { ok: true, token: tk.token };
  }

  const client: EfiClient = {
    env: cfg.env,
    pixKey: cfg.pixKey,
    async request<T>(method: string, path: string, opts: { body?: unknown; moneyMoving?: boolean; headers?: Record<string, string>; timeoutMs?: number } = {}): Promise<EfiResult<T>> {
      for (let attempt = 0; attempt < 2; attempt++) {
        const tk = await token(attempt > 0);
        if (!tk.ok) return tk;
        let res: Response;
        try {
          res = await rawFetch(`${cfg.baseUrl}${path}`, {
            method,
            headers: {
              ...baseHeaders(), ...(opts.headers ?? {}),
              Authorization: `Bearer ${tk.token}`,
              ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
            },
            body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          }, opts.timeoutMs ?? 25_000);
        } catch {
          // Queda ou tempo esgotado depois de mandar: num envio o resultado é desconhecido.
          return { ok: false, error: translateEfiError(0, null, { moneyMoving: opts.moneyMoving }) };
        }
        // Token recusado (girou do lado da Efí): renova uma vez. Só é seguro porque 401 garante que nada foi feito.
        if (res.status === 401 && attempt === 0) { tokens.clear(); continue; }
        const text = await res.text();
        let body: unknown = null;
        try { body = text ? JSON.parse(text) : null; } catch { body = text; }
        if (!res.ok) return { ok: false, error: translateEfiError(res.status, body, { moneyMoving: opts.moneyMoving, retryAfter: res.headers.get("retry-after") }) };
        return { ok: true, data: body as T, status: res.status, headers: res.headers };
      }
      return { ok: false, error: translateEfiError(401, null) };
    },
  };
  cached = { fingerprint, client };
  return { ok: true, efi: client };
}

/* ── Chamadas tipadas (caminhos da documentação oficial) ─────────── */

const enc = encodeURIComponent;

export const efiApi = {
  criarCob: (e: EfiClient, txid: string, body: unknown) => e.request("PUT", `/v2/cob/${enc(txid)}`, { body }),
  consultarCob: (e: EfiClient, txid: string) => e.request("GET", `/v2/cob/${enc(txid)}`),
  cancelarCob: (e: EfiClient, txid: string) => e.request("PATCH", `/v2/cob/${enc(txid)}`, { body: { status: "REMOVIDA_PELO_USUARIO_RECEBEDOR" } }),
  criarCobv: (e: EfiClient, txid: string, body: unknown) => e.request("PUT", `/v2/cobv/${enc(txid)}`, { body }),
  consultarCobv: (e: EfiClient, txid: string) => e.request("GET", `/v2/cobv/${enc(txid)}`),
  qrcode: (e: EfiClient, locId: number) => e.request<{ qrcode?: string; imagemQrcode?: string; linkVisualizacao?: string }>("GET", `/v2/loc/${locId}/qrcode`),
  consultarPix: (e: EfiClient, e2e: string) => e.request("GET", `/v2/pix/${enc(e2e)}`),
  listarPix: (e: EfiClient, inicio: string, fim: string, pagina = 0) =>
    e.request("GET", `/v2/pix?inicio=${enc(inicio)}&fim=${enc(fim)}&paginacao.paginaAtual=${pagina}&paginacao.itensPorPagina=1000`),
  devolver: (e: EfiClient, e2e: string, id: string, body: unknown) => e.request("PUT", `/v2/pix/${enc(e2e)}/devolucao/${enc(id)}`, { body, moneyMoving: true }),
  consultarDevolucao: (e: EfiClient, e2e: string, id: string) => e.request("GET", `/v2/pix/${enc(e2e)}/devolucao/${enc(id)}`),
  enviarPix: (e: EfiClient, idEnvio: string, body: unknown) => e.request("PUT", `/v3/gn/pix/${enc(idEnvio)}`, { body, moneyMoving: true }),
  pagarQr: (e: EfiClient, idEnvio: string, body: unknown) => e.request("PUT", `/v2/gn/pix/${enc(idEnvio)}/qrcode`, { body, moneyMoving: true }),
  consultarEnvio: (e: EfiClient, idEnvio: string) => e.request("GET", `/v2/gn/pix/enviados/id-envio/${enc(idEnvio)}`),
  saldo: (e: EfiClient) => e.request("GET", `/v2/gn/saldo?bloqueios=true`),
  infracoes: (e: EfiClient, inicio: string, fim: string, pagina = 0) =>
    e.request("GET", `/v2/gn/infracoes?inicio=${enc(inicio)}&fim=${enc(fim)}&paginacao.paginaAtual=${pagina}&paginacao.itensPorPagina=100`),
  defesa: (e: EfiClient, id: string, body: { analise: "aceito" | "rejeitado"; justificativa: string }) => e.request("POST", `/v2/gn/infracoes/${enc(id)}/defesa`, { body }),
  /** Cadastra o webhook da chave sem mTLS na entrada (a origem é conferida por IP + segredo na URL). */
  configurarWebhook: (e: EfiClient, chave: string, url: string) => e.request("PUT", `/v2/webhook/${enc(chave)}`, { body: { webhookUrl: url }, headers: { "x-skip-mtls-checking": "true" } }),
  consultarWebhook: (e: EfiClient, chave: string) => e.request("GET", `/v2/webhook/${enc(chave)}`),
  reenviarWebhook: (e: EfiClient, tipo: "PIX_RECEBIDO" | "PIX_ENVIADO" | "DEVOLUCAO_RECEBIDA" | "DEVOLUCAO_ENVIADA", e2eids: string[]) =>
    e.request("POST", `/v2/gn/webhook/reenviar`, { body: { tipo, e2eids } }),
  pedirExtratoConciliacao: (e: EfiClient, dataMovimento: string) =>
    e.request<{ id?: string; status?: string }>("POST", `/v2/gn/relatorios/extrato-conciliacao`, { body: { dataMovimento, tipoRegistros: { pixRecebido: true, pixEnviadoChave: true, pixEnviadoDadosBancarios: true, estornoPixEnviado: true, pixDevolucaoEnviada: true, pixDevolucaoRecebida: true, tarifaPixEnviado: true, tarifaPixRecebido: true, estornoTarifaPixEnviado: true, saldoDiaAnterior: true, saldoDia: true, transferenciaEnviada: true, transferenciaRecebida: true, estornoTransferenciaEnviada: true, tarifaTransferenciaEnviada: true, estornoTarifaTransferenciaEnviada: true, estornoTarifaPixRecebido: true, splitPixDevolucaoEnviada: true } } }),
  baixarRelatorio: (e: EfiClient, id: string) => e.request<string>("GET", `/v2/gn/relatorios/${enc(id)}`),
};
