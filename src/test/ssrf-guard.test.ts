import { describe, expect, it } from "vitest";
import { isPrivateOrReservedIp } from "../../supabase/functions/_shared/ip-guard";
import { MAX_RESPONSE_BYTES, readCapped } from "../../supabase/functions/_shared/ssrf";

describe("guard de SSRF (destinos de webhook e integrações)", () => {
  it.each([
    "127.0.0.1", "127.8.8.8", "10.0.0.5", "172.16.0.1", "172.31.255.254", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "192.0.0.8", "192.88.99.1", "198.18.0.1", "224.0.0.1", "239.255.255.250", "255.255.255.255", "240.0.0.1",
  ])("bloqueia IPv4 interno ou reservado %s", (ip) => expect(isPrivateOrReservedIp(ip)).toBe(true));

  it.each(["8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "191.252.0.1", "200.147.67.142", "100.63.255.255", "100.128.0.1"])(
    "libera IPv4 público %s", (ip) => expect(isPrivateOrReservedIp(ip)).toBe(false));

  it.each([
    "::", "::1", "0:0:0:0:0:0:0:1", "fe80::1", "febf::1", "fc00::1", "fd12:3456::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:169.254.169.254", "::ffff:a9fe:a9fe", "::ffff:0a00:0001",
    "::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b::169.254.169.254", "2002:7f00:1::1", "2001:db8::1",
    "2001::1", "2001:0:4136:e378:8000:63bf:3fff:fdd2", "64:ff9b:1::a00:1",
  ])("bloqueia IPv6 interno, reservado ou que embute IPv4 interno %s", (ip) => expect(isPrivateOrReservedIp(ip)).toBe(true));

  it.each(["2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8", "::ffff:0808:0808", "64:ff9b::808:808"])(
    "libera IPv6 público %s", (ip) => expect(isPrivateOrReservedIp(ip)).toBe(false));

  it("na dúvida, bloqueia (IPv6 malformado ou IPv4 fora de faixa)", () => {
    for (const ip of ["::1::2", "gggg::1", "1:2:3:4:5:6:7", "1:2:3:4:5:6:7:8:9", "999.1.1.1"]) expect(isPrivateOrReservedIp(ip)).toBe(true);
  });
});

describe("leitura do corpo da resposta com teto (webhook e apps)", () => {
  const enc = new TextEncoder();
  const streamOf = (parts: string[], opts: { endless?: boolean } = {}) => new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(enc.encode(p));
      if (!opts.endless) controller.close();
    },
  });

  it("corpo pequeno vem inteiro e sem marca de truncado", async () => {
    const r = await readCapped(new Response(streamOf(["ok ", "tudo certo"])));
    expect(r).toEqual({ text: "ok tudo certo", truncated: false });
  });

  it("corpo maior que o teto é cortado e marcado", async () => {
    const r = await readCapped(new Response(streamOf(["a".repeat(10), "b".repeat(10)])), 15);
    expect(r.text).toBe("a".repeat(10) + "b".repeat(5));
    expect(r.truncated).toBe(true);
  });

  it("corpo exatamente do tamanho do teto não é marcado", async () => {
    const r = await readCapped(new Response(streamOf(["abcde"])), 5);
    expect(r).toEqual({ text: "abcde", truncated: false });
  });

  it("stream sem fim para no teto em vez de prender o worker", async () => {
    let pulls = 0;
    const endless = new ReadableStream<Uint8Array>({ pull(controller) { pulls += 1; controller.enqueue(enc.encode("x".repeat(1024))); } });
    const r = await readCapped(new Response(endless), 4096);
    expect(r.text.length).toBe(4096);
    expect(r.truncated).toBe(true);
    expect(pulls).toBeLessThan(10);
  });

  it("erro no meio da leitura (relógio abortou) devolve o que chegou, marcado", async () => {
    let sent = false;
    const failing = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!sent) { sent = true; controller.enqueue(enc.encode("parcial")); return; }
        controller.error(new Error("aborted"));
      },
    });
    const r = await readCapped(new Response(failing));
    expect(r).toEqual({ text: "parcial", truncated: true });
  });

  it("sem corpo devolve vazio; teto padrão é 64 KB", async () => {
    expect(await readCapped(new Response(null))).toEqual({ text: "", truncated: false });
    expect(MAX_RESPONSE_BYTES).toBe(65536);
  });
});
