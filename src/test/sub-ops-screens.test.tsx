import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";
import Subcontas from "@/pages/sub/Subcontas";
import Split from "@/pages/sub/Split";
import Relatorios from "@/pages/sub/Relatorios";
import ApiLogs from "@/pages/sub/ApiLogs";
import Equipe from "@/pages/sub/Equipe";
import Configuracoes from "@/pages/sub/Configuracoes";
import Med from "@/pages/sub/Med";
import Liquidacao from "@/pages/sub/Liquidacao";
import { ipProblem } from "@/features/sub/ops/configModel";
import { csvCell, rowsToCsv } from "@/features/sub/data/useReports";

vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" } }) }));
const fromMock = () => { const q: Record<string, unknown> = {}; for (const k of ["select", "eq", "order"]) q[k] = () => q; q.limit = async () => ({ data: [], error: null }); return q; };
const rpc = vi.fn(async (_name: string, _args?: unknown): Promise<{ data: unknown; error: unknown }> => ({ data: null, error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => fromMock(), rpc: (n: string, a?: unknown) => rpc(n, a), auth: { getUser: async () => ({ data: { user: null } }) } } }));

function show(Page: ComponentType) {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>);
}

/** Relatórios: fila e gráficos vêm do banco; o CSV é montado no navegador com dinheiro em reais e sem fórmula. */
describe("Relatórios no site real", () => {
  it("lista a fila do servidor e mostra os números do período", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_list_reports" ? { data: [{
      id: "r1", kind: "extrato", format: "csv", from: "2026-12-01T03:00:00Z", to: "2026-12-27T02:59:00Z", scope: "todas as subcontas", scope_kind: "todas", subaccount_id: null,
      status: "pronto", requested_at: "2026-12-27T10:00:00Z", by: "Dono Real", rows: 321, size: 2048, expires_at: "2099-01-01T00:00:00Z", error: null }], error: null }
      : name === "sub_report_overview" ? { data: { daily: [{ day: "2026-12-27", in_cents: 1234500, in_count: 3, out_cents: 0, fee_cents: 150 }], by_sub: [{ id: "s1", name: "Seller Relatório Real", volume_cents: 1234500 }], subaccounts: 4 }, error: null }
      : { data: null, error: null });
    const { container } = show(Relatorios);
    await screen.findAllByText(/321 linhas/);
    await screen.findAllByText("Seller Relatório Real");
    expect(screen.queryAllByText("Em implantação")).toHaveLength(0);
    expect(container.textContent ?? "").not.toMatch(/Loja Aurora|Gateway Exemplo|Ana Ribeiro/);
    expect(screen.getByText(/Ver as 4 subcontas/)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("sub_report_overview", expect.objectContaining({ _days: 30 }));
  });

  it("CSV: centavos viram reais com vírgula e texto não vira fórmula", () => {
    const csv = rowsToCsv(["data", "valor"], [["=HYPERLINK(1)", 123456], ["ok", null]], [1]);
    expect(csv).toBe('"data";"valor"\n"\'=HYPERLINK(1)";1234,56\n"ok";');
    expect(csvCell(-5, true)).toBe("-0,05");
  });
});

/** Telas que já leem o banco: mostram o que o servidor devolve, e nada de exemplo. */
describe("telas de operação com servidor", () => {
  it("Subcontas lê a lista paginada do servidor e mostra a subconta real", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_list_subaccounts" ? { data: {
      total: 1, company_limits: { per_tx_cents: null, daily_cents: null, nightly_cents: null },
      summary: { total: 1, ativa: 0, analise: 1, bloqueada: 0, encerrada: 0, kyc_pending: 1, doc_wait: 1, balance_cents: 0, volume30_cents: 0, count30: 0 },
      items: [{ id: "8c1d0b5e-0000-4000-8000-000000000001", public_id: "sc_abc123", environment: "producao", external_id: "seller-1", person_type: "pf", name: "Seller Real Silva",
        responsible_name: null, doc_masked: "529.***.***-25", email: "s@x.com", phone: null, pix_key_type: "cpf", pix_key_masked: "529.***.***-25", status: "analise",
        kyc_status: "pendente", kyc_pending: ["Conferência na Receita e listas restritivas"], block: null, limits: { per_tx_cents: null, daily_cents: null, nightly_cents: null },
        split_rule_id: null, created_at: "2026-12-28T10:00:00Z", balance_cents: 0, to_settle_cents: 0, blocked_cents: 0, volume30_cents: 0, count30: 0, med_open: 0 }],
    }, error: null } : { data: null, error: null });
    const { container } = show(Subcontas);
    expect(await screen.findAllByText("Seller Real Silva")).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("sub_list_subaccounts", expect.objectContaining({ _page: 1, _page_size: 20, _env: "producao" }));
    expect(screen.queryAllByText("Em implantação")).toHaveLength(0);
    expect(container.textContent ?? "").not.toMatch(/Loja Aurora|Gateway Exemplo/);
  });
});

