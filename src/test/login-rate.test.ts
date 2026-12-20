import { describe, expect, it } from "vitest";
import { reserveLoginAttempt, type RpcClient } from "../../supabase/functions/_shared/login-rate";

/** Banco de mentira com a mesma regra de reserve_rate_limit / release_rate_limit (uma janela só). */
function fakeDb(opts: { failKey?: string } = {}) {
  const counts = new Map<string, number>();
  const calls: string[] = [];
  const client: RpcClient = {
    rpc: async (fn, args) => {
      const key = String(args._bucket_key);
      calls.push(`${fn}:${key}`);
      if (fn === "reserve_rate_limit") {
        if (key === opts.failKey) return { data: null, error: { message: "falhou" } };
        const n = (counts.get(key) ?? 0) + 1;
        counts.set(key, n);
        return { data: [{ allowed: n <= Number(args._max_count), current_count: n, reserved_window: "2026-12-20T00:00:00Z" }], error: null };
      }
      if (fn === "release_rate_limit") {
        expect(args._window_start).toBe("2026-12-20T00:00:00Z");
        counts.set(key, Math.max((counts.get(key) ?? 0) - 1, 0));
        return { data: true, error: null };
      }
      throw new Error(`rpc inesperada ${fn}`);
    },
  };
  return { client, counts, calls };
}

const buckets = [{ key: "pair", max: 2 }, { key: "ip", max: 5 }];

describe("reserva atômica da tentativa de login", () => {
  it("senha errada conta: a reserva fica até a trava fechar", async () => {
    const db = fakeDb();
    expect((await reserveLoginAttempt(db.client, buckets)).locked).toBe(false);
    expect((await reserveLoginAttempt(db.client, buckets)).locked).toBe(false);
    const third = await reserveLoginAttempt(db.client, buckets);
    expect(third.locked).toBe(true);
    // Barrada antes de testar a senha: devolve o que reservou, a contagem não passa do teto.
    expect(db.counts.get("pair")).toBe(2);
    expect(db.counts.get("ip")).toBe(2);
  });

  it("senha certa devolve a tentativa, uma vez só", async () => {
    const db = fakeDb();
    const r = await reserveLoginAttempt(db.client, buckets);
    await r.release();
    await r.release();
    expect(db.counts.get("pair")).toBe(0);
    expect(db.calls.filter((c) => c.startsWith("release_rate_limit"))).toHaveLength(2);
  });

  it("rajada em paralelo: só passam as que cabem no limite", async () => {
    const db = fakeDb();
    const all = await Promise.all(Array.from({ length: 6 }, () => reserveLoginAttempt(db.client, buckets)));
    expect(all.filter((r) => !r.locked)).toHaveLength(2);
    expect(db.counts.get("pair")).toBe(2);
  });

  it("erro ao consultar uma trava fecha a porta e devolve o resto", async () => {
    const db = fakeDb({ failKey: "ip" });
    const r = await reserveLoginAttempt(db.client, buckets);
    expect(r.locked).toBe(true);
    expect(db.counts.get("pair")).toBe(0);
  });
});
