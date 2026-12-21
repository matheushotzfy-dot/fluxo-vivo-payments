import { VERIFY_SNIPPET } from "../SignatureGuide";

/** Tudo o que a documentação mostra como exemplo. Os eventos e o formato dos webhooks são os que o banco e o worker enviam de verdade. */

export const SIGNATURE_HEADER = "X-CoinPag-Signature";

export const WEBHOOK_HEADERS: Array<[string, string]> = [
  [SIGNATURE_HEADER, "t=<hora>,v1=<assinatura>. A hora vem em segundos."],
  ["X-CoinPag-Event", "Nome do evento, como payment.approved."],
  ["X-CoinPag-Delivery", "ID da entrega. É o mesmo em todas as tentativas do mesmo evento."],
  ["X-CoinPag-Timestamp", "Hora do envio, em segundos. É o mesmo t da assinatura."],
  ["Content-Type", "application/json"],
  ["User-Agent", "CoinPag-Webhooks/1.0"],
];

export const PAYMENT_EVENT_EXAMPLE = `{
  "event": "payment.approved",
  "created_at": "2026-11-24T21:10:32Z",
  "data": {
    "id": "b4b1c1e0-9f6a-4a2c-8f7f-1e2d3c4b5a6d",
    "external_id": null,
    "status": "completed",
    "amount_cents": 19700,
    "net_amount_cents": 18620,
    "payment_method": "pix",
    "processor": "adquirente-exemplo",
    "customer": {
      "name": "Maria Souza",
      "email": "maria@exemplo.com",
      "document": "12345678900"
    },
    "metadata": {},
    "created_at": "2026-11-24T21:08:05.412Z"
  }
}`;

export const PAYOUT_EVENT_EXAMPLE = `{
  "event": "payout.approved",
  "created_at": "2026-11-24T21:30:00Z",
  "data": {
    "id": "7c0e2a9d-5b1f-4e63-9a8d-2f4b6c8e0a13",
    "status": "approved",
    "amount_cents": 150000,
    "net_amount_cents": 147500,
    "fee_cents": 2500,
    "withdrawal_type": "pix",
    "created_at": "2026-11-24T20:55:41.120Z"
  }
}`;

export const PAYMENT_FIELDS: Array<{ name: string; type: string; desc: string }> = [
  { name: "event", type: "texto", desc: "Nome do evento, igual ao cabeçalho X-CoinPag-Event." },
  { name: "created_at", type: "data ISO", desc: "Quando o evento foi gerado, em UTC." },
  { name: "data.id", type: "uuid", desc: "ID da venda. Use para ligar o evento ao seu pedido." },
  { name: "data.external_id", type: "texto ou nulo", desc: "ID do pedido no seu sistema, quando houver." },
  { name: "data.status", type: "texto", desc: "Situação da venda no momento do evento, a mesma que aparece em Vendas." },
  { name: "data.amount_cents", type: "inteiro", desc: "Valor cobrado do cliente, em centavos. 19700 é R$ 197,00." },
  { name: "data.net_amount_cents", type: "inteiro", desc: "O que sobra para você depois das taxas, em centavos." },
  { name: "data.payment_method", type: "texto", desc: "pix, boleto ou cartão." },
  { name: "data.processor", type: "texto", desc: "Quem processou o pagamento. O valor do exemplo é ilustrativo: o nome definitivo sai quando o adquirente entrar no ar." },
  { name: "data.customer", type: "objeto", desc: "Nome, e-mail e documento do cliente." },
  { name: "data.metadata", type: "objeto", desc: "Dados extras da venda, como UTMs." },
];

export const NODE_RECEIVER = `${VERIFY_SNIPPET}

import express from "express";

const app = express();

// express.raw entrega o corpo sem alterar, que é o que a assinatura cobre
app.post("/webhooks/coinpag", express.raw({ type: "application/json" }), (req, res) => {
  const raw = req.body.toString("utf8");
  if (!isFromCoinPag(raw, req.header("X-CoinPag-Signature") ?? "", process.env.COINPAG_WEBHOOK_SECRET)) {
    return res.sendStatus(401);
  }
  const evento = JSON.parse(raw);
  // guarde req.header("X-CoinPag-Delivery") para ignorar repetidos e trate evento.event
  res.sendStatus(200);
});`;

export const PYTHON_RECEIVER = `import hashlib
import hmac
import os
import time

from flask import Flask, request

app = Flask(__name__)


def is_from_coinpag(raw_body: bytes, header: str, secret: str) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
    t = parts.get("t", "")
    expected = hmac.new(secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
    fresh = t.isdigit() and abs(time.time() - int(t)) < 300
    return fresh and hmac.compare_digest(parts.get("v1", ""), expected)


@app.post("/webhooks/coinpag")
def webhook():
    header = request.headers.get("X-CoinPag-Signature", "")
    if not is_from_coinpag(request.get_data(), header, os.environ["COINPAG_WEBHOOK_SECRET"]):
        return "", 401
    evento = request.get_json()
    # guarde X-CoinPag-Delivery para ignorar repetidos e trate evento["event"]
    return "", 200`;

