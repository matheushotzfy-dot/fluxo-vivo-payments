import { afterEach, describe, expect, it, vi } from "vitest";
import { aiSettings, DEFAULT_AI_BASE_URL, LOVABLE_AI_GATEWAY, stripJsonFence } from "../../supabase/functions/_shared/ai";
import { buildCorsHeaders, devOriginsAllowed, isAllowedOrigin, isAllowedRedirectUrl, previewProjectId, toPublicUrl } from "../../supabase/functions/_shared/security";

const PROJECT = "4f3c262b-4ef0-4029-b763-2a7538f0ffcb";
const OLD_PROJECT = "8b85380d-bbad-44c2-8000-ac99dd36affb";

function withEnv(values: Record<string, string>) {
  vi.stubGlobal("Deno", { env: { get: (k: string) => values[k] } });
}

const corsOf = (origin: string | null) => buildCorsHeaders(new Request("https://fn.example/x", { headers: origin === null ? {} : { Origin: origin } }));

afterEach(() => vi.unstubAllGlobals());

describe("origens de desenvolvimento", () => {
  it("sem a variável, entram localhost e só a prévia DESTE projeto no Lovable", () => {
    withEnv({});
    expect(devOriginsAllowed()).toBe(true);
    expect(previewProjectId()).toBe(PROJECT);
    expect(isAllowedOrigin("http://localhost:8080")).toBe(true);
    expect(isAllowedOrigin(`https://id-preview--${PROJECT}.lovable.app`)).toBe(true);
    expect(isAllowedOrigin(`https://preview--${PROJECT}.lovable.app`)).toBe(true);
    expect(isAllowedOrigin(`https://${PROJECT}.lovableproject.com`)).toBe(true);
    expect(isAllowedOrigin("https://outro-site.lovable.app")).toBe(false);
  });

  it("domínio e projeto antigos (marca anterior) não são mais confiáveis", () => {
    withEnv({});
    expect(isAllowedOrigin("https://loja-exemplo.com.br")).toBe(false);
    expect(isAllowedOrigin("https://www.loja-exemplo.com.br")).toBe(false);
    expect(isAllowedOrigin("https://biz-blossom-gate.lovable.app")).toBe(false);
    expect(isAllowedOrigin(`https://id-preview--${OLD_PROJECT}.lovable.app`)).toBe(false);
  });

  it("host que só contém o id do projeto não passa", () => {
    withEnv({});
    expect(isAllowedOrigin(`https://evil-${PROJECT}.lovable.app`)).toBe(false);
    expect(isAllowedOrigin(`https://id-preview--${PROJECT}.lovable.app.evil.com`)).toBe(false);
    expect(isAllowedOrigin(`http://id-preview--${PROJECT}.lovable.app`)).toBe(false);
    expect(isAllowedOrigin(`https://id-preview--${PROJECT}.lovable.app:8443`)).toBe(false);
  });

  it("o segredo PREVIEW_PROJECT_ID troca o projeto (valor que não é UUID é ignorado)", () => {
    withEnv({ PREVIEW_PROJECT_ID: OLD_PROJECT });
    expect(isAllowedOrigin(`https://id-preview--${OLD_PROJECT}.lovable.app`)).toBe(true);
    expect(isAllowedOrigin(`https://id-preview--${PROJECT}.lovable.app`)).toBe(false);
    withEnv({ PREVIEW_PROJECT_ID: "qualquer.coisa" });
    expect(previewProjectId()).toBe(PROJECT);
  });

  it("em servidor próprio (ALLOW_DEV_ORIGINS=false) só o domínio do site (SITE_ORIGINS) fala com as funções", () => {
    withEnv({ ALLOW_DEV_ORIGINS: "false", SITE_ORIGINS: "https://exemplo.com.br, https://www.exemplo.com.br/" });
    expect(devOriginsAllowed()).toBe(false);
    expect(isAllowedOrigin("https://exemplo.com.br")).toBe(true);
    expect(isAllowedOrigin("https://www.exemplo.com.br")).toBe(true);
    expect(isAllowedOrigin("https://loja-exemplo.com.br")).toBe(false);
    expect(isAllowedOrigin("http://localhost:8080")).toBe(false);
    expect(isAllowedOrigin(`https://id-preview--${PROJECT}.lovable.app`)).toBe(false);
    expect(isAllowedOrigin(`https://${PROJECT}.lovableproject.com`)).toBe(false);
  });

  it("SITE_ORIGINS só aceita https", () => {
    withEnv({ SITE_ORIGINS: "http://exemplo.com.br,javascript:alert(1),https://ok.com.br" });
    expect(isAllowedOrigin("http://exemplo.com.br")).toBe(false);
    expect(isAllowedOrigin("https://ok.com.br")).toBe(true);
  });

  it("só valores claros de 'não' desligam", () => {
    for (const v of ["false", "0", "off", "NO", " False "]) { withEnv({ ALLOW_DEV_ORIGINS: v }); expect(devOriginsAllowed()).toBe(false); }
    for (const v of ["true", "1", "", "sim"]) { withEnv({ ALLOW_DEV_ORIGINS: v }); expect(devOriginsAllowed()).toBe(true); }
  });
});

