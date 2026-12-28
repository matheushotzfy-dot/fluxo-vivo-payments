import { VERIFY_SNIPPET } from "../SignatureGuide";

/** Tudo o que a documentação mostra como exemplo. Os eventos e o formato dos webhooks são os que o banco e o worker enviam de verdade. */

export const SIGNATURE_HEADER = "X-CoinPag-Signature";

export const WEBHOOK_HEADERS: Array<[string, string]> = [
  [SIGNATURE_HEADER, "t=<hora>,v1=<assinatura>. A hora vem em segundos."],
  ["X-CoinPag-Event", "Nome do evento, como cobranca.paga."],
  ["X-CoinPag-Delivery", "ID da entrega. É o mesmo em todas as tentativas do mesmo evento."],
  ["X-CoinPag-Timestamp", "Hora do envio, em segundos. É o mesmo t da assinatura."],
  ["X-CoinPag-Environment", "producao ou teste. Só nos eventos da Sub; é o mesmo campo ambiente do corpo."],
  ["Content-Type", "application/json"],
  ["User-Agent", "CoinPag-Webhooks/1.0"],
];

/** Evento da Sub como sai do banco (app_private.sub_webhook_payload + sub_pix_charge_json). */
export const SUB_EVENT_EXAMPLE = `{
  "id": "evt_5f1c0a9e2b7d4c3a8e6f1d2c3b4a5968",
  "evento": "cobranca.paga",
  "criado_em": "2026-12-28T14:10:32Z",
  "ambiente": "producao",
  "conta": "001023",
  "dados": {
    "id": "cob_8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d",
    "txid": "cps8a7b6c5d4e3f2a1b0c9d8e7f6a",
    "tipo": "imediata",
    "status": "paga",
    "valor": 19700,
    "valor_pago": 19700,
    "id_externo": "pedido-4512",
    "criada_em": "2026-12-28T14:08:05.412Z",
    "paga_em": "2026-12-28T14:10:31Z",
    "e2e_id": "E18236120202612281410s0123456789",
    "pagador": { "nome": "Maria Souza", "documento": "***.456.789-**" },
    "ambiente": "producao"
  }
}`;

export const SUB_EVENT_FIELDS: Array<{ name: string; type: string; desc: string }> = [
  { name: "id", type: "texto", desc: "ID do evento. É o mesmo em toda nova tentativa: use para ignorar repetidos." },
  { name: "evento", type: "texto", desc: "Nome do evento, igual ao cabeçalho X-CoinPag-Event." },
  { name: "criado_em", type: "data ISO", desc: "Quando o evento aconteceu, em UTC." },
  { name: "ambiente", type: "texto", desc: "producao (dinheiro de verdade) ou teste (ambiente de teste da API)." },
  { name: "conta", type: "texto", desc: "Número da sua conta na Sub." },
  { name: "dados", type: "objeto", desc: "O objeto no mesmo formato da consulta na API: cobrança, Pix recebido, devolução, envio, lote, MED ou subconta. Valores em centavos." },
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

/** Formato do erro na API Pix. */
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
  ["401", "token_invalido", "Sem autenticação válida. Também: token_expirado, credencial_invalida, assinatura_invalida, assinatura_repetida."],
  ["403", "escopo_insuficiente", "Autenticado, mas sem permissão. Também: ip_nao_liberado, empresa_nao_aprovada, subconta_bloqueada."],
  ["404", "nao_encontrado", "Não existe na sua conta."],
  ["409", "conflito_idempotencia", "A mesma Idempotency-Key com outro corpo. Também: requisicao_em_andamento, id_externo_repetido."],
  ["422", "saldo_insuficiente", "Regra de negócio. Também: limite_diario_excedido, favorecido_bloqueado, prazo_encerrado."],
  ["429", "muitas_requisicoes", "Passou do limite de chamadas. Respeite o Retry-After."],
  ["500", "erro_interno", "Erro nosso. Fale com o suporte e informe o request_id."],
  ["501", "nao_suportado", "A rota existe no desenho, mas a instituição parceira não oferece (consulta do dono da chave)."],
  ["502", "provedor_indisponivel", "A instituição parceira não respondeu. Em envio de Pix, consulte antes de reenviar."],
  ["503", "provedor_nao_configurado", "A instituição parceira ainda não foi ligada em produção. Use o ambiente de teste."],
];

/** Os mesmos números de `rateGroup` em `supabase/functions/_shared/sub-core.ts` (por minuto, por credencial). */
export const RATE_LIMITS: Array<[string, string, string]> = [
  ["Criar cobrança e outras escritas", "3.000 por minuto", "Por credencial."],
  ["Consultas (GET)", "6.000 por minuto", "Por credencial."],
  ["Envio de Pix e devoluções", "1.200 por minuto", "Por credencial."],
  ["Lotes", "5 por minuto", "Por credencial. Pedido de token: 30 por minuto."],
];
