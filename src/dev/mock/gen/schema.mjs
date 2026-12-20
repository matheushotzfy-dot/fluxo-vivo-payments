// Lê src/integrations/supabase/types.ts e devolve { tabela: { coluna: "tipo" } } (tabelas e views).
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";

export function loadSchema(root) {
  const file = path.join(root, "src/integrations/supabase/types.ts");
  const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const out = { tables: {}, enums: {}, functions: [] };
  const member = (node, name) => node.members?.find((m) => m.name && m.name.getText(sf) === name);
  const typeLit = (m) => (m && m.type && ts.isTypeLiteralNode(m.type) ? m.type : null);
  let db;
  sf.forEachChild((n) => { if (ts.isTypeAliasDeclaration(n) && n.name.text === "Database") db = n.type; });
  const pub = typeLit(member(db, "public"));
  for (const group of ["Tables", "Views"]) {
    const g = typeLit(member(pub, group));
    for (const t of g?.members ?? []) {
      const row = typeLit(member(typeLit(t), "Row"));
      if (!row) continue;
      const cols = {};
      for (const c of row.members) cols[c.name.getText(sf)] = c.type.getText(sf).replace(/\s+/g, " ");
      out.tables[t.name.getText(sf)] = cols;
    }
  }
  const en = typeLit(member(pub, "Enums"));
  for (const e of en?.members ?? []) out.enums[e.name.getText(sf)] = e.type.getText(sf).split("|").map((s) => s.trim().replace(/"/g, "")).filter(Boolean);
  const fn = typeLit(member(pub, "Functions"));
  for (const f of fn?.members ?? []) out.functions.push(f.name.getText(sf));
  return out;
}
if (process.argv[1] && process.argv[1].endsWith("schema.mjs")) {
  const s = loadSchema(process.cwd());
  for (const t of process.argv.slice(2)) console.log(t, JSON.stringify(s.tables[t]));
  if (process.argv.length < 3) console.log(Object.keys(s.tables).length, "tabelas", s.functions.length, "funções", JSON.stringify(s.enums));
}
