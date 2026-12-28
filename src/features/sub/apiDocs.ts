/**
 * O que a documentação da API mostra vem das MESMAS rotas que a função `sub-api` atende (`API_ROUTES` em
 * `supabase/functions/_shared/sub-core.ts`): rota que não está lá não aparece como disponível.
 */
import { API_ROUTES, type RouteDef } from "../../../supabase/functions/_shared/sub-core";

export const API_SCOPES: Array<{ id: string; label: string }> = [
  { id: "cobrancas.ler", label: "Ler cobranças e Pix recebidos" },
  { id: "cobrancas.escrever", label: "Criar e cancelar cobranças" },
  { id: "devolucoes.escrever", label: "Devolver Pix recebido" },
  { id: "envios.ler", label: "Ler envios e lotes" },
  { id: "envios.escrever", label: "Enviar Pix" },
  { id: "lotes.escrever", label: "Criar e confirmar lotes" },
  { id: "saldo.ler", label: "Ler saldo" },
  { id: "extrato.ler", label: "Ler extrato" },
];

const DESC: Record<string, string> = {
  cobranca_criar: "Cria cobrança imediata (QR dinâmico com expiração)",
  cobrancav_criar: "Cria cobrança com vencimento (multa, juros, desconto)",
  cobranca_listar: "Lista por período (inicio, fim, status, limite, cursor)",
  cobranca_txid: "Consulta pelo txid",
  cobranca_externo: "Consulta pelo seu id_externo",
  cobranca_ver: "Consulta pelo ID da Sub (cob_…)",
  cobranca_cancelar: "Cancela cobrança ainda não paga",
  recebido_ver: "Pix recebido pelo ID fim a fim",
  devolucao_criar: "Devolve tudo ou parte de um Pix recebido",
  devolucao_ver: "Consulta uma devolução (dev_…)",
  envio_criar: "Envia Pix por chave ou QR Code",
  envio_listar: "Lista envios por período",
  envio_ver: "Consulta por ID (env_…), ID fim a fim ou id_externo",
  envio_cancelar: "Cancela envio que ainda espera aprovação",
  chave_consultar: "Responde 501: a instituição parceira não informa o dono da chave antes do envio",
  lote_criar: "Cria lote (até 1.000 linhas) e devolve a validação",
  lote_confirmar: "Libera o lote (ou manda para aprovação pela alçada)",
  lote_ver: "Situação e contagens do lote",
  lote_itens: "Cada linha com o envio criado",
  lote_cancelar: "Cancela o que ainda não saiu",
  saldo: "Disponível, a liberar, bloqueios e reservado para envios",
  extrato: "Lançamentos do razão por período",
  sandbox_pagar: "Só no teste: paga a cobrança na hora",
};

export interface DocRoute { method: string; path: string; desc: string; money: boolean; scope: string | null }
export interface DocGroup { id: string; title: string; text: string; routes: DocRoute[] }

const GROUPS: Array<{ id: string; title: string; text: string; match: (r: RouteDef) => boolean }> = [
  { id: "api-cobrancas", title: "Cobranças e Pix recebidos", text: "QR Code dinâmico para os compradores dos seus sellers, consulta do Pix recebido e devolução.", match: (r) => /cobranca|recebido|devolucao/.test(r.name) && !r.sandboxOnly },
  { id: "api-envios", title: "Envios e lotes", text: "Saque do seller e pagamento a fornecedor por chave ou QR Code, um a um ou em lote.", match: (r) => /envio|lote|chave/.test(r.name) },
  { id: "api-conta", title: "Saldo e extrato", text: "O que a conta tem e cada lançamento do razão.", match: (r) => r.name === "saldo" || r.name === "extrato" },
  { id: "api-sandbox", title: "Só no ambiente de teste", text: "Rotas para simular o que no real depende do pagador.", match: (r) => !!r.sandboxOnly },
];

export const API_REFERENCE: DocGroup[] = GROUPS.map((g) => ({
  id: g.id, title: g.title, text: g.text,
  routes: API_ROUTES.filter(g.match).map((r) => ({ method: r.method, path: r.pattern, desc: DESC[r.name] ?? r.name, money: r.money, scope: r.scope })),
}));

/** O que está no desenho (`docs/sub/api.md`) e ainda NÃO responde. */
export const API_NOT_YET: string[] = [
  "MED (infrações e defesa) e arquivos",
  "Subcontas, split e transferência entre subcontas",
  "Liquidação e exportação do extrato",
  "Cadastro de webhooks pela API (faça em Integrações → Webhooks)",
  "Envio por dados bancários e consulta do dono da chave",
  "mTLS do cliente (certificado opcional)",
];

/** Exemplo de assinatura das rotas de dinheiro (Node.js). */
export const SIGN_SNIPPET = `import crypto from "node:crypto";

// segredo = "Segredo de assinatura" mostrado ao criar a credencial
function assinar(segredo, metodo, caminhoComQuery, corpoTexto) {
  const ts = Math.floor(Date.now() / 1000).toString();
  const hashCorpo = crypto.createHash("sha256").update(corpoTexto).digest("hex");
  const texto = \`\${ts}.\${metodo.toUpperCase()}.\${caminhoComQuery}.\${hashCorpo}\`;
  const v1 = crypto.createHmac("sha256", segredo).update(texto).digest("hex");
  return { "X-CPS-Timestamp": ts, "X-CPS-Signature": \`v1=\${v1}\` };
}

const corpo = JSON.stringify({ valor: 1500, destino: { tipo: "chave", chave: "ana@exemplo.com" } });
const headers = {
  Authorization: \`Bearer \${token}\`,
  "Content-Type": "application/json",
  "Idempotency-Key": crypto.randomUUID(),
  ...assinar(process.env.CPS_SIGNING_SECRET, "POST", "/v1/pix/envios", corpo),
};`;

export const TOKEN_SNIPPET = `curl -X POST "$API/v1/oauth/token" \\
  -u "cps_test_...:cpss_..." \\
  -d "grant_type=client_credentials"
# { "access_token": "cpst_...", "token_type": "Bearer", "expires_in": 3600, "scope": "..." }`;

export const CHARGE_SNIPPET = `curl -X POST "$API/v1/pix/cobrancas" \\
  -H "Authorization: Bearer cpst_..." \\
  -H "Idempotency-Key: pedido-98765" \\
  -H "Content-Type: application/json" \\
  -d '{ "valor": 15000, "expiracao_segundos": 3600, "id_externo": "pedido-98765" }'`;