describe("Equipe no site real", () => {
  it("mostra membros e convites do servidor e o link do convite", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_list_team" ? { data: {
      members: [{ id: "m1", user_id: "u1", name: "Dona Real", email: "dona@empresa.com", role: "admin", is_owner: true, approval_limit_cents: null, status: "ativo", two_factor: false, last_access: null, joined_at: "2026-12-28T10:00:00Z" }],
      invites: [{ id: "i1", email: "fin@empresa.com", role: "financeiro", approval_limit_cents: 500000, created_at: "2026-12-28T10:00:00Z", expires_at: "2099-01-01T00:00:00Z" }],
      rule: { one_cents: null, two_cents: null },
      me: { member_id: "m1", role: "admin", is_owner: true, approval_limit_cents: null, permissions: ["ver", "equipe"] },
    }, error: null } : { data: null, error: null });
    show(Equipe);
    expect((await screen.findAllByText("Dona Real")).length).toBeGreaterThan(0);
    expect(screen.getByText("fin@empresa.com")).toBeTruthy();
    expect(screen.getByText(/ainda não tem regra de aprovação/)).toBeTruthy();
    expect(screen.queryAllByText("Em implantação")).toHaveLength(0);
  });
});

describe("Configurações no site real", () => {
  it("lista os IPs liberados do servidor", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_get_settings" ? { data: {
      notify: [{ id: "med", label: "MED aberta ou perto do prazo", desc: "x", event: "med.aberta", email: true }], notify_emails: [],
      night: { start: "20:00", end: "06:00", limit_cents: null, contracted_cents: null },
      ips: [{ id: "ip1", cidr: "203.0.113.0/24", label: "Servidores reais", env: "producao", scope: "tudo", created_at: "2026-12-28T10:00:00Z" }],
    }, error: null } : { data: null, error: null });
    const qc = new QueryClient();
    render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={["/configuracoes?aba=ips"]}><Configuracoes /></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText("Servidores reais")).toBeTruthy();
    expect(screen.getByText("203.0.113.0/24")).toBeTruthy();
    expect(screen.queryByText("45.160.12.9")).toBeNull();
  });
});

