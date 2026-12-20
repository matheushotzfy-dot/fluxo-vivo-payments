import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import {
  CLOSED_TERMS, addressProblem, amountProblem, clock, hashProblem, maxAmount, normalizeHash, parseQuote, parseTerms, quotePreview, secondsLeft, tronChecksumOk, txUrl,
  type CryptoTerms,
} from "@/features/crypto-withdraw/cryptoModel";
import { checkTermsDraft, sameTerms, termsSummary, toTermsDraft, type CryptoAdminTerms } from "@/features/admin-crypto/cryptoAdminModel";
import { fetchUsdtBrl, parseTickerPrice, USDT_BRL_SOURCES } from "../../supabase/functions/_shared/crypto-quote";

/* Endereços de teste gerados com o dígito verificador certo (não são de ninguém). */
const A1 = "TW344ozATzAuPFsjBL31kzummpxpVwvPgY";
const A2 = "TAHrgnLo4L7jCBFc3urB3wsAkxv5knzpG9";
const QUOTE_ID = "11111111-2222-4333-8444-555555555555";
const TERMS: CryptoTerms = { enabled: true, feePct: 5, minUsdt: 1, quoteSeconds: 90, firstLimit: 500, dailyLimit: 6000, first: false, usedToday: 0 };

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => {
  const chain = () => { const c: Record<string, unknown> = {}; for (const k of ["select", "eq", "order"]) c[k] = () => c; c.limit = async () => ({ data: [], error: null }); return c; };
  return { supabase: { rpc: (...a: unknown[]) => rpc(...a), from: () => chain(), functions: { invoke: (...a: unknown[]) => invoke(...a) } } };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "me", email: "eu@exemplo.com" }, loading: false }) }));
