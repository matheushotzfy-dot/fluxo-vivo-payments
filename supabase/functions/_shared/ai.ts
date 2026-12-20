/**
 * De onde vem a análise por IA (ficha de risco do seller e achados de segurança).
 *
 * Dentro do Lovable ela passa pelo gateway do Lovable (segredo LOVABLE_API_KEY, que só existe lá).
 * Em servidor próprio, defina um provedor compatível com a API da OpenAI (chat completions):
 *
 *   AI_API_KEY   chave do provedor
 *   AI_MODEL     nome do modelo nesse provedor (obrigatório: não escolhemos um por conta própria)
 *   AI_BASE_URL  endereço da API, só https (padrão: https://api.openai.com/v1)
 *
 * Sem nenhuma das duas configurações as funções respondem 503 "Análise de IA indisponível" e o resto do painel
 * segue funcionando.
 *
 * Sem `Deno` direto, para o vitest importar.
 */
export const LOVABLE_AI_GATEWAY = "https://ai.gateway.lovable.dev/v1";
export const DEFAULT_AI_BASE_URL = "https://api.openai.com/v1";

export interface AiSettings {
  /** "own" = provedor configurado no servidor; "lovable" = gateway do Lovable. */
  kind: "own" | "lovable";
  baseURL: string;
  apiKey: string;
  model: string;
  headers: Record<string, string>;
}

type EnvGet = (name: string) => string | undefined;

const denoEnv: EnvGet = (name) => {
  try {
    return (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(name);
  } catch {
    return undefined;
  }
};

function httpsBase(value: string): string | null {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** `lovableModel` é o modelo usado no gateway do Lovable; o provedor próprio usa sempre AI_MODEL. */
export function aiSettings(lovableModel: string, get: EnvGet = denoEnv): AiSettings | null {
  const ownKey = (get("AI_API_KEY") ?? "").trim();
  if (ownKey) {
    const model = (get("AI_MODEL") ?? "").trim();
    const baseURL = httpsBase((get("AI_BASE_URL") ?? "").trim() || DEFAULT_AI_BASE_URL);
    // Configuração pela metade falha fechada: melhor "indisponível" do que mandar dados de seller para o lugar errado.
    if (!model || !baseURL) return null;
    return { kind: "own", baseURL, apiKey: ownKey, model, headers: {} };
  }
  const lovableKey = (get("LOVABLE_API_KEY") ?? "").trim();
  if (lovableKey) {
    return { kind: "lovable", baseURL: LOVABLE_AI_GATEWAY, apiKey: lovableKey, model: lovableModel, headers: { "Lovable-API-Key": lovableKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" } };
  }
  return null;
}

/** Tira a cerca de código que alguns modelos põem em volta do JSON. */
export function stripJsonFence(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
}