describe("CORS", () => {
  it("origem recusada (inclusive a literal null) não recebe Access-Control-Allow-Origin", () => {
    withEnv({ SITE_ORIGINS: "https://exemplo.com.br" });
    expect(corsOf("null")["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsOf("https://evil.example")["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsOf(null)["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsOf("https://exemplo.com.br")["Access-Control-Allow-Origin"]).toBe("https://exemplo.com.br");
    expect(corsOf("https://evil.example").Vary).toBe("Origin");
  });

  it("retorno de link por e-mail só para origem confiável", () => {
    withEnv({ SITE_ORIGINS: "https://exemplo.com.br", ALLOW_DEV_ORIGINS: "false" });
    expect(isAllowedRedirectUrl("https://exemplo.com.br/auth")).toBe(true);
    expect(isAllowedRedirectUrl("https://loja-exemplo.com.br/auth")).toBe(false);
    expect(isAllowedRedirectUrl("https://user:pw@exemplo.com.br/auth")).toBe(false);
    expect(isAllowedRedirectUrl("http://localhost:8080/auth")).toBe(false);
    expect(isAllowedRedirectUrl("não é url")).toBe(false);
  });
});

describe("link assinado com o endereço de fora", () => {
  const signed = "http://api-gw:8000/storage/v1/object/sign/race-assets/a/b.png?token=abc";

  it("troca o endereço interno pelo público e mantém caminho e assinatura", () => {
    expect(toPublicUrl(signed, "http://api-gw:8000", "https://api.exemplo.com.br")).toBe("https://api.exemplo.com.br/storage/v1/object/sign/race-assets/a/b.png?token=abc");
    expect(toPublicUrl(signed, "http://api-gw:8000/", "https://api.exemplo.com.br/")).toBe("https://api.exemplo.com.br/storage/v1/object/sign/race-assets/a/b.png?token=abc");
  });

  it("no Lovable (sem endereço público, ou igual) o link volta como veio", () => {
    const hosted = "https://abc.supabase.co/storage/v1/object/sign/x?token=1";
    expect(toPublicUrl(hosted, "https://abc.supabase.co", "")).toBe(hosted);
    expect(toPublicUrl(hosted, "https://abc.supabase.co", "https://abc.supabase.co")).toBe(hosted);
  });

  it("não mexe em link de outro host nem em host que só começa igual", () => {
    expect(toPublicUrl("https://cdn.exemplo.com/a.png", "http://api-gw:8000", "https://api.exemplo.com.br")).toBe("https://cdn.exemplo.com/a.png");
    expect(toPublicUrl("http://api-gw:80001/a", "http://api-gw:8000", "https://api.exemplo.com.br")).toBe("http://api-gw:80001/a");
    expect(toPublicUrl(signed, "nada", "https://api.exemplo.com.br")).toBe(signed);
  });
});

describe("provedor da análise por IA", () => {
  const env = (values: Record<string, string>) => (k: string) => values[k];

  it("sem chave nenhuma fica indisponível", () => {
    expect(aiSettings("m", env({}))).toBeNull();
  });

  it("no Lovable usa o gateway e o modelo de lá", () => {
    const s = aiSettings("openai/modelo", env({ LOVABLE_API_KEY: "k" }))!;
    expect(s.kind).toBe("lovable");
    expect(s.baseURL).toBe(LOVABLE_AI_GATEWAY);
    expect(s.model).toBe("openai/modelo");
    expect(s.headers["Lovable-API-Key"]).toBe("k");
  });

  it("provedor próprio vence o gateway e não leva cabeçalho do Lovable", () => {
    const s = aiSettings("openai/modelo", env({ LOVABLE_API_KEY: "k", AI_API_KEY: "own", AI_MODEL: "meu-modelo" }))!;
    expect(s).toEqual({ kind: "own", baseURL: DEFAULT_AI_BASE_URL, apiKey: "own", model: "meu-modelo", headers: {} });
    expect(aiSettings("m", env({ AI_API_KEY: "own", AI_MODEL: "x", AI_BASE_URL: "https://ia.exemplo.com/v1/" }))!.baseURL).toBe("https://ia.exemplo.com/v1");
  });

  it("configuração pela metade falha fechada, mesmo com a chave do Lovable presente", () => {
    expect(aiSettings("m", env({ AI_API_KEY: "own", LOVABLE_API_KEY: "k" }))).toBeNull();
    expect(aiSettings("m", env({ AI_API_KEY: "own", AI_MODEL: "x", AI_BASE_URL: "http://ia.exemplo.com/v1" }))).toBeNull();
    expect(aiSettings("m", env({ AI_API_KEY: "own", AI_MODEL: "x", AI_BASE_URL: "https://user:pw@ia.exemplo.com/v1" }))).toBeNull();
  });

  it("tira a cerca de código em volta do JSON", () => {
    expect(stripJsonFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripJsonFence(' {"a":1} ')).toBe('{"a":1}');
  });
});