export const PHP_RECEIVER = `<?php
$secret = getenv('COINPAG_WEBHOOK_SECRET');
$raw = file_get_contents('php://input');
$header = $_SERVER['HTTP_X_COINPAG_SIGNATURE'] ?? '';

parse_str(str_replace(',', '&', $header), $parts); // t=...&v1=...
$t = $parts['t'] ?? '';
$expected = hash_hmac('sha256', $t . '.' . $raw, $secret);
$fresh = ctype_digit($t) && abs(time() - (int) $t) < 300;

if (!$fresh || !hash_equals($expected, $parts['v1'] ?? '')) {
    http_response_code(401);
    exit;
}

$evento = json_decode($raw, true);
// guarde X-CoinPag-Delivery para ignorar repetidos e trate $evento['event']
http_response_code(200);`;

/**
 * Prévia da API Pix da CoinPag Sub (desenho em `docs/sub/api.md`). Nada aqui responde hoje: as rotas, os campos e os
 * códigos podem mudar antes da abertura. A tela mostra tudo marcado "Em breve".
 */
export interface ApiRoute { method: "GET" | "POST" | "DELETE"; path: string; desc: string; money?: boolean }
export interface ApiGroup { id: string; title: string; text: string; routes: ApiRoute[] }

export const API_PREVIEW: ApiGroup[] = [
  {
    id: "cobrancas", title: "Cobranças Pix (entrada)", text: "QR Code dinâmico para os compradores dos seus sellers, consulta do Pix recebido e devolução.",
    routes: [
      { method: "POST", path: "/v1/pix/cobrancas", desc: "Cria cobrança imediata, com expiração" },
      { method: "GET", path: "/v1/pix/cobrancas/{id}", desc: "Consulta por ID, txid ou id_externo" },
      { method: "GET", path: "/v1/pix/cobrancas", desc: "Lista com filtros" },
      { method: "POST", path: "/v1/pix/cobrancas/{id}/cancelar", desc: "Cancela cobrança ainda não paga" },
      { method: "POST", path: "/v1/pix/recebidos/{e2e_id}/devolucoes", desc: "Devolve total ou parcial", money: true },
    ],
  },
  {
    id: "envios", title: "Envios Pix (saída)", text: "Saque do seller e pagamento a fornecedor por chave, QR Code ou dados bancários, um a um ou em lote.",
    routes: [
      { method: "POST", path: "/v1/pix/envios", desc: "Envia por chave, QR Code ou dados bancários", money: true },
      { method: "GET", path: "/v1/pix/envios/{id}", desc: "Consulta por ID, e2e_id ou id_externo" },
      { method: "GET", path: "/v1/pix/envios", desc: "Lista" },
      { method: "POST", path: "/v1/pix/lotes", desc: "Cria lote de envios e valida as linhas", money: true },
    ],
  },
  {
    id: "conta", title: "Saldo, extrato e MED", text: "O que a conta tem, cada lançamento e as infrações Pix com prazo de defesa.",
    routes: [
      { method: "GET", path: "/v1/saldo", desc: "Disponível, a liberar e bloqueios" },
      { method: "GET", path: "/v1/extrato", desc: "Lançamentos por período" },
      { method: "GET", path: "/v1/med/infracoes", desc: "MEDs abertos e encerrados" },
      { method: "POST", path: "/v1/med/infracoes/{id}/defesa", desc: "Envia a defesa com anexos" },
    ],
  },
];

/** Formato do erro na API Pix (prévia). */
export const API_ERROR_EXAMPLE = `{
  "erro": {
    "codigo": "limite_diario_excedido",
    "mensagem": "O limite diário de envios desta subconta é R$ 50.000,00. Restam R$ 1.200,00.",
    "status": 422,
    "request_id": "req_01J9X2…"
  }
}`;

export const API_ERRORS: Array<[string, string, string]> = [
  ["400", "campo_obrigatorio", "Campo faltando ou malformado. Também: json_invalido, formato_invalido, idempotencia_obrigatoria."],
  ["401", "token_invalido", "Sem autenticação válida. Também: token_expirado, assinatura_invalida."],
  ["403", "escopo_insuficiente", "Autenticado, mas sem permissão. Também: ip_nao_liberado, empresa_nao_aprovada, subconta_bloqueada."],
  ["404", "nao_encontrado", "Não existe na sua conta."],
  ["409", "conflito_idempotencia", "A mesma Idempotency-Key com outro corpo. Também: requisicao_em_andamento, id_externo_repetido."],
  ["422", "saldo_insuficiente", "Regra de negócio. Também: limite_diario_excedido, favorecido_bloqueado, prazo_encerrado."],
  ["429", "muitas_requisicoes", "Passou do limite de chamadas. Respeite o Retry-After."],
  ["500", "erro_interno", "Erro nosso. Fale com o suporte e informe o request_id."],
  ["503", "provedor_indisponivel", "A instituição parceira está fora. Em envio de Pix, consulte antes de reenviar."],
];

export const RATE_LIMITS: Array<[string, string, string]> = [
  ["Criar cobrança", "50 por segundo, rajada de 200", "Por credencial."],
  ["Consultas (GET)", "100 por segundo", "Por credencial."],
  ["Envio de Pix", "20 por segundo, rajada de 50", "Por credencial."],
  ["Lotes", "5 lotes por minuto", "Por credencial."],
];