vi.mock("@/hooks/usePlatformPauses", () => ({ usePlatformPauses: () => ({ withdrawals: false, payments: false }) }));
vi.mock("@/components/seller-ui/SectionTabs", () => ({ SectionTabs: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/pages/financeiro/Saques", () => ({ default: ({ tabs }: { tabs?: React.ReactNode }) => <div><p>Tela do Pix</p>{tabs}</div> }));

const wrap = (ui: React.ReactNode, path = "/financeiro/saques") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></QueryClientProvider>);
};

beforeEach(() => { invoke.mockReset(); rpc.mockReset(); });

describe("saque em cripto: a conta", () => {
  it("bate com a do banco (taxa no centavo, USDT cortado na segunda casa)", () => {
    // Os mesmos três casos conferidos no banco em 2026-12-14.
    expect(quotePreview(400, 5, 5.48)).toEqual({ fee: 20, net: 380, usdt: 69.34 });
    expect(quotePreview(1000, 5, 5.48)).toEqual({ fee: 50, net: 950, usdt: 173.35 });
    expect(quotePreview(300, 4, 5.5)).toEqual({ fee: 12, net: 288, usdt: 52.36 });
    expect(quotePreview(123.45, 5, 5.4812).fee).toBe(6.17);
    // nunca arredonda o USDT para cima
    expect(quotePreview(100, 0, 3).usdt).toBe(33.33);
    expect(quotePreview(0, 5, 5.48)).toEqual({ fee: 0, net: 0, usdt: 0 });
    expect(quotePreview(100, 5, 0)).toEqual({ fee: 0, net: 0, usdt: 0 });
  });

  it("limites: primeiro saque, total do dia, saldo e mínimo", () => {
    const first = { ...TERMS, first: true };
    expect(amountProblem(600, 5000, first)).toMatch(/primeiro saque em cripto vai até R\$\s500,00/);
    expect(amountProblem(500, 5000, first)).toBeNull();
    expect(amountProblem(5700, 9000, { ...TERMS, usedToday: 400 })).toMatch(/ainda pode pedir R\$\s5\.600,00/);
    expect(amountProblem(100, 9000, { ...TERMS, usedToday: 6000 })).toMatch(/limite de hoje/);
    expect(amountProblem(900, 800, TERMS)).toMatch(/Você tem R\$\s800,00/);
    expect(amountProblem(5, 800, TERMS)).toMatch(/mínimo de saque é R\$\s10,00/);
    expect(amountProblem(0, 800, TERMS)).toBe("Digite o valor do saque.");
    expect(maxAmount(8550, first)).toBe(500);
    expect(maxAmount(8550, { ...TERMS, usedToday: 1400 })).toBe(4600);
    expect(maxAmount(123.456, TERMS)).toBe(123.45);
  });

  it("condições e cotação fora do esperado contam como fechado", () => {
    expect(parseTerms(null)).toBe(CLOSED_TERMS);
    expect(parseTerms({ enabled: false, fee_pct: 5 })).toBe(CLOSED_TERMS);
    expect(parseTerms({ enabled: true })).toBe(CLOSED_TERMS);
    expect(parseTerms({ enabled: true, fee_pct: 5, min_usdt: 1, quote_seconds: 90, first_limit: 500, daily_limit: 6000, first: true, used_today: 0 })).toMatchObject({ enabled: true, feePct: 5, first: true });
    expect(parseQuote({ quote: { id: QUOTE_ID, rate: 5.48, fee_pct: 5, expires_at: "2026-12-14T22:00:00Z" } })).toMatchObject({ id: QUOTE_ID, rate: 5.48, feePct: 5 });
    expect(parseQuote({ quote: { id: "x", rate: 5.48, fee_pct: 5, expires_at: "2026-12-14T22:00:00Z" } })).toBeNull();
    expect(parseQuote({ quote: { id: QUOTE_ID, rate: 0, fee_pct: 5, expires_at: "2026-12-14T22:00:00Z" } })).toBeNull();
    expect(parseQuote({})).toBeNull();
    expect(secondsLeft(10_500, 10_000)).toBe(1);
    expect(secondsLeft(10_000, 20_000)).toBe(0);
    expect(clock(83)).toBe("1:23");
  });
});

describe("saque em cripto: endereço e hash", () => {
  it("explica o que está errado no endereço", () => {
    expect(addressProblem("")).toBe("Cole o endereço da carteira.");
    expect(addressProblem("0x52908400098527886E0F7030069857D2E4169EE7")).toMatch(/começa com T/);
    expect(addressProblem(A1.slice(0, 30))).toMatch(/34 caracteres \(este tem 30\)/);
    expect(addressProblem(`${A1.slice(0, 33)}0`)).toMatch(/não existe em endereço TRON/);
    expect(addressProblem("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")).toMatch(/contrato do USDT/);
    expect(addressProblem(` ${A1} `)).toBeNull();
  });

  it("o dígito verificador pega letra trocada", async () => {
    expect(await tronChecksumOk(A1)).toBe(true);
    expect(await tronChecksumOk(A2)).toBe(true);
    expect(await tronChecksumOk(`${A1.slice(0, 33)}Z`)).toBe(false);
    expect(await tronChecksumOk(`${A1.slice(0, 33)}y`)).toBe(false); // só a caixa da última letra
    expect(await tronChecksumOk(A1.slice(0, 20))).toBe(false);
  });

  it("hash: 64 caracteres, aceita 0x e maiúsculas", () => {
    const h = "ab12".repeat(16);
    expect(normalizeHash(` 0x${h.toUpperCase()} `)).toBe(h);
    expect(hashProblem(`0x${h.toUpperCase()}`)).toBeNull();
    expect(hashProblem("")).toBe("Cole o hash da transação.");
    expect(hashProblem("abc")).toMatch(/64 caracteres.*este tem 3/);
    expect(hashProblem("z".repeat(64))).toMatch(/de 0 a 9 e de a a f\.$/);
    expect(txUrl(h)).toBe(`https://tronscan.org/#/transaction/${h}`);
    expect(txUrl("javascript:alert(1)")).toBeNull();
    expect(txUrl(null)).toBeNull();
  });
});

describe("cotação no servidor", () => {
  it("só aceita o ticker USDTBRL com preço plausível", () => {
    expect(parseTickerPrice({ symbol: "USDTBRL", price: "5.45100000" })).toBe(5.451);
    expect(parseTickerPrice({ symbol: "BTCBRL", price: "5.45" })).toBeNull();
    expect(parseTickerPrice({ symbol: "USDTBRL", price: 5.45 })).toBeNull();
    expect(parseTickerPrice({ symbol: "USDTBRL", price: "1.10" })).toBeNull();
    expect(parseTickerPrice({ symbol: "USDTBRL", price: "54.5" })).toBeNull();
    expect(parseTickerPrice({ symbol: "USDTBRL", price: "5.45; drop" })).toBeNull();
    expect(parseTickerPrice(null)).toBeNull();
  });

  it("tenta a segunda fonte quando a primeira falha e desiste sem inventar preço", async () => {
    const seen: string[] = [];
    const second = await fetchUsdtBrl(async (url) => {
      seen.push(url);
      if (url === USDT_BRL_SOURCES[0].url) throw new Error("fora do ar");
      return { ok: true, json: async () => ({ symbol: "USDTBRL", price: "5.4500" }) };
    });
    expect(second).toEqual({ price: 5.45, source: "binance" });
    expect(seen).toEqual(USDT_BRL_SOURCES.map((s) => s.url));
    expect(await fetchUsdtBrl(async () => ({ ok: false, json: async () => ({}) }))).toBeNull();
    expect(await fetchUsdtBrl(async () => ({ ok: true, json: async () => ({ symbol: "USDTBRL", price: "0" }) }))).toBeNull();
  });
});

describe("condições no admin", () => {
  const base: CryptoAdminTerms = { fee_pct: 5, spread: 0.03, quote_seconds: 90, min_usdt: 1, first_limit: 500, daily_limit: 6000 };

  it("lê vírgula e ponto e devolve os números", () => {
    const d = { ...toTermsDraft(base), fee_pct: "4,5", spread: "0.05", daily_limit: "10.000,00" };
    const out = checkTermsDraft(d);
    expect("terms" in out && out.terms).toEqual({ ...base, fee_pct: 4.5, spread: 0.05, daily_limit: 10000 });
    expect(toTermsDraft(base).spread).toBe("0,03");
  });

  it("recusa o que o banco recusaria", () => {
    const bad = checkTermsDraft({ fee_pct: "50", spread: "2", quote_seconds: "10", min_usdt: "0", first_limit: "5", daily_limit: "300000" });
    expect("errors" in bad && Object.keys(bad.errors).sort()).toEqual(["daily_limit", "fee_pct", "first_limit", "min_usdt", "quote_seconds", "spread"]);
    const order = checkTermsDraft({ ...toTermsDraft(base), first_limit: "700", daily_limit: "600" });
    expect("errors" in order && order.errors.daily_limit).toMatch(/menor que o do primeiro saque/);
    expect("errors" in checkTermsDraft({ ...toTermsDraft(base), fee_pct: "abc" })).toBe(true);
    expect("errors" in checkTermsDraft({ ...toTermsDraft(base), quote_seconds: "90,5" })).toBe(true);
  });

  it("resume as condições numa frase e sabe quando nada mudou", () => {
    expect(sameTerms(base, { ...base })).toBe(true);
    expect(sameTerms(base, { ...base, spread: 0.04 })).toBe(false);
    expect(termsSummary(base)).toMatch(/taxa de 5%, R\$ 0,03 em cima da cotação, cotação válida por 1 min 30 s, mínimo de 1 USDT, primeiro saque até R\$\s500,00 e R\$\s6\.000,00 por dia/);
  });
});

describe("tela do seller", () => {
  it("conta sem liberação não vê a troca Pix/Cripto nem a tela de cripto", async () => {
    rpc.mockImplementation(async (name: string) => (name === "get_my_crypto_withdraw" ? { data: { enabled: false }, error: null } : { data: 0, error: null }));
    const { default: SaquesHub } = await import("@/pages/financeiro/SaquesHub");
    wrap(<SaquesHub />, "/financeiro/saques?tab=cripto");
    expect(await screen.findByText("Tela do Pix")).toBeInTheDocument();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("get_my_crypto_withdraw"));
    expect(screen.queryByRole("navigation", { name: "Forma de saque" })).toBeNull();
    expect(screen.queryByText("Saque em USDT")).toBeNull();
  });

  it("conta liberada vê a troca, com a de cripto apontando para ?tab=cripto", async () => {
    rpc.mockImplementation(async (name: string) => (name === "get_my_crypto_withdraw"
      ? { data: { enabled: true, fee_pct: 5, min_usdt: 1, quote_seconds: 90, first_limit: 500, daily_limit: 6000, first: true, used_today: 0 }, error: null } : { data: 0, error: null }));
    const { default: SaquesHub } = await import("@/pages/financeiro/SaquesHub");
    wrap(<SaquesHub />);
    const nav = await screen.findByRole("navigation", { name: "Forma de saque" });
    expect(nav.querySelector('a[aria-current="page"]')?.textContent).toBe("Pix");
    expect(screen.getByRole("link", { name: "Cripto (USDT)" })).toHaveAttribute("href", "/financeiro/saques?tab=cripto");
  });

  it("pede a cotação, mostra quanto chega e envia o pedido com a senha e o id da cotação", async () => {
    rpc.mockImplementation(async () => ({ data: 8550, error: null }));
    invoke.mockImplementation(async (name: string) => (name === "crypto-quote"
      ? { data: { success: true, quote: { id: QUOTE_ID, rate: 5.48, fee_pct: 5, expires_at: new Date(Date.now() + 90_000).toISOString(), seconds: 90 } }, error: null }
      : { data: { success: true }, error: null }));
    const { default: CryptoWithdraw } = await import("@/features/crypto-withdraw/CryptoWithdraw");
    wrap(<CryptoWithdraw terms={TERMS} tabs={null} />);

    // Sem valor e sem endereço nada é pedido ao servidor.
    const submit = await screen.findByRole("button", { name: "Ver cotação" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    expect(await screen.findByText("Digite o valor do saque.")).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Quanto sacar"), { target: { value: "100000" } });
    fireEvent.change(screen.getByLabelText("Endereço da carteira (TRC20)"), { target: { value: `${A1.slice(0, 33)}Z` } });
    fireEvent.click(screen.getByRole("button", { name: "Ver cotação" }));
    expect(await screen.findByText(/Esse endereço não confere/)).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Endereço da carteira (TRC20)"), { target: { value: A1 } });
    fireEvent.click(screen.getByRole("button", { name: "Ver cotação" }));
    const box = await screen.findByRole("region", { name: "Cotação" });
    expect(box.textContent).toContain("173,35");
    expect(box.textContent).toMatch(/Taxa de saque \(5%\)/);
    expect(box.textContent).toMatch(/R\$ 5,48 por USDT/);
    expect(box.textContent).not.toMatch(/Binance/i);
    expect(invoke).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar saque" }));
    fireEvent.change(await screen.findByLabelText("Senha atual"), { target: { value: "minha-senha" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e continuar" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    expect(invoke.mock.calls[1]).toEqual(["sensitive-financial-action", { body: {
      action: "request_withdrawal", password: "minha-senha",
      payload: { amount: 1000, withdrawal_type: "crypto", crypto_currency: "USDT", crypto_network: "TRC20", crypto_address: A1, crypto_quote_id: QUOTE_ID },
    }, headers: { "x-idempotency-key": expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/) } }]);
    await waitFor(() => expect((screen.getByLabelText("Quanto sacar") as HTMLInputElement).value).toBe(""));
  });

  it("cotação recusada pelo servidor volta para o formulário com o motivo, sem dizer que deu certo", async () => {
    rpc.mockImplementation(async () => ({ data: 8550, error: null }));
    invoke.mockImplementation(async (name: string) => (name === "crypto-quote"
      ? { data: { success: true, quote: { id: QUOTE_ID, rate: 5.48, fee_pct: 5, expires_at: new Date(Date.now() + 90_000).toISOString(), seconds: 90 } }, error: null }
      : { data: { success: false, error: "A cotação venceu. Peça uma nova cotação." }, error: null }));
    const { default: CryptoWithdraw } = await import("@/features/crypto-withdraw/CryptoWithdraw");
    wrap(<CryptoWithdraw terms={TERMS} tabs={null} />);
    const submit = await screen.findByRole("button", { name: "Ver cotação" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Quanto sacar"), { target: { value: "40000" } });
    fireEvent.change(screen.getByLabelText("Endereço da carteira (TRC20)"), { target: { value: A1 } });
    fireEvent.click(submit);
    await screen.findByRole("region", { name: "Cotação" });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar saque" }));
    fireEvent.change(await screen.findByLabelText("Senha atual"), { target: { value: "minha-senha" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e continuar" }));
    expect(await screen.findByText("A cotação venceu. Peça uma nova cotação.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cotação" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ver cotação" })).toBeInTheDocument();
    expect((screen.getByLabelText("Quanto sacar") as HTMLInputElement).value).not.toBe("");
  });
});
