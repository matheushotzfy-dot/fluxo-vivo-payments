import { describe, expect, it } from "vitest";
import {
  ALL_TAB_IDS, DATE_PRESETS, EMPLOYEE_ALLOWED_TABS, LEGACY_TABS, NAV_SECTIONS, canOpenTab, compactBRL, matchDatePreset,
  presetRange, resolveActiveTab, resolveView, searchSections, sectionsFor, usesPeriod,
} from "@/pages/admin/adminNav";

const today = new Date(2026, 10, 25, 14, 30);
const admin = { isEmployee: false, hasSupportPerm: false };
const staff = { isEmployee: true, hasSupportPerm: false };

describe("navegação do painel da operação", () => {
  it("tem os grupos e as telas da maquete, sem repetir id", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(["Operação", "Risco", "Financeiro", "Plataforma"]);
    expect(NAV_SECTIONS[0]!.items.map((i) => i.label)).toEqual([
      "Visão geral", "Fila de aprovações", "Gateways clientes", "Subcontas", "Transações Pix", "Envios e lotes", "MED", "Liquidação e conciliação",
    ]);
    expect(NAV_SECTIONS[1]!.items.map((i) => i.label)).toEqual(["Antifraude", "Limites", "Listas restritivas", "Logs de API"]);
    expect(NAV_SECTIONS[2]!.items.map((i) => i.label)).toEqual(["Receita e tarifas", "Repasses à instituição", "Relatórios"]);
    expect(NAV_SECTIONS[3]!.items.map((i) => i.label)).toEqual(["Equipe interna", "Configurações", "Avisos", "Suporte", "Auditoria", "Status"]);
    const ids = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("não tem mais as telas de infoproduto", () => {
    for (const id of ["products", "top-products", "courses", "coupons", "affiliates", "subscriptions", "referrals", "rewards", "corridas", "goals", "payment-links", "checkout-deliveries"]) {
      expect(ALL_TAB_IDS.has(id)).toBe(false);
      expect(resolveActiveTab(id, admin)).toBe("overview");
    }
  });

  it("endereços antigos abrem a tela nova certa, na vista certa", () => {
    expect(resolveActiveTab("sellers", admin)).toBe("gateways");
    expect(resolveActiveTab("god-mode", admin)).toBe("overview");
    expect(resolveActiveTab("medpix", admin)).toBe("med");
    expect(resolveView("med", null, "chargeback")).toBe("chargeback");
    expect(resolveActiveTab("kyc", admin)).toBe("approvals");
    expect(resolveView("approvals", null, "refund-approvals")).toBe("money");
    expect(resolveActiveTab("withdrawals", admin)).toBe("payouts");
    expect(resolveView("payouts", null, "withdrawals")).toBe("withdrawals");
    expect(resolveView("approvals", null, "kyc")).toBe("owner");
    expect(resolveView("med", null)).toBe("sub");
    expect(resolveView("settlement", null)).toBe("schedule");
    expect(resolveActiveTab("error-logs", admin)).toBe("status");
    expect(resolveView("status", null, "error-logs")).toBe("errors");
    for (const target of Object.values(LEGACY_TABS)) expect(ALL_TAB_IDS).toContain(target.tab);
  });

  it("a vista do ?v= vale só se existir; sem ela abre a primeira", () => {
    expect(resolveView("gateways", "volume")).toBe("volume");
    expect(resolveView("gateways", "nao-existe")).toBe("all");
    expect(resolveView("transactions", "x")).toBe("pix");
    expect(resolveView("limits", "x")).toBeUndefined();
  });

  it("staff só abre o que está liberado, e Suporte só com a permissão", () => {
    expect([...EMPLOYEE_ALLOWED_TABS].sort()).toEqual(["transactions"]);
    expect(canOpenTab("payouts", staff)).toBe(false);
    expect(canOpenTab("support", staff)).toBe(false);
    expect(canOpenTab("support", { isEmployee: true, hasSupportPerm: true })).toBe(true);
    expect(canOpenTab("payouts", admin)).toBe(true);
  });

  it("?tab= desconhecido ou proibido cai na tela inicial de cada um", () => {
    expect(resolveActiveTab("", admin)).toBe("overview");
    expect(resolveActiveTab("nao-existe", admin)).toBe("overview");
    expect(resolveActiveTab("payouts", staff)).toBe("transactions");
    expect(resolveActiveTab("payouts", admin)).toBe("payouts");
  });

  it("o menu do staff esconde seções vazias", () => {
    const sections = sectionsFor(staff);
    expect(sections.map((s) => s.label)).toEqual(["Operação"]);
    expect(sectionsFor({ isEmployee: true, hasSupportPerm: true }).map((s) => s.label)).toEqual(["Operação", "Plataforma"]);
    expect(sectionsFor(admin)).toBe(NAV_SECTIONS);
  });

  it("o período do topo só aparece onde a tela usa", () => {
    expect(usesPeriod("overview")).toBe(false);
    expect(usesPeriod("transactions")).toBe(true);
    expect(usesPeriod("gateways", "all")).toBe(true);
    expect(usesPeriod("gateways", "inactive")).toBe(false);
    expect(usesPeriod("settings", "tools")).toBe(true);
    expect(usesPeriod("settings", "general")).toBe(false);
    expect(usesPeriod("payouts", "pix")).toBe(false);
    expect(usesPeriod("payouts", "withdrawals")).toBe(true);
  });

  it("a busca ignora acento e caixa e acha pelo nome da seção e das vistas", () => {
    const ids = (q: string) => searchSections(NAV_SECTIONS, q).flatMap((s) => s.items.map((i) => i.id));
    expect(ids("conciliacao")).toEqual(["settlement"]);
    expect(ids("  COMISSOES ")).toEqual(["team"]);
    expect(ids("risco")).toEqual(["antifraud", "limits", "blocklists", "api-logs"]);
    expect(ids("zzz")).toEqual([]);
    expect(searchSections(NAV_SECTIONS, "")).toBe(NAV_SECTIONS);
  });
});

describe("período do admin", () => {
  it("cada atalho cobre dias inteiros", () => {
    const seven = presetRange("7d", today);
    expect(seven.from).toEqual(new Date(2026, 10, 19, 0, 0, 0, 0));
    expect(seven.to.getHours()).toBe(23);
    const y = presetRange("yesterday", today);
    expect(y.from).toEqual(new Date(2026, 10, 24, 0, 0, 0, 0));
    expect(y.to.getDate()).toBe(24);
    expect(presetRange("365d", today).from).toEqual(new Date(2025, 10, 26, 0, 0, 0, 0));
  });

  it("reconhece o atalho pelo intervalo e vira Ontem depois da meia-noite", () => {
    for (const p of DATE_PRESETS) expect(matchDatePreset(presetRange(p.id, today), today)).toBe(p.id);
    const hoje = presetRange("today", today);
    const amanha = new Date(2026, 10, 26, 0, 5);
    expect(matchDatePreset(hoje, amanha)).toBe("yesterday");
    expect(matchDatePreset({ from: new Date(2026, 10, 3), to: new Date(2026, 10, 9) }, today)).toBeNull();
  });
});

describe("compactBRL", () => {
  it("mostra valor cheio até 10 mil e abrevia depois", () => {
    expect(compactBRL(0)).toBe("R$ 0,00");
    expect(compactBRL(1709.5)).toBe("R$ 1.709,50");
    expect(compactBRL(12_450)).toBe("R$ 12,5 mil");
    expect(compactBRL(2_300_000)).toBe("R$ 2,3 mi");
    expect(compactBRL(NaN)).toBe("R$ 0,00");
  });
});
