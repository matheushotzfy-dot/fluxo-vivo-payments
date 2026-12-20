import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { newIdempotencyKey, useIdempotencyKey } from "@/lib/idempotency";

describe("chave de idempotência do saque", () => {
  it("tem o formato que o servidor aceita", () => {
    expect(newIdempotencyKey()).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });

  it("mesmo pedido sem resposta reaproveita a chave; resposta do servidor ou pedido diferente trocam", () => {
    const { result } = renderHook(() => useIdempotencyKey());
    const a = result.current.keyFor({ amount: 100, pix_key_id: "k1" });
    expect(result.current.keyFor({ amount: 100, pix_key_id: "k1" })).toBe(a);
    expect(result.current.keyFor({ amount: 150, pix_key_id: "k1" })).not.toBe(a);
    const b = result.current.keyFor({ amount: 150, pix_key_id: "k1" });
    result.current.settle();
    expect(result.current.keyFor({ amount: 150, pix_key_id: "k1" })).not.toBe(b);
  });
});
