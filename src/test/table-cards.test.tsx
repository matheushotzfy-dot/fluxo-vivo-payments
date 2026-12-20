import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { labelTables } from "@/hooks/useTableCards";

const mount = (html: string) => { const host = document.createElement("div"); host.innerHTML = html; document.body.append(host); return host; };

describe("tabelas do admin viram fichas no celular", () => {
  it("copia o nome de cada coluna para as células e marca a tabela", () => {
    const host = mount(`<table><thead><tr><th>Seller</th><th> Volume   aprovado </th><th></th></tr></thead>
      <tbody><tr><td>Marina</td><td>R$ 10,00</td><td><button>Abrir</button></td></tr><tr><td>Caio</td><td>R$ 5,00</td><td></td></tr></tbody></table>`);
    labelTables(host);
    const table = host.querySelector("table")!;
    expect(table.dataset.cards).toBe("1");
    const cells = [...host.querySelectorAll("tbody tr:first-child td")] as HTMLElement[];
    expect(cells.map((td) => td.dataset.label)).toEqual(["Seller", "Volume aprovado", ""]);
    host.remove();
  });

  it("linha de aviso com colSpan fica sem rótulo; linhas novas ganham rótulo na próxima passada", () => {
    const host = mount(`<table><thead><tr><th>Conta</th><th>Status</th></tr></thead><tbody><tr><td colspan="2">Nenhuma conta</td></tr></tbody></table>`);
    labelTables(host);
    expect((host.querySelector("td") as HTMLElement).dataset.label).toBeUndefined();
    host.querySelector("tbody")!.innerHTML = "<tr><td>Ana</td><td>Ativa</td></tr>";
    labelTables(host);
    expect([...host.querySelectorAll("td")].map((td) => (td as HTMLElement).dataset.label)).toEqual(["Conta", "Status"]);
    host.remove();
  });

  it("não mexe em tabela sem cabeçalho, com cabeçalho agrupado, marcada como larga ou com desenho próprio", () => {
    const host = mount(`
      <table id="a"><tbody><tr><td>x</td><td>y</td></tr></tbody></table>
      <table id="b"><thead><tr><th colspan="2">Grupo</th></tr></thead><tbody><tr><td>x</td><td>y</td></tr></tbody></table>
      <table id="c" data-table="wide"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>x</td><td>y</td></tr></tbody></table>
      <table id="d" class="sd-list"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>x</td><td>y</td></tr></tbody></table>
      <table id="e"><thead><tr><th>Só uma</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table>
      <table id="f" class="cn-table"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>x</td><td>y</td></tr></tbody></table>`);
    labelTables(host);
    for (const id of ["a", "b", "c", "d", "e", "f"]) expect((host.querySelector(`#${id}`) as HTMLElement).dataset.cards).toBeUndefined();
    host.remove();
  });

  it("o desenho de ficha só vale abaixo de 768px e só no admin (área de conteúdo e portais do admin)", () => {
    const css = readFileSync("src/pages/admin/admin-next.css", "utf8");
    const block = css.slice(css.indexOf("/* Celular: a tabela vira ficha"));
    expect(block).toMatch(/@media \(max-width: 767px\) \{\s*:is\(\[data-cn\] \.adx-root, \[data-cn\]\[data-adx-portal\]\) table\[data-cards\]/);
    expect(block).toContain("content: attr(data-label)");
    expect(readFileSync("src/pages/admin/AdminDashboard.tsx", "utf8")).toContain("useTableCards();");
  });
});
