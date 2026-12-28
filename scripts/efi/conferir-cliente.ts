// Confere o cliente da Efí (mTLS + token + chamadas) contra `servidor-simulado.mjs`.
// Uso: EFI_* apontando para os certificados de teste; ver scripts/efi/conferir.sh.
import { efiApi, getEfi, buildCobBody, buildEnvioBody, parseCob, parseEnvio, parseSaldo, newTxid } from "../../supabase/functions/_shared/efi.ts";
const assert = (c: unknown, m: string) => { if (!c) { console.error("FALHOU:", m); Deno.exit(1); } console.log("ok:", m); };
const g = await getEfi();
if (!g.ok) { console.error(g); Deno.exit(1); }
const efi = g.efi;
const txid = newTxid();
const cob = await efiApi.criarCob(efi, txid, buildCobBody({ valorCentavos: 3700, expiracaoSegundos: 3600, chave: efi.pixKey }));
assert(cob.ok && parseCob(cob.data)?.txid === txid && parseCob(cob.data)?.status === "ativa", "cria cobrança com mTLS e token");
const id = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const env1 = await efiApi.enviarPix(efi, id, buildEnvioBody({ valorCentavos: 500, chavePagador: efi.pixKey, favorecido: { chave: "joao@exemplo.com" } }));
assert(env1.ok && parseEnvio(env1.data)?.status === "em_processamento", "envia Pix");
const env2 = await efiApi.enviarPix(efi, id, buildEnvioBody({ valorCentavos: 500, chavePagador: efi.pixKey, favorecido: { chave: "joao@exemplo.com" } }));
assert(!env2.ok && env2.error.codigo === "conflito_no_provedor", "mesmo idEnvio não paga duas vezes");
const cons = await efiApi.consultarEnvio(efi, id);
assert(cons.ok && parseEnvio(cons.data)?.status === "concluido", "consulta por idEnvio");
const amb = await efiApi.enviarPix(efi, "b".repeat(32), buildEnvioBody({ valorCentavos: 9999, chavePagador: efi.pixKey, favorecido: { chave: "x@y.com" } }));
assert(!amb.ok && amb.error.ambiguous === true, "5XX no envio fica como resultado desconhecido");
const semSaldo = await efiApi.enviarPix(efi, "c".repeat(32), buildEnvioBody({ valorCentavos: 5000, chavePagador: efi.pixKey, favorecido: { chave: "x@y.com" } }));
assert(!semSaldo.ok && semSaldo.error.codigo === "saldo_insuficiente", "erro da Efí traduzido");
const s = await efiApi.saldo(efi);
assert(s.ok && parseSaldo(s.data)?.saldoCentavos === 123456, "lê saldo");
console.log("TUDO CERTO");
