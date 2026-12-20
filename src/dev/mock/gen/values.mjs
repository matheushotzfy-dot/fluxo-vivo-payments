// Heurísticas que transformam "nome do campo + tipo" em um valor de exemplo plausível.
// Tipo neutro (IR): {k:"string"|"number"|"boolean"|"null"|"any"} | {k:"lit",v} | {k:"union",of:[]} | {k:"array",of} | {k:"object",props:{}}
import { TEXT, uid } from "./world.mjs";

export function rng(seed) {
  let a = 0;
  for (let i = 0; i < seed.length; i++) a = (Math.imul(a, 31) + seed.charCodeAt(i)) >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (list, i) => list[((i % list.length) + list.length) % list.length];
const round2 = (n) => Math.round(n * 100) / 100;

const MONEY = /(^|_)(amount|gross|net|revenue|volume|price|value|fee|fees|balance|paid|refunded|discount|commission|gmv|ticket|total_sold|sold|earned|payout|reward|cost|profit|margin|available|pending_balance|retained|reserve|chargeback_amount|debit|credit|sum|billed|received|mrr|ltv|goal|target|threshold|min_revenue|max_revenue|limit)s?(_|$)/;
const COUNT = /(^|_)(count|total|sales|buyers|orders|qty|quantity|uses|clicks|views|students|attempts|items|sellers|products|links|members|tickets|messages|lessons|modules|open|closed|pending|approved|rejected|active|paused|expired|exhausted|held|all|new|unread|read|delivered|failed|blocked|waiting|hits|events|occurrences|refunds|chargebacks|disputes|subscribers|customers|affiliates|accounts|errors|resolved|selling|idle|qualified|cancelled|canceled|trialing|past_due|live|draft|deleted|inactive|published|without|with_|over\d+|n|registrations|logins|signups|visits|sessions|users|rows|lines|days_active)s?(_|$)/;
const PCT = /(^|_)(percent|percentage|pct|rate|share|conversion|ratio|approval|progress|split)(_|$)/;
const FALSY = /(deleted|blocked|frozen|held|banned|simulated|hidden|archived|suspended|locked|revoked|expired|cancel|is_test|capped|truncated|error|failed|stale|overdue|manual|is_manual|duplicate|dismissed|has_more|export)/;
const TRUTHY = /(active|enabled|available|verified|approved|ok$|success|can_|visible|published|is_default|confirmed|allow|accept|valid|paid|delivered|completed|read)/;

const STATUS_BY_PATH = [
  [/withdraw|saque|payout/, ["pending", "approved", "paid", "paid", "rejected", "paid"]],
  [/ticket|support/, ["open", "replied", "open", "closed", "replied"]],
  [/kyc|seller|profile|account/, ["approved", "approved", "pending_review", "approved", "pending", "rejected"]],
  [/dispute|med|chargeback/, ["open", "under_review", "won", "lost", "open"]],
  [/deliver|webhook/, ["delivered", "delivered", "pending", "failed", "delivered"]],
  [/subscription|plan/, ["active", "active", "trialing", "past_due", "canceled", "paused"]],
  [/product/, ["active", "active", "pending_review", "inactive", "active", "draft"]],
  [/claim|reward/, ["pending", "preparing", "shipped", "delivered"]],
  [/refund|request|adjust/, ["pending", "approved", "pending", "rejected"]],
  [/referral/, ["pending", "qualified", "paid", "rejected"]],
  [/./, ["approved", "approved", "pending", "approved", "refunded", "approved", "expired"]],
];

/** Contexto de um objeto: o seller, produto, comprador e staff "sorteados" para ele (campos irmãos combinam). */
export function makeCtx(world, seed, index = 0, parent = null) {
  const r = rng(seed);
  const n = () => Math.floor(r() * 1e6);
  return {
    world, r, index, parent,
    seller: pick(world.sellers, index),
    product: null,
    buyer: pick(world.buyers, n()),
    staff: pick(world.staff, n()),
    acquirer: pick(world.acquirers, n()),
    get productOf() { if (!this.product) { const mine = world.products.filter((p) => p.seller === this.seller.id); this.product = mine.length ? pick(mine, n()) : pick(world.products, n()); } return this.product; },
    age: 0.05 + index * (0.35 + r() * 0.9), // dias atrás: o primeiro da lista é o mais recente
  };
}

function entityOf(path) {
  for (let i = path.length - 1; i >= 0; i--) {
    const p = path[i];
    if (/buyer|customer|client|student|referred|subscriber|payer|recipient/.test(p)) return "buyer";
    if (/admin|staff|manager|actor|reviewer|author|agent|processed_by|decided|operator|created_by|updated_by|resolved_by|assignee|by$/.test(p)) return "staff";
    if (/product|bump|offer|item/.test(p)) return "product";
    if (/acquirer|processor|gateway/.test(p)) return "acquirer";
    if (/course/.test(p)) return "course";
    if (/seller|owner|user|producer|affiliate|referrer|profile|account|partner|winner|leader|entry|rank/.test(p)) return "seller";
  }
  return null;
}
function person(ctx, kind) { return kind === "buyer" ? ctx.buyer : kind === "staff" ? ctx.staff : ctx.seller; }

export function stringFor(name, path, ctx) {
  const n = name.toLowerCase();
  const full = path.join(".").toLowerCase();
  const ent = entityOf(path);
  const i = ctx.index;
  if (n === "id" || /_id$/.test(n) || n === "uuid") {
    if (n === "id") {
      const own = entityOf(path.slice(0, -1));
      if (path.length > 1 && own === "product" && /product$/.test(path[path.length - 2])) return ctx.productOf.id;
      if (path.length > 1 && /^(seller|user|owner|affiliate|referrer|producer)$/.test(path[path.length - 2])) return ctx.seller.id;
      return uid(`${full}:${ctx.r()}`);
    }
    if (/^(seller|user|owner|producer|affiliate|referrer|seller_user|affiliate_user|referrer_user)_id$/.test(n)) return ctx.seller.id;
    if (/product_id$/.test(n)) return ctx.productOf.id;
    if (/(buyer|customer|student|referred_user)_id$/.test(n)) return ctx.buyer.id;
    if (/(admin|staff|manager|actor|reviewer|author|processed|created_by|approved_by)/.test(n)) return ctx.staff.id;
    if (/acquirer_id$/.test(n)) return ctx.acquirer.id;
    return uid(`${n}:${ctx.r()}`);
  }
  if (/_by$/.test(n)) return ctx.staff.id;
  if (/(^|_)(at|date|until|since|deadline|day|from|to|start|end|on|when|time|bucket|month|period|as_of|seen|login|expires|due|activity|attempt|created|updated)(_|$)/.test(n) && !/timezone|data|update_type|type$/.test(n)) {
    if (/^(day|date|bucket|bucket_start|period|month)$/.test(n)) return `@date:${i}`;
    if (/(expires|until|deadline|due|next|ends|end_date|ends_at|end$|scheduled|release|reserve_until|retained_until)/.test(n)) return `@ago:${-(2 + (i % 9) * 3.3 + ctx.r() * 2).toFixed(3)}`;
    if (/(updated|processed|resolved|reviewed|replied|read|delivered|paid|approved|last|closed|decided|finished|completed)/.test(n)) return `@ago:${Math.max(0.01, ctx.age * 0.6).toFixed(3)}`;
    if (/(start|begin|since|from)/.test(n)) return `@ago:${(ctx.age + 12).toFixed(3)}`;
    return `@ago:${ctx.age.toFixed(3)}`;
  }
  if (/^(oldest|newest|latest|first|last|earliest)$/.test(n)) return `@ago:${ctx.age.toFixed(3)}`;
  if (/email/.test(n)) return person(ctx, /seller|user|owner|affiliate|referrer/.test(n) ? "seller" : /buyer|customer|referred/.test(n) ? "buyer" : /admin|staff|manager/.test(n) ? "staff" : ent).email;
  if (/phone|whatsapp/.test(n)) return person(ctx, ent).phone;
  if (/(document|cpf|cnpj|doc)(_|$)/.test(n) && !/type|url|path|kind/.test(n)) return person(ctx, ent).doc;
  if (/document_type|doc_type/.test(n)) return "cpf";
  if (/(^|_)ip($|_)/.test(n)) return /hash/.test(n) ? uid(n + ctx.r()).replace(/-/g, "").slice(0, 24) : person(ctx, ent).ip;
  if (/proof|receipt|comprovante|evidence/.test(n)) return "https://exemplo.invalid/comprovantes/comprovante-pix.pdf";
  if (/url|image|avatar|banner|cover|thumbnail|logo|photo|picture/.test(n)) {
    if (/checkout_url/.test(n)) return `/pay/${ctx.productOf.slug}`;
    if (/webhook|endpoint|redirect|page_url|site|callback/.test(n) || n === "url") return `https://loja-exemplo.com.br/${pick(["webhooks/coinpag", "obrigado", "api/pagamentos", "retorno"], i)}`;
    if (/avatar|photo/.test(n)) return `@img:avatar:${person(ctx, ent).name}`;
    return `@img:${/banner|cover/.test(n) ? "banner" : "product"}:${ent === "course" ? pick(TEXT.moduleTitles, i) : ctx.productOf.name}`;
  }
  if (/^(seller|user|owner|affiliate|referrer|producer|full|display|nick)_?name$|^nickname$/.test(n)) return /nick/.test(n) ? ctx.seller.name.split(" ")[0] : ctx.seller.name;
  if (/(buyer|customer|student|referred|subscriber)_?name/.test(n)) return ctx.buyer.name;
  if (/(admin|staff|manager|actor|reviewer|author|agent|operator|created_by|decided_by|approved_by)_?name/.test(n)) return ctx.staff.name;
  if (/product_?name|^product$|bump_name|offer_name/.test(n)) return ctx.productOf.name;
  if (/acquirer_?name|^acquirer$|processor/.test(n)) return ctx.acquirer.name;
  if (/course_?(name|title)/.test(n)) return ctx.productOf.name;
  if (/plan_?name/.test(n)) return `${ctx.productOf.name} ${pick(TEXT.planNames, i)}`;
  if (/bank/.test(n)) return pick(TEXT.banks, i);
  if (/(^|_)by(_name)?$/.test(n) && !/_by$/.test(n) || n === "by") return ctx.staff.name;
  if (/(recipient|holder|contact|person|participant|winner|leader)_?name/.test(n)) return ctx.seller.name;
  if (n === "name" || n === "label" || n === "title" || n === "subject" || n === "headline") {
    if (n === "name" && /rank|leader|entr|participant|winner|board|standing/.test(full)) return ctx.seller.name;
    if (/race|corrida/.test(full)) return pick(TEXT.raceTitles, i);
    if (/goal|meta/.test(full)) return pick(TEXT.goalTitles, i);
    if (/tier|award|prize|reward|claim/.test(full)) return pick(TEXT.awards, i);
    if (/plan/.test(full)) return `${ctx.productOf.name} ${pick(TEXT.planNames, i)}`;
    if (/lesson/.test(full)) return pick(TEXT.lessonTitles, i);
    if (/module/.test(full)) return pick(TEXT.moduleTitles, i);
    if (/ticket|support/.test(full) || n === "subject") return pick(TEXT.subjects, i);
    if (/notif|aviso|batch|alert/.test(full)) return pick(TEXT.titles, i);
    if (/link/.test(full) && n === "title") return pick(["Consultoria avulsa", "Sinal da mentoria", "Ingresso do encontro", "Pacote de artes", "Aula particular"], i);
    if (/key|api/.test(full)) return pick(["Loja principal", "Integração ERP", "Site novo"], i);
    if (/fee|tax/.test(full)) return pick(["Taxa Pix", "Taxa Cartão", "Taxa Boleto", "Taxa de Saque", "Taxa Fixa Pix"], i);
    if (ent === "product" || ent === "course") return ctx.productOf.name;
    if (ent === "acquirer") return ctx.acquirer.name;
    if (ent === "buyer") return ctx.buyer.name;
    if (ent === "staff") return ctx.staff.name;
    if (n === "name") return ctx.seller.name;
    return pick(TEXT.titles, i);
  }
  if (/slug/.test(n)) return /link/.test(full) ? pick(["consultoria-avulsa", "sinal-mentoria", "ingresso-encontro", "pacote-artes"], i) : ctx.productOf.slug;
  if (/^code$|coupon_code|coupon$/.test(n)) return /cert/.test(full) ? `CP-${uid(full + i).slice(0, 8).toUpperCase()}` : pick(TEXT.couponCodes, i);
  if (/reference|tracking|external_id|protocol|nsu|txid|e2e/.test(n)) return `${pick(["BR", "CP", "TX"], i)}${String(Math.floor(ctx.r() * 9e9) + 1e9)}`;
  if (/payment_method|^method$/.test(n) && /methods/.test(full)) return pick(["pix", "credit_card", "boleto"], i);
  if (/payment_method|^method$/.test(n)) return pick(["pix", "pix", "credit_card", "pix", "boleto", "credit_card"], i);
  if (/^status$|_status$|^state$|^stage$|^situation$/.test(n)) {
    if (n === "state" && /address|city|street/.test(full)) return ctx.seller.uf;
    if (/account_status/.test(n)) return ctx.seller.status;
    return pick(STATUS_BY_PATH.find(([re]) => re.test(full))[1], i);
  }
  if (/^uf$/.test(n)) return ctx.seller.uf;
  if (/city/.test(n)) return ctx.seller.city;
  if (/street|address|endereco/.test(n) && !/number/.test(n)) return /crypto|wallet/.test(full) ? `T${uid(full).replace(/-/g, "").slice(0, 33)}` : pick(["Rua das Acácias", "Av. Brasil", "Rua Sete de Setembro", "Alameda Santos"], i);
  if (/street_number|^number$/.test(n)) return String(100 + (i * 37) % 900);
  if (/zip|cep/.test(n)) return `8${String(1000 + i * 113).slice(0, 4)}-${String(100 + i * 7).slice(0, 3)}`;
  if (/neighborhood|bairro/.test(n)) return pick(["Centro", "Jardim América", "Batel", "Boa Vista"], i);
  if (/complement/.test(n)) return pick(["Sala 402", "Apto 71", "Casa 2", ""], i);
  if (/country/.test(n)) return "BR";
  if (/currency/.test(n)) return /crypto/.test(full) ? "USDT" : "BRL";
  if (/network/.test(n)) return "TRC20";
  if (/hash|fingerprint|signature|token|secret|nonce/.test(n)) return uid(n + ctx.r()).replace(/-/g, "");
  if (/pix_key|key_value|key_masked|masked|last4|prefix|key$/.test(n)) return /type/.test(n) ? "cpf" : /last4/.test(n) ? String(1000 + i * 731).slice(0, 4) : /prefix/.test(n) ? `pk_live_${uid(n + i).slice(0, 6)}` : `***${ctx.seller.doc.slice(3, 11)}**`;
  if (/key_type|pix_key_type/.test(n)) return pick(["cpf", "email", "phone", "random"], i);
  if (/^type$|_type$|^kind$|^category$|^source$|^origin$|^scope$|^area$|^level$|^severity$|^priority$|^tone$|^role$|^platform$|^channel$|^interval$|^classification$|^risk$/.test(n)) {
    if (/classification/.test(n)) return pick(["white", "white", "gray", "white", "black"], i);
    if (/severity|^level$|^risk$/.test(n)) return pick(["low", "medium", "high", "low", "critical"], i);
    if (/priority/.test(n)) return pick(["normal", "high", "normal", "low", "urgent"], i);
    if (/role/.test(n)) return /staff|manager|admin/.test(full) ? ctx.staff.role : "user";
    if (/platform/.test(n)) return pick(["facebook", "google", "tiktok", "kwai"], i);
    if (/interval/.test(n)) return pick(["month", "month", "year", "week"], i);
    if (/discount_type/.test(n)) return pick(["percentage", "fixed"], i);
    if (/delivery_type/.test(n)) return pick(["course", "file", "link"], i);
    if (/withdrawal_type/.test(n)) return "pix";
    if (/billing_type|pricing_type/.test(n)) return pick(["one_time", "one_time", "recurring"], i).replace("one_time", /pricing/.test(n) ? "fixed" : "one_time").replace("recurring", /pricing/.test(n) ? "open" : "recurring");
    if (/area/.test(n)) return pick(["checkout", "seller", "member", "auth", "admin"], i);
    if (/category/.test(n)) return pick(TEXT.categories, i);
    if (/source|origin/.test(n)) return pick(["checkout", "payment_link", "api", "checkout"], i);
    if (/entity_type/.test(n)) return pick(["withdrawal", "profile", "product", "transaction", "coupon"], i);
    if (/dispute|med/.test(full)) return pick(["med_pix", "chargeback", "refund", "pre_med"], i);
    if (/notif|alert|aviso/.test(full)) return pick(["info", "sale_paid", "announcement", "warning", "withdrawal"], i);
    if (/blacklist|rule/.test(full)) return pick(["cpf", "email", "ip", "bin"], i);
    return pick(["info", "standard", "default"], i);
  }
  if (/action|^event$|event_type|event_name/.test(n)) return /webhook|deliver|event/.test(full) && !/audit|log|history|trail/.test(full) ? pick(TEXT.events, i) : pick(TEXT.auditActions, i);
  if (/user_agent|browser|device/.test(n)) return pick(TEXT.userAgents, i);
  if (/route|path|page/.test(n)) return pick(TEXT.routes, i);
  if (/stack/.test(n)) return `${pick(TEXT.errors, i)}\n    at SalesLedger (src/components/sales/SalesLedger.tsx:88:21)\n    at renderWithHooks (react-dom.development.js:16305:18)`;
  if (/error|failure/.test(n) || (/message/.test(n) && /error/.test(full))) return pick(TEXT.errors, i);
  if (/reason|justification|motivo/.test(n)) return pick(TEXT.reasons, i);
  if (/note|observation|comment|admin_notes/.test(n)) return pick(TEXT.notes, i);
  if (/message|body|content|text|description|details|summary|instructions|preview|excerpt|bio|about|quote|phrase/.test(n)) {
    if (/product|course|plan|link/.test(full) && /description/.test(n)) return ctx.productOf.desc;
    if (/ticket|support|message|thread/.test(full)) return pick(TEXT.messages, i);
    if (/notif|batch|aviso|alert/.test(full)) return pick(["O limite de saque da sua conta foi atualizado. Confira em Financeiro.", "Faremos uma manutenção no sábado, das 2h às 4h. Os pagamentos seguem funcionando.", "A corrida de dezembro começou: veja a sua posição em Premiações."], i);
    return pick(TEXT.reasons, i);
  }
  if (/color/.test(n)) return pick(["#2F6BFF", "#0F766E", "#B45309", "#0F172A"], i);
  if (/theme/.test(n)) return "light";
  if (/domain|host/.test(n)) return "loja-exemplo.com.br";
  if (/version/.test(n)) return "1.0";
  if (/pixel_id/.test(n)) return String(1e14 + i * 7919);
  if (/emoji|icon/.test(n)) return "trophy";
  if (/segment|niche/.test(n)) return pick(["Infoprodutos", "Serviços", "E-commerce", "Educação"], i);
  if (/gender|sex/.test(n)) return "";
  if (/name$/.test(n)) return person(ctx, ent).name;
  return pick(["Exemplo", "Padrão", "Principal", "Extra"], i);
}

export function numberFor(name, path, ctx) {
  const n = name.toLowerCase();
  const full = path.join(".").toLowerCase();
  const i = ctx.index;
  const r = ctx.r;
  const top = (path.length <= 2 && path[1] !== "row") || /summary|totals|program|stats|overview|kpi|metrics|current|previous/.test(full);
  if (/^page$/.test(n)) return 1;
  if (/page_size|per_page/.test(n)) return 25;
  if (/^(rank|position|sort_order|order|step|level_index|place)$/.test(n) || /_position$/.test(n)) return i + 1;
  if (/year/.test(n)) return 2026;
  if (/installments/.test(n)) return 1 + (i % 4) * 2;
  if (/days|dias/.test(n)) return /since|inactive|idle/.test(n) ? 31 + i * 6 : pick([7, 14, 30, 2, 15], i);
  if (n === "hour") return i % 24;
  if (/hours/.test(n)) return 1 + (i % 23);
  if (/minutes/.test(n)) return pick([15, 30, 10, 60], i);
  if (/seconds|duration|ms$/.test(n)) return 120 + Math.floor(r() * 900);
  if (/score/.test(n)) return Math.round(20 + r() * 75);
  if (/lat|lng|lon/.test(n) && n.length < 5) return round2(-25 + r());
  if (/^(value|percentage|fixed)$/.test(n) && /fee|tax/.test(full)) return round2(0.49 + (i % 5) * 0.9);
  if (PCT.test(n) && !/amount|value$/.test(n)) return /commission|split/.test(n) ? pick([30, 40, 50, 20, 35], i) : round2(/chargeback|refund|risk|fail/.test(n) ? r() * 3.2 : 62 + r() * 34);
  if (/(^|_)(fee|taxa)(_|$)/.test(n) && /percent|pct|rate/.test(n)) return round2(2.5 + r() * 3);
  if (MONEY.test(n) && !/count|qty|number|_n$|sales_count/.test(n)) {
    if (/price/.test(n)) return ctx.productOf.price;
    if (/fee|acquirer/.test(n)) return round2((top ? 900 : 4) + r() * (top ? 6000 : 60));
    if (/discount|refund|chargeback|retained|reserve/.test(n)) return round2((top ? 300 : 0) + r() * (top ? 4200 : 90));
    if (/ticket|average|avg/.test(n)) return round2(120 + r() * 240);
    if (/goal|target|threshold/.test(n)) return pick([10000, 50000, 100000, 500000, 1000000], i);
    const base = top ? 28000 + r() * 190000 : 37 + Math.floor(r() * 12) * 80 + r() * 60;
    return round2(base / (1 + i * (top ? 0 : 0.06)));
  }
  if (/attempt|total_count|tries|started|tentativas|visits|clicks|views/.test(n)) return top ? Math.floor(180 + r() * 400) : Math.floor(40 + r() * 90);
  if (COUNT.test(n) || /^n_|_n$|num_/.test(n)) return top ? Math.floor(4 + r() * 140) : Math.max(0, Math.floor(1 + r() * 46 - i));
  return Math.floor(r() * 40);
}

export function boolFor(name, ctx) {
  const n = name.toLowerCase();
  if (FALSY.test(n)) return ctx.index % 7 === 5;
  if (TRUTHY.test(n)) return ctx.index % 6 !== 4;
  return ctx.index % 2 === 0;
}

const LIST_SIZES = { hourly: 24, methods: 3, by_method: 3, items: 12, rows: 12, sellers: 12, data: 12, series: 14, days: 14, points: 14, buckets: 14, timeline: 8, history: 5, events: 6, messages: 6, sales: 6 };

/** Gera um valor a partir do tipo neutro. */
export function gen(t, path, ctx, depth = 0) {
  const name = path[path.length - 1] ?? "";
  if (!t || depth > 9) return null;
  switch (t.k) {
    case "null": return null;
    case "any": return /meta|config|details|payload|data|extra|context|settings/.test(name) ? {} : null;
    case "lit": return t.v;
    case "boolean": return boolFor(name, ctx);
    case "string": return stringFor(name, path, ctx);
    case "number": return numberFor(name, path, ctx);
    case "union": {
      const nonNull = t.of.filter((x) => x.k !== "null" && x.k !== "undefined");
      const nullable = nonNull.length < t.of.length;
      if (!nonNull.length) return null;
      const lits = nonNull.filter((x) => x.k === "lit");
      if (lits.length === nonNull.length) {
        // campos de "pausa/retenção/exclusão" quase sempre vazios
        if (nullable && lits.length === 0) return null;
        return lits[ctx.index % lits.length].v;
      }
      if (nullable && /(hold|rejection|deleted|blocked|cancel|revoked|failure|error|archived|admin_block|frozen_reason|ban)/.test(name) ) return ctx.index % 7 === 5 ? gen(nonNull[0], path, ctx, depth + 1) : null;
      const first = nonNull.find((x) => x.k !== "lit") ?? nonNull[0];
      return gen(first, path, ctx, depth + 1);
    }
    case "array": {
      const size = depth === 0 ? 12 : LIST_SIZES[name] ?? (depth <= 2 ? 6 : 3);
      const out = [];
      for (let i = 0; i < size; i++) {
        const child = t.of.k === "object" ? makeCtx(ctx.world, `${path.join(".")}#${i}`, i, ctx) : Object.assign(Object.create(ctx), { index: i });
        out.push(gen(t.of, path, child, depth + 1));
      }
      return out;
    }
    case "object": {
      const out = {};
      for (const [key, pt] of Object.entries(t.props)) out[key] = gen(pt, [...path, key], ctx, depth + 1);
      if (Array.isArray(out.items) && typeof out.total === "number") out.total = out.items.length + 36;
      return out;
    }
    default: return null;
  }
}

/** "string | null", "number", "boolean", "Json"... (types.ts) → tipo neutro. */
export function irFromColumn(text, enums) {
  const parts = text.split("|").map((s) => s.trim());
  const one = (p) => {
    if (p === "string") return { k: "string" };
    if (p === "number") return { k: "number" };
    if (p === "boolean") return { k: "boolean" };
    if (p === "null") return { k: "null" };
    if (/^".*"$/.test(p)) return { k: "lit", v: p.slice(1, -1) };
    if (/\[\]$/.test(p)) return { k: "array", of: one(p.replace(/\[\]$/, "")) };
    const en = p.match(/Enums"\]\["(\w+)"\]/);
    if (en && enums[en[1]]) return { k: "union", of: enums[en[1]].map((v) => ({ k: "lit", v })) };
    return { k: "any" };
  };
  return parts.length === 1 ? one(parts[0]) : { k: "union", of: parts.map(one) };
}
