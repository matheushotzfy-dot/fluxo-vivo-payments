/** Integrações: webhooks e entregas, chaves de API e apps. */
import { ago, inDays, uid, world } from "../core";
import type { Row } from "../db";
import { anaSales, PAID } from "./sales";

const { ana } = world;
const HOOKS = [
  { key: "erp", url: "https://api.gatewayexemplo.com.br/webhooks/coinpag", events: ["payment.approved", "payment.refunded", "chargeback.received"], active: true },
  { key: "crm", url: "https://hooks.crm-exemplo.com.br/coinpag/vendas", events: ["payment.created", "payment.approved", "payment.expired"], active: true },
  { key: "old", url: "https://antigo.gatewayexemplo.com.br/retorno", events: ["payment.approved"], active: false },
];
const hookRows = (): Row[] => HOOKS.map((h, i) => ({
  id: uid(`hook:${h.key}`), user_id: ana.id, url: h.url, events: h.events, is_active: h.active, secret_masked: `whsec_••••••${uid(h.key).slice(0, 4)}`, created_at: ago(120 - i * 30), updated_at: ago(3 + i),
}));
const APPS = [
  { name: "utmify", events: ["Purchase", "PixGenerated", "Refund"], active: true },
  { name: "zapi", events: ["Purchase", "PixGenerated"], active: true },
  { name: "notazz", events: ["Purchase", "Refund"], active: false },
];
const appRows = (): Row[] => APPS.map((a, i) => ({
  id: uid(`app:${a.name}`), user_id: ana.id, app_name: a.name, events: a.events, is_active: a.active, has_api_key: true, api_key_masked: `••••••••${uid(a.name).slice(0, 4)}`,
  api_url: null, webhook_url: null, product_id: null, config: {}, created_at: ago(70 - i * 15), updated_at: ago(4 + i),
}));

function deliveries(kind: "hook" | "app"): Row[] {
  const sales = anaSales().filter((t) => PAID.has(t.status)).slice(0, 34);
  return sales.map((t, i) => {
    const failed = i % 9 === 4;
    const pending = i === 0;
    const base = {
      user_id: ana.id, transaction_id: t.id, attempt: failed ? 5 : 1, created_at: t.created_at, updated_at: t.created_at,
      delivered_at: failed || pending ? null : t.created_at, error: failed ? "O servidor respondeu 500 (Internal Server Error)" : null, next_retry_at: pending ? inDays(0.001) : null,
      response_status: failed ? 500 : pending ? null : 200, response_body: failed ? '{"error":"database timeout"}' : pending ? null : '{"received":true}',
      payload: { event: "payment.approved", created_at: t.created_at, data: { id: t.id, amount: t.amount, net_amount: t.net_amount, status: "approved", payment_method: t.payment_method, customer: { name: t.customer_name, email: t.customer_email } } },
    };
    if (kind === "hook") return { ...base, id: uid(`whd:${t.id}`), webhook_config_id: uid(`hook:${i % 3 === 2 ? "crm" : "erp"}`), event: i % 7 === 3 ? "payment.refunded" : "payment.approved", status: failed ? "failed" : pending ? "pending" : "delivered" };
    return { ...base, id: uid(`apd:${t.id}`), integration_id: uid(`app:${i % 2 ? "zapi" : "utmify"}`), app_name: i % 2 ? "zapi" : "utmify", event: "Purchase", status: failed ? "exhausted" : pending ? "pending" : "delivered" };
  });
}

export const integrationTables: Record<string, () => Row[]> = {
  webhook_configs: hookRows,
  webhook_configs_safe: hookRows,
  webhook_deliveries: () => deliveries("hook"),
  app_integrations: appRows,
  app_integrations_safe: appRows,
  app_deliveries: () => deliveries("app"),
  api_keys: () => [
    { id: uid("key:1"), user_id: ana.id, name: "Servidor de produção", public_key: "pk_live_8f3a41c7b92ed605", secret_key_prefix: "sk_live_7Hq2", secret_key_hash: null, hash_version: "v2", permissions: ["cobrancas.escrever", "cobrancas.ler", "devolucoes.escrever", "saldo.ler", "extrato.ler", "subcontas.ler"], ip_allowlist: [], is_active: true, last_used_at: ago(0.2), expires_at: inDays(61), revoked_at: null, created_at: ago(29), updated_at: ago(29) },
    { id: uid("key:2"), user_id: ana.id, name: "Worker de saques", public_key: "pk_live_c21d07aa5e44b318", secret_key_prefix: "sk_live_9xKe", secret_key_hash: null, hash_version: "v2", permissions: ["envios.escrever", "envios.ler", "lotes.escrever"], ip_allowlist: [], is_active: true, last_used_at: ago(6), expires_at: inDays(9), revoked_at: null, created_at: ago(81), updated_at: ago(81) },
    { id: uid("key:3"), user_id: ana.id, name: "Homologação", public_key: "pk_live_05be83f1a7c29d64", secret_key_prefix: "sk_live_4Lm0", secret_key_hash: null, hash_version: "v2", permissions: ["cobrancas.ler"], ip_allowlist: [], is_active: false, last_used_at: ago(70), expires_at: ago(12), revoked_at: ago(12), created_at: ago(102), updated_at: ago(12) },
  ],
  product_pixels: () => [], // product_pixels_safe (a visão que a tela lê) mora em catalog.ts
};