describe("Split no site real", () => {
  it("mostra as regras do servidor e o simulador com a tarifa real", async () => {
    rpc.mockImplementation(async (name: string) => {
      if (name === "sub_list_split_rules") return { data: [{ id: "r1", public_id: "sr_1", name: "Seller e coprodutor real", status: "ativa", revision: 2, payer: "dono", uses: 3,
        created_at: "2026-12-28T10:00:00Z", updated_at: "2026-12-28T10:00:00Z",
        destinations: [{ target: "dona", subaccount_id: null, label: "x", mode: "pct", pct: 95, cents: null }, { target: "principal", subaccount_id: null, label: "y", mode: "pct", pct: 5, cents: null }] }], error: null };
      if (name === "sub_my_fees") return { data: { pix_in_pct: 1, pix_in_fixed: 0.1 }, error: null };
      if (name === "sub_list_split_executions") return { data: { items: [], total: 0, summary: { today_cents: 0, today_count: 0, today_principal_cents: 0, failed: 0, total: 0 } }, error: null };
      if (name === "sub_list_subaccounts") return { data: { items: [], total: 0 }, error: null };
      return { data: null, error: null };
    });
    show(Split);
    expect((await screen.findAllByText("Seller e coprodutor real")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/rev\. 2/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Em implantação")).toHaveLength(0);
  });
});

describe("MED no site real", () => {
  it("mostra a infração da Sub com o valor bloqueado e a linha do tempo", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_list_med" ? { data: { rate30d: 0.5, items: [{
      id: "m1", public_id: "med_1", e2e: "E2E1", txid: "tx1", charge_ref: "cob_1", subconta: { id: "sc_1", name: "Seller Real MED" }, payer: "Pagador",
      amount_cents: 6000, blocked_cents: 6000, reason: "Golpe real", status: "aberta", opened_at: "2026-12-28T10:00:00Z", sub_deadline: "2099-01-01T00:00:00Z",
      partner_deadline: "2099-01-02T00:00:00Z", paid_at: "2026-12-27T10:00:00Z", finalized_at: null, refunded_cents: 0,
      timeline: [{ at: "2026-12-28T10:00:00Z", label: "Infração aberta", tone: "bad" }], defense: null }] }, error: null } : { data: null, error: null });
    show(Med);
    expect((await screen.findAllByText("Golpe real")).length).toBeGreaterThan(0);
    expect(rpc).toHaveBeenCalledWith("sub_list_med", expect.objectContaining({ _env: "producao" }));
  });
});

describe("Liquidação no site real", () => {
  it("lê a agenda da Sub (prazo e reserva de cada Pix)", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_list_settlements" ? { data: { capped: false, policy: { settlement_days: 2, reserve_pct: 10, reserve_days: 30 },
      items: [{ id: "s1", data: "2099-01-10T10:00:00Z", valor_cents: 450000, motivo: "prazo_cliente", status: "prevista", subconta: { id: "sc_1", nome: "Seller Agenda Real" }, origem: "Pix de Fulano" }] }, error: null } : { data: null, error: null });
    show(Liquidacao);
    await screen.findAllByText(/4\.500,00/);
    expect(rpc).toHaveBeenCalledWith("sub_list_settlements", expect.objectContaining({ _env: "producao" }));
  });
});

describe("IP liberado", () => {
  it("aceita IP público, faixa e IPv6; recusa rede interna e lixo", () => {
    expect(ipProblem("203.0.113.24")).toBeNull();
    expect(ipProblem("203.0.113.0/24")).toBeNull();
    expect(ipProblem("2001:db8::1")).toBeNull();
    expect(ipProblem("10.0.0.1")).toMatch(/rede interna/);
    expect(ipProblem("192.168.1.10")).toMatch(/rede interna/);
    expect(ipProblem("300.1.1.1")).toBe("IP inválido.");
    expect(ipProblem("203.0.113.0/4")).toMatch(/\/8 a \/32/);
    expect(ipProblem("servidor")).toMatch(/Use um IPv4/);
  });
});

describe("Logs da API no site real", () => {
  it("lê as chamadas do servidor (sub_api_logs_page) e mostra só o que veio de lá", async () => {
    rpc.mockImplementation(async (name: string) => name === "sub_api_logs_page"
      ? { data: { rows: [{ id: 7, created_at: new Date().toISOString(), method: "POST", route: "/v1/pix/envios", path: "/v1/pix/envios", status: 403, latency_ms: 18, ip: "200.1.2.3",
          credential_name: "Produção", client_id_prefix: "cps_live_AbCd", environment: "producao", request_id: "req_abc123", idempotency_key: null, error_code: "ip_nao_liberado",
          request_masked: { valor: 1500 }, response_masked: { erro: { codigo: "ip_nao_liberado" } }, user_agent: "curl" }], total: 1 }, error: null }
      : { data: null, error: null });
    const { container } = show(ApiLogs);
    expect(await screen.findAllByText("ip_nao_liberado")).not.toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith("sub_api_logs_page", expect.objectContaining({ _page: 1 }));
    expect(container.textContent ?? "").not.toMatch(/Loja Aurora|Gateway Exemplo|Em implantação/);
    rpc.mockReset();
  });
});
