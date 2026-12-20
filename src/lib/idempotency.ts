import { useCallback, useRef } from "react";

/** Chave aleatória segura (8 a 128 caracteres de [A-Za-z0-9_-], como o servidor exige). */
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Chave de idempotência de um pedido que mexe em dinheiro (ex.: saque em `sensitive-financial-action`).
 * - O mesmo pedido (mesmo conteúdo) repetido depois de uma resposta que NÃO chegou (queda de rede, tempo esgotado)
 *   reaproveita a chave: se o primeiro já passou no servidor, ele devolve o mesmo resultado em vez de criar outro.
 * - Depois de qualquer resposta do servidor (`settle()`), a chave é descartada: a próxima tentativa é um pedido novo.
 * - Mudou o conteúdo, chave nova.
 */
export function useIdempotencyKey() {
  const current = useRef<{ fingerprint: string; key: string } | null>(null);
  const keyFor = useCallback((payload: unknown) => {
    const fingerprint = JSON.stringify(payload);
    if (!current.current || current.current.fingerprint !== fingerprint) current.current = { fingerprint, key: newIdempotencyKey() };
    return current.current.key;
  }, []);
  const settle = useCallback(() => { current.current = null; }, []);
  return { keyFor, settle };
}
