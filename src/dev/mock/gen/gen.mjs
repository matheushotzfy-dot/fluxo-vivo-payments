// Gera src/dev/mock/generated/{world,tables,rpc}.json a partir dos tipos do projeto.
// Uso: npm run mock:gen   (ou: node src/dev/mock/gen/gen.mjs [--only rpc_nome])
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchema } from "./schema.mjs";
import { buildWorld } from "./world.mjs";
import { gen, makeCtx, irFromColumn } from "./values.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const outDir = path.resolve(here, "../generated");
const world = buildWorld();
const schema = loadSchema(root);
fs.mkdirSync(outDir, { recursive: true });
const write = (name, data) => fs.writeFileSync(path.join(outDir, name), JSON.stringify(data, null, 1) + "\n");
write("world.json", world);

/* ───────── tabelas ───────── */
const ROWS = { default: 14 };
const tables = {};
for (const [table, cols] of Object.entries(schema.tables)) {
  const rows = [];
  const n = ROWS[table] ?? ROWS.default;
  for (let i = 0; i < n; i++) {
    const ctx = makeCtx(world, `table:${table}#${i}`, i);
    // metade das linhas pertence à Ana (a conta de vitrine), o resto aos outros sellers
    if (i % 2 === 0) ctx.seller = world.sellers[0];
    const row = {};
    for (const [col, type] of Object.entries(cols)) row[col] = gen(irFromColumn(type, schema.enums), [table, "row", col], ctx, 2);
    rows.push(row);
  }
  tables[table] = rows;
}
write("tables.json", tables);

/* ───────── RPCs ───────── */
const cfg = ts.readConfigFile(path.join(root, "tsconfig.app.json"), ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, root);
const map = JSON.parse(fs.readFileSync(path.join(here, "rpc-types.json"), "utf8"));
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const files = new Set();
const collect = (v) => { if (typeof v === "string" && v.includes("#")) files.add(path.join(root, v.replace(/^\[\]/, "").split("#")[0])); else if (v && typeof v === "object") Object.values(v).forEach(collect); };
Object.entries(map).forEach(([k, v]) => { if (k !== "//" && (!only || k === only)) collect(v); });
const program = ts.createProgram([...files], { ...parsed.options, noEmit: true, strictNullChecks: true });
const checker = program.getTypeChecker();

function toIR(type, depth = 0, seen = []) {
  if (depth > 9 || seen.includes(type)) return { k: "any" };
  const f = type.flags;
  if (f & ts.TypeFlags.StringLiteral) return { k: "lit", v: type.value };
  if (f & ts.TypeFlags.NumberLiteral) return { k: "lit", v: type.value };
  if (f & ts.TypeFlags.BooleanLiteral) return { k: "lit", v: checker.typeToString(type) === "true" };
  if (f & (ts.TypeFlags.String | ts.TypeFlags.TemplateLiteral)) return { k: "string" };
  if (f & ts.TypeFlags.Number) return { k: "number" };
  if (f & ts.TypeFlags.Boolean) return { k: "boolean" };
  if (f & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void)) return { k: "null" };
  if (f & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) return { k: "any" };
  if (type.isUnion()) {
    const of = type.types.map((t) => toIR(t, depth + 1, seen));
    const bools = of.filter((x) => x.k === "lit" && typeof x.v === "boolean");
    if (bools.length === 2) return of.length === 2 ? { k: "boolean" } : { k: "union", of: [{ k: "boolean" }, ...of.filter((x) => !(x.k === "lit" && typeof x.v === "boolean"))] };
    return { k: "union", of };
  }
  if (type.isIntersection()) {
    const props = {};
    for (const t of type.types) { const ir = toIR(t, depth + 1, seen); if (ir.k === "object") Object.assign(props, ir.props); }
    return { k: "object", props };
  }
  if (checker.isArrayType(type) || checker.isTupleType(type)) {
    const arg = checker.getTypeArguments(type)[0];
    return { k: "array", of: arg ? toIR(arg, depth + 1, [...seen, type]) : { k: "any" } };
  }
  if (f & ts.TypeFlags.Object) {
    const name = type.symbol?.getName();
    if (name === "Date") return { k: "string" };
    const props = {};
    const list = checker.getPropertiesOfType(type);
    if (!list.length) return { k: "any" };
    for (const p of list) {
      const decl = p.valueDeclaration ?? p.declarations?.[0];
      const pt = decl ? checker.getTypeOfSymbolAtLocation(p, decl) : checker.getTypeOfSymbol(p);
      if (pt.getCallSignatures().length) continue;
      props[p.getName()] = toIR(pt, depth + 1, [...seen, type]);
    }
    return { k: "object", props };
  }
  return { k: "any" };
}

const sources = {};
function declOf(node) {
  let sym = checker.getSymbolAtLocation(node);
  if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
  const d = sym?.declarations?.[0];
  return d ? { file: path.relative(root, d.getSourceFile().fileName), name: node.text, exported: !!(ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Export) || !!(d.parent?.parent && ts.isVariableStatement(d.parent.parent) && d.parent.parent.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) } : null;
}
let currentRpc = "";
function typeOf(ref) {
  const [rel, ident] = ref.split("#");
  const sf = program.getSourceFile(path.join(root, rel));
  if (!sf) throw new Error(`arquivo não encontrado: ${rel}`);
  let found = null;
  const visit = (node) => {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === ident) {
      const parent = node.parent;
      // referência de tipo (interface, type) ou valor (função, schema)
      if (ts.isTypeReferenceNode(parent) || ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) { found = checker.getTypeAtLocation(ts.isTypeReferenceNode(parent) ? parent : node); return; }
      if (ts.isImportSpecifier(parent)) { /* segue para o uso */ }
      else {
        let t = checker.getTypeAtLocation(node);
        const sig = t.getCallSignatures()[0];
        if (sig || t.getProperty("_output")) sources[currentRpc] = { ...declOf(node), kind: sig ? "parser" : "zod" };
        if (sig) { t = checker.getReturnTypeOfSignature(sig); const aw = checker.getAwaitedType?.(t); if (aw) t = aw; found = t; return; }
        const outProp = t.getProperty("_output");
        if (outProp) { found = checker.getTypeOfSymbolAtLocation(outProp, node); return; }
        if (!(t.flags & ts.TypeFlags.Any)) { found = t; return; }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!found) throw new Error(`identificador não encontrado: ${ref}`);
  return found;
}

function build(name, spec, pathKeys = [name]) {
  if (typeof spec === "string" && spec.includes("#")) {
    const list = spec.startsWith("[]");
    const ir = toIR(typeOf(spec.replace(/^\[\]/, "")));
    const ctx = makeCtx(world, `rpc:${pathKeys.join(".")}`, 1);
    return gen(list ? { k: "array", of: ir } : ir, pathKeys, ctx, pathKeys.length - 1);
  }
  if (spec && typeof spec === "object" && !Array.isArray(spec)) return Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, build(name, v, [...pathKeys, k])]));
  return spec;
}

const file = path.join(outDir, "rpc.json");
const rpc = only && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
let fail = 0;
for (const [name, spec] of Object.entries(map)) {
  if (name === "//" || (only && name !== only)) continue;
  currentRpc = name;
  try { rpc[name] = build(name, spec); }
  catch (e) { fail++; console.error(`[gen] ${name}: ${e.message}`); }
}
write("rpc.json", rpc);
if (!only) write("rpc-sources.json", sources);
console.log(`[gen] ${Object.keys(tables).length} tabelas, ${Object.keys(rpc).length} RPCs (${fail} falharam), mundo com ${world.sellers.length} sellers`);
