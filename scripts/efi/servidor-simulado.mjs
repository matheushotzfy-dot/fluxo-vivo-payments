// Servidor que imita a Efí para conferir o cliente `supabase/functions/_shared/efi.ts` sem credenciais:
// HTTPS que EXIGE certificado de cliente (como a Efí), token OAuth e respostas copiadas das fixtures oficiais.
// Uso: node scripts/efi/servidor-simulado.mjs <dir-dos-certificados> [porta]
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2]; const port = Number(process.argv[3] ?? 8444);
const fx = (n) => JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "../../src/test/fixtures/efi", n), "utf8"));
const seen = { envios: new Map() };
const server = https.createServer({ key: fs.readFileSync(path.join(dir, "srv.key")), cert: fs.readFileSync(path.join(dir, "srv.crt")), ca: fs.readFileSync(path.join(dir, "ca.crt")), requestCert: true, rejectUnauthorized: true }, (req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    const send = (s, o) => { res.writeHead(s, { "content-type": "application/json", "bucket-size": "99" }); res.end(JSON.stringify(o)); };
    const cn = req.socket.getPeerCertificate()?.subject?.CN;
    if (req.url === "/oauth/token") {
      const ok = req.headers.authorization === "Basic " + Buffer.from("Client_Id_teste:Client_Secret_teste").toString("base64") && JSON.parse(body || "{}").grant_type === "client_credentials";
      return ok ? send(200, fx("token.json")) : send(401, { error: "invalid_client" });
    }
    if (req.headers.authorization !== "Bearer " + fx("token.json").access_token) return send(401, { nome: "token_invalido" });
    let m;
    if ((m = req.url.match(/^\/v2\/cob\/([A-Za-z0-9]+)$/)) && req.method === "PUT") { const b = JSON.parse(body); return send(201, { ...fx("cob-criada.json"), txid: m[1], valor: b.valor, chave: b.chave, cn }); }
    if ((m = req.url.match(/^\/v3\/gn\/pix\/([A-Za-z0-9]+)$/)) && req.method === "PUT") {
      const b = JSON.parse(body);
      if (b.valor === "99.99") return send(504, {}); // resultado desconhecido
      if (b.valor === "50.00") return send(422, fx("erro-gn.json"));
      if (seen.envios.has(m[1])) return send(409, { nome: "id_envio_duplicado", mensagem: "idEnvio já utilizado" });
      seen.envios.set(m[1], b); return send(201, { ...fx("envio-resposta.json"), idEnvio: m[1], valor: b.valor });
    }
    if ((m = req.url.match(/^\/v2\/gn\/pix\/enviados\/id-envio\/([A-Za-z0-9]+)$/))) return seen.envios.has(m[1]) ? send(200, { ...fx("envio-consulta.json"), idEnvio: m[1] }) : send(404, { nome: "nao_encontrado" });
    if (req.url.startsWith("/v2/gn/saldo")) return send(200, fx("saldo.json"));
    send(404, { nome: "rota_desconhecida" });
  });
});
server.listen(port, () => console.log("pronto", port));
