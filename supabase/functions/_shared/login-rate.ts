/**
 * Travas de login com reserva atômica da tentativa (SQL `reserve_rate_limit` / `release_rate_limit`, aplicado em
 * 2026-12-20, deploy/banco/aplicado-2026-12-20.sql).
 *
 * Antes cada login fazia `peek_rate_limit` → senha → `bump_rate_limit`: uma rajada em paralelo passava inteira pelo
 * `peek` antes de qualquer `bump`. Agora a tentativa é reservada ANTES de conferir a senha (o banco conta e responde
 * na mesma operação) e devolvida quando não deve contar:
 *  - pedido barrado por alguma trava (a senha nem foi testada);
 *  - senha certa (login bom não gasta o limite).
 * Senha errada fica reservada = conta como erro, igual ao `bump` de antes.
 *
 * Sem Deno, para o vitest importar.
 */
export type LoginBucket = { key: string; max: number };

type RpcResult = { data: unknown; error: unknown };
export type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult> };

export type LoginReservation = {
  /** Alguma trava fechada (ou o banco não respondeu): não testar a senha. */
  locked: boolean;
  /** Devolve as unidades reservadas. Pode ser chamada mais de uma vez; só a primeira vale. */
  release: () => Promise<void>;
};

type ReserveRow = { allowed?: boolean; reserved_window?: string };

export async function reserveLoginAttempt(client: RpcClient, buckets: LoginBucket[], windowSeconds = 900): Promise<LoginReservation> {
  const results = await Promise.all(buckets.map((b) =>
    client.rpc("reserve_rate_limit", { _bucket_key: b.key, _window_seconds: windowSeconds, _max_count: b.max })));
  const held: { key: string; window: string }[] = [];
  let locked = false;
  results.forEach((r, i) => {
    const row = (Array.isArray(r.data) ? r.data[0] : r.data) as ReserveRow | null | undefined;
    // Falha ao consultar uma trava = trava fechada (nunca deixa passar por erro).
    if (r.error || !row) { locked = true; return; }
    if (typeof row.reserved_window === "string") held.push({ key: buckets[i].key, window: row.reserved_window });
    if (row.allowed !== true) locked = true;
  });

  let released = false;
  const release = async () => {
    if (released) return;
    released = true;
    await Promise.all(held.map((h) =>
      Promise.resolve(client.rpc("release_rate_limit", { _bucket_key: h.key, _window_start: h.window })).catch(() => undefined)));
  };
  if (locked) await release();
  return { locked, release };
}
