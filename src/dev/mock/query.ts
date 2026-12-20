/** Construtor de consultas encadeável, no formato do supabase-js, em cima do banco em memória. */
import { ago, delay, uid, warn } from "./core";
import { knownTable, table, visible, type Row } from "./db";

type Filter = (row: Row) => boolean;
interface Embed { alias: string; table: string; inner: boolean; sel: Sel }
interface Sel { all: boolean; cols: { name: string; alias: string }[]; embeds: Embed[] }

function splitTop(text: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

function parseSelect(text: string | undefined): Sel {
  const sel: Sel = { all: false, cols: [], embeds: [] };
  if (!text || !text.trim()) { sel.all = true; return sel; }
  for (const part of splitTop(text)) {
    const open = part.indexOf("(");
    if (open >= 0) {
      const head = part.slice(0, open).trim();
      const body = part.slice(open + 1, part.lastIndexOf(")"));
      const [aliasPart, rest] = head.includes(":") ? head.split(":") : [null, head];
      const [name, ...hints] = rest.split("!");
      sel.embeds.push({ alias: (aliasPart ?? name).trim(), table: name.trim(), inner: hints.includes("inner"), sel: parseSelect(body) });
    } else if (part === "*") sel.all = true;
    else {
      const [a, b] = part.includes(":") && !part.includes("::") ? part.split(":") : [null, part];
      const name = (b as string).split("::")[0].trim();
      sel.cols.push({ name, alias: (a ?? name).trim() });
    }
  }
  return sel;
}

const singular = (t: string) => t.replace(/_safe$|_public$|_seller$/, "").replace(/ies$/, "y").replace(/s$/, "");

function attach(parentTable: string, row: Row, embed: Embed): unknown {
  const child = visibleOrAll(embed.table);
  const fk = `${singular(embed.table)}_id`;
  const project = (r: Row) => shape(embed.table, r, embed.sel);
  if (fk in row) { const hit = child.find((c) => c.id === row[fk]); return hit ? project(hit) : null; }
  const back = `${singular(parentTable)}_id`;
  if (child.length && back in child[0]) return child.filter((c) => c[back] === row.id).map(project).filter((r) => r !== null);
  if (embed.table === "profiles" && "user_id" in row) { const hit = child.find((c) => c.user_id === row.user_id); return hit ? project(hit) : null; }
  return child.length ? null : [];
}
const visibleOrAll = (name: string) => table(name);

function shape(tableName: string, row: Row, sel: Sel): Row | null {
  const out: Row = {};
  const withEmbeds: Row = { ...row };
  for (const e of sel.embeds) {
    const value = attach(tableName, row, e);
    if (e.inner && (value === null || (Array.isArray(value) && value.length === 0))) return null;
    withEmbeds[e.alias] = value;
  }
  if (sel.all) Object.assign(out, row);
  for (const c of sel.cols) out[c.alias] = row[c.name] ?? null;
  for (const e of sel.embeds) out[e.alias] = withEmbeds[e.alias];
  return out;
}

function read(row: Row, column: string): unknown {
  if (!column.includes(".") && !column.includes("->")) return row[column];
  const parts = column.split(/\.|->>|->/);
  let cur: any = row;
  for (const p of parts) {
    if (Array.isArray(cur)) cur = cur.map((x) => x?.[p]);
    else cur = cur?.[p];
  }
  return cur;
}
const some = (value: unknown, test: (v: unknown) => boolean) => (Array.isArray(value) ? value.some(test) : test(value));
const likeToRegex = (pattern: string) => new RegExp(`^${String(pattern).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "i");
const cmp = (a: unknown, b: unknown) => (typeof a === "number" && typeof b !== "number" ? a - Number(b) : a! < b! ? -1 : a! > b! ? 1 : 0);
const literal = (raw: string): unknown => (raw === "null" ? null : raw === "true" ? true : raw === "false" ? false : raw.replace(/^"(.*)"$/, "$1"));

function opFilter(column: string, op: string, raw: unknown): Filter {
  const neg = op.startsWith("not.");
  const o = neg ? op.slice(4) : op;
  const base: Filter = (() => {
    switch (o) {
      case "eq": return (r) => some(read(r, column), (v) => v === raw || (v != null && raw != null && String(v) === String(raw)));
      case "neq": return (r) => read(r, column) !== raw;
      case "gt": return (r) => read(r, column) != null && cmp(read(r, column), raw) > 0;
      case "gte": return (r) => read(r, column) != null && cmp(read(r, column), raw) >= 0;
      case "lt": return (r) => read(r, column) != null && cmp(read(r, column), raw) < 0;
      case "lte": return (r) => read(r, column) != null && cmp(read(r, column), raw) <= 0;
      case "like": case "ilike": { const re = likeToRegex(String(raw).replace(/\*/g, "%")); return (r) => some(read(r, column), (v) => typeof v === "string" && re.test(v)); }
      case "is": return (r) => { const v = read(r, column); return raw === null ? v === null || v === undefined : v === raw; };
      case "in": { const list = Array.isArray(raw) ? raw : String(raw).replace(/^\(|\)$/g, "").split(",").map((s) => literal(s.trim())); return (r) => some(read(r, column), (v) => list.some((x) => x === v || String(x) === String(v))); }
      case "cs": case "contains": return (r) => { const v = read(r, column); const want = Array.isArray(raw) ? raw : [raw]; return Array.isArray(v) && want.every((x) => v.includes(x)); };
      case "ov": case "overlaps": return (r) => { const v = read(r, column); return Array.isArray(v) && (raw as unknown[]).some((x) => v.includes(x)); };
      default: warn(`operador não tratado: ${o}`); return () => true;
    }
  })();
  return neg ? (r) => !base(r) : base;
}

/** Filtro `or` do PostgREST: "a.eq.1,b.ilike.%x%,and(c.gt.2,d.is.null)". */
function parseLogic(text: string, mode: "or" | "and"): Filter {
  const parts = splitTop(text).map((part): Filter => {
    const group = part.match(/^(and|or)\((.*)\)$/s);
    if (group) return parseLogic(group[2], group[1] as "or" | "and");
    const m = part.match(/^([\w.>-]+?)\.(not\.)?(\w+)\.(.*)$/s);
    if (!m) return () => true;
    const [, col, not, op, rawValue] = m;
    const value = op === "is" ? literal(rawValue) : op === "in" ? rawValue : literal(rawValue);
    return opFilter(col, `${not ?? ""}${op}`, value);
  });
  return mode === "or" ? (r) => parts.some((f) => f(r)) : (r) => parts.every((f) => f(r));
}

interface Result { data: any; error: any; count: number | null; status: number; statusText: string }
const ok = (data: unknown, count: number | null = null): Result => ({ data, error: null, count, status: 200, statusText: "OK" });

export class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean; nullsFirst?: boolean }[] = [];
  private from?: number; private to?: number; private max?: number;
  private mode: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private payload: any; private conflict?: string;
  private sel: Sel | null = null; private wantCount = false; private head = false;
  private one: "single" | "maybe" | null = null;

  constructor(private name: string) { if (!knownTable(name)) warn(`tabela sem fixture: ${name}`); }

  select(columns?: string, opts?: { count?: string; head?: boolean }) { this.sel = parseSelect(columns); if (opts?.count) this.wantCount = true; if (opts?.head) this.head = true; return this; }
  insert(rows: any) { this.mode = "insert"; this.payload = rows; return this; }
  upsert(rows: any, opts?: { onConflict?: string }) { this.mode = "upsert"; this.payload = rows; this.conflict = opts?.onConflict; return this; }
  update(patch: any) { this.mode = "update"; this.payload = patch; return this; }
  delete() { this.mode = "delete"; return this; }

  eq(c: string, v: unknown) { this.filters.push(opFilter(c, "eq", v)); return this; }
  neq(c: string, v: unknown) { this.filters.push(opFilter(c, "neq", v)); return this; }
  gt(c: string, v: unknown) { this.filters.push(opFilter(c, "gt", v)); return this; }
  gte(c: string, v: unknown) { this.filters.push(opFilter(c, "gte", v)); return this; }
  lt(c: string, v: unknown) { this.filters.push(opFilter(c, "lt", v)); return this; }
  lte(c: string, v: unknown) { this.filters.push(opFilter(c, "lte", v)); return this; }
  like(c: string, v: string) { this.filters.push(opFilter(c, "like", v)); return this; }
  ilike(c: string, v: string) { this.filters.push(opFilter(c, "ilike", v)); return this; }
  is(c: string, v: unknown) { this.filters.push(opFilter(c, "is", v)); return this; }
  in(c: string, v: unknown[]) { this.filters.push(opFilter(c, "in", v ?? [])); return this; }
  contains(c: string, v: unknown) { this.filters.push(opFilter(c, "cs", v)); return this; }
  overlaps(c: string, v: unknown) { this.filters.push(opFilter(c, "ov", v)); return this; }
  not(c: string, op: string, v: unknown) { this.filters.push(opFilter(c, `not.${op}`, op === "in" && typeof v === "string" ? v : v)); return this; }
  filter(c: string, op: string, v: unknown) { this.filters.push(opFilter(c, op, op === "is" && typeof v === "string" ? literal(v) : v)); return this; }
  match(obj: Record<string, unknown>) { for (const [c, v] of Object.entries(obj)) this.eq(c, v); return this; }
  or(text: string) { this.filters.push(parseLogic(text, "or")); return this; }
  textSearch(c: string, q: string) { const re = new RegExp(q.split(/\s+/).join("|"), "i"); this.filters.push((r) => re.test(String(read(r, c) ?? ""))); return this; }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) { this.orders.push({ col, asc: opts?.ascending !== false, nullsFirst: opts?.nullsFirst }); return this; }
  range(from: number, to: number) { this.from = from; this.to = to; return this; }
  limit(n: number) { this.max = n; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }
  abortSignal() { return this; }
  returns() { return this; }
  overrideTypes() { return this; }
  throwOnError() { return this; }
  csv() { return this; }
  explain() { return this; }

  private matchAll = (r: Row) => this.filters.every((f) => f(r));

  private run(): Result {
    const all = table(this.name);
    const now = ago(0);
    if (this.mode === "insert" || this.mode === "upsert") {
      const list: Row[] = (Array.isArray(this.payload) ? this.payload : [this.payload]).filter(Boolean);
      const keys = (this.conflict ?? "id").split(",").map((s) => s.trim());
      const written = list.map((input) => {
        const existing = this.mode === "upsert" ? all.find((r) => keys.every((k) => input[k] !== undefined && r[k] === input[k])) : undefined;
        if (existing) { Object.assign(existing, input, "updated_at" in existing ? { updated_at: now } : {}); return existing; }
        const blank: Row = {};
        if (all[0]) for (const k of Object.keys(all[0])) blank[k] = typeof all[0][k] === "number" ? 0 : typeof all[0][k] === "boolean" ? false : null;
        const row = { ...blank, id: uid(`${this.name}:${all.length}:${Math.random()}`), created_at: now, updated_at: now, ...input };
        all.unshift(row);
        return row;
      });
      return this.finish(written);
    }
    const rows = visible(this.name, all);
    if (this.mode === "update") {
      const hit = rows.filter(this.matchAll);
      for (const r of hit) Object.assign(r, this.payload, "updated_at" in r && !("updated_at" in (this.payload ?? {})) ? { updated_at: now } : {});
      return this.finish(hit);
    }
    if (this.mode === "delete") {
      const hit = rows.filter(this.matchAll);
      for (const r of hit) { const i = all.indexOf(r); if (i >= 0) all.splice(i, 1); }
      return this.finish(hit);
    }
    // leitura
    const sel = this.sel ?? parseSelect("*");
    let shaped: Row[] = [];
    const needsEmbedFilter = sel.embeds.length > 0;
    if (needsEmbedFilter) shaped = rows.map((r) => ({ raw: r, out: shape(this.name, r, sel) })).filter((x) => x.out !== null).filter((x) => this.matchAll({ ...x.raw, ...x.out })).map((x) => ({ ...x.raw, ...x.out, __out: x.out }));
    else shaped = rows.filter(this.matchAll);
    for (const o of [...this.orders].reverse()) {
      shaped = [...shaped].sort((a, b) => {
        const x = read(a, o.col), y = read(b, o.col);
        if (x == null && y == null) return 0;
        if (x == null) return (o.nullsFirst ?? !o.asc) ? -1 : 1;
        if (y == null) return (o.nullsFirst ?? !o.asc) ? 1 : -1;
        return o.asc ? cmp(x, y) : -cmp(x, y);
      });
    }
    const total = shaped.length;
    if (this.from !== undefined) shaped = shaped.slice(this.from, (this.to ?? this.from) + 1);
    if (this.max !== undefined) shaped = shaped.slice(0, this.max);
    const out = shaped.map((r) => (needsEmbedFilter ? r.__out : shape(this.name, r, sel))) as Row[];
    return this.wrap(this.head ? null : out, this.wantCount ? total : null);
  }

  private finish(rows: Row[]): Result {
    if (!this.sel) return ok(null, this.wantCount ? rows.length : null);
    return this.wrap(rows.map((r) => shape(this.name, r, this.sel!) as Row), this.wantCount ? rows.length : null);
  }

  private wrap(rows: Row[] | null, count: number | null): Result {
    if (!this.one || rows === null) return ok(rows, count);
    if (rows.length === 0) return this.one === "maybe" ? ok(null, count) : { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: "The result contains 0 rows", hint: null }, count, status: 406, statusText: "Not Acceptable" };
    return ok(structuredCloneSafe(rows[0]), count);
  }

  then<A = Result, B = never>(resolve?: ((value: Result) => A | PromiseLike<A>) | null, reject?: ((reason: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    let result: Result;
    try { result = this.run(); if (Array.isArray(result.data)) result.data = structuredCloneSafe(result.data); }
    catch (e) { console.error("[mock] consulta falhou:", this.name, e); result = { data: null, error: { message: String(e), code: "MOCK" }, count: null, status: 500, statusText: "Mock error" }; }
    return delay(result, 40).then(resolve, reject);
  }
}

/** Cópia do resultado: a tela pode mexer no que recebeu sem estragar o banco em memória. */
function structuredCloneSafe<T>(value: T): T {
  try { return JSON.parse(JSON.stringify(value)) as T; } catch { return value; }
}
