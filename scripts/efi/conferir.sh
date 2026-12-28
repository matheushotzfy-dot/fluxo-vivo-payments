#!/usr/bin/env bash
# Confere o cliente da Efí sem credenciais: gera uma CA e certificados de teste, sobe o servidor simulado
# (exige certificado de cliente) e roda o cliente com o .p12 de teste. Precisa de openssl, node e deno.
set -euo pipefail
cd "$(dirname "$0")/../.."
T=$(mktemp -d)
openssl req -x509 -newkey rsa:2048 -nodes -keyout $T/ca.key -out $T/ca.crt -days 1 -subj "/CN=CA de teste" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout $T/srv.key -out $T/srv.csr -subj "/CN=localhost" 2>/dev/null
printf "subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth" > $T/srv.ext
openssl x509 -req -in $T/srv.csr -CA $T/ca.crt -CAkey $T/ca.key -CAcreateserial -out $T/srv.crt -days 1 -extfile $T/srv.ext 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout $T/cli.key -out $T/cli.csr -subj "/CN=cliente-efi" 2>/dev/null
printf "basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth" > $T/cli.ext
openssl x509 -req -in $T/cli.csr -CA $T/ca.crt -CAkey $T/ca.key -CAcreateserial -out $T/cli.crt -days 1 -extfile $T/cli.ext 2>/dev/null
openssl pkcs12 -export -inkey $T/cli.key -in $T/cli.crt -out $T/cli.p12 -passout pass:senha-teste
node scripts/efi/servidor-simulado.mjs $T 8444 & SRV=$!; trap "kill $SRV; rm -rf $T" EXIT; sleep 1
# A CA de teste entra só para o cliente aceitar o servidor simulado (a Efí real usa certificado público).
export DENO_CERT=$T/ca.crt NO_PROXY=localhost,127.0.0.1
export EFI_CLIENT_ID=Client_Id_teste EFI_CLIENT_SECRET=Client_Secret_teste EFI_ENV=homologacao EFI_PIX_KEY=7d9f0335-8dcc-4054-9bf9-0dbd61d36906
export EFI_CERT_P12_BASE64=$(base64 -w0 $T/cli.p12) EFI_CERT_PASSWORD=senha-teste EFI_TEST_BASE_URL=https://localhost:8444
${DENO:-deno} run --node-modules-dir=none --allow-env --allow-net --allow-read scripts/efi/conferir-cliente.ts
