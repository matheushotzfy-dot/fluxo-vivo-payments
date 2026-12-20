#!/usr/bin/env node
/**
 * Captura de tela do modo vitrine (ver src/dev/mock/LEIA-ME.md).
 *   node scripts/shot.mjs --url "/dashboard?persona=seller" --out /tmp/x.png [--port 5300] [--w 1440] [--h 900]
 *        [--full] [--tema escuro|claro] [--click "seletor"]... [--wait ms] [--wait-for "seletor"] [--persona admin] [--quiet]
 * Imprime os erros de console e de página (e os avisos "[mock]"). Sai com código 2 se a página quebrou.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = { url: "/", out: "/tmp/shot.png", w: 1440, h: 900, wait: 900, port: process.env.SHOT_PORT || process.env.PORT || 5300, click: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--full") opt.full = true;
  else if (a === "--quiet") opt.quiet = true;
  else if (a === "--click") opt.click.push(args[++i]);
  else if (a.startsWith("--")) opt[a.slice(2)] = args[++i];
}

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const tries = ["playwright", "playwright-core", "/home/claude/.npm-global/lib/node_modules/playwright", path.join(process.env.NPM_CONFIG_PREFIX || "", "lib/node_modules/playwright")];
  try { tries.push(path.join(require("node:child_process").execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); } catch { /* sem npm */ }
  for (const t of tries) { try { return require(t); } catch { /* tenta o próximo */ } }
  console.error("Playwright não encontrado. Instale com `npm i -g playwright` (o navegador precisa estar em ~/.cache/ms-playwright ou em PLAYWRIGHT_BROWSERS_PATH).");
  process.exit(1);
}

function chromePath() {
  for (const p of [process.env.SHOT_CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) if (p && fs.existsSync(p)) return p;
  return null;
}

const { chromium } = loadPlaywright();
let browser;
try { browser = await chromium.launch(); }
catch (e) {
  const exe = chromePath();
  if (!exe) { console.error("Não achei um Chromium instalado:", String(e.message).split("\n")[0]); process.exit(1); }
  browser = await chromium.launch({ executablePath: exe });
}

let target = /^https?:/.test(opt.url) ? opt.url : `http://127.0.0.1:${opt.port}${opt.url.startsWith("/") ? "" : "/"}${opt.url}`;
const extra = [];
if (opt.tema && !/[?&]tema=/.test(target)) extra.push(`tema=${opt.tema}`);
if (opt.persona && !/[?&]persona=/.test(target)) extra.push(`persona=${opt.persona}`);
if (extra.length) target += (target.includes("?") ? "&" : "?") + extra.join("&");

const context = await browser.newContext({ viewport: { width: Number(opt.w), height: Number(opt.h) }, deviceScaleFactor: Number(opt.scale || 1), locale: "pt-BR", timezoneId: "America/Sao_Paulo", reducedMotion: opt.motion ? "no-preference" : "reduce" });
// o aviso de cookies cobriria as capturas
await context.addInitScript(() => { try { localStorage.setItem("coinpag-cookie-consent-v1", JSON.stringify({ necessary: true, analytics: false, marketing: false, timestamp: new Date().toISOString(), version: 1 })); } catch { /* sem armazenamento */ } });
// Sem recarga do Vite no meio da captura: vários agentes editam arquivos ao mesmo tempo e o HMR recarregava
// a página (capturas brancas). A conexão do HMR fica "conectando" para sempre e nunca dispara recarga.
await context.addInitScript(() => {
  const Real = window.WebSocket;
  // @ts-ignore
  window.WebSocket = function (url, protocols) {
    const list = Array.isArray(protocols) ? protocols : [protocols];
    if (list.includes("vite-hmr") || list.includes("vite-ping")) {
      const fake = new EventTarget();
      Object.assign(fake, { readyState: 0, send() {}, close() {}, url: String(url), protocol: "" });
      return fake;
    }
    return new Real(url, protocols);
  };
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
});
const page = await context.newPage();
const errors = [], mock = [];
page.on("console", (m) => {
  const text = m.text();
  if (text.startsWith("[mock]")) { if (!/modo vitrine ligado/.test(text)) mock.push(text); return; }
  if (m.type() === "error" && !/Failed to load resource|net::ERR|fonts\.g|Content Security Policy/.test(text)) errors.push(`console: ${text.slice(0, 600)}`);
});
page.on("pageerror", (e) => errors.push(`página: ${String(e.message).slice(0, 600)}`));

let failed = false;
try {
  await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  if (opt["wait-for"]) await page.waitForSelector(opt["wait-for"], { timeout: 15_000 }).catch(() => errors.push(`não apareceu: ${opt["wait-for"]}`));
  await page.waitForTimeout(Number(opt.wait));
  for (const sel of opt.click) {
    try { await page.locator(sel).first().click({ timeout: 8000 }); await page.waitForTimeout(700); }
    catch (e) { errors.push(`clique falhou em "${sel}": ${String(e.message).split("\n")[0]}`); }
  }
  fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
  await page.screenshot({ path: opt.out, fullPage: !!opt.full });
  const info = await page.evaluate(() => ({ url: location.pathname + location.search, title: document.title, text: (document.body.innerText || "").replace(/\s+/g, " ").trim().length, boundary: /Algo deu errado|Something went wrong|Erro inesperado/i.test(document.body.innerText || "") }));
  console.log(`${opt.out}  ←  ${info.url}  (${info.text} caracteres de texto${info.boundary ? ", TELA DE ERRO" : ""})`);
  if (info.boundary || info.text < 20) failed = true;
} catch (e) { failed = true; errors.push(`navegação: ${String(e.message).split("\n")[0]}`); }

if (!opt.quiet || errors.length) {
  for (const e of [...new Set(errors)]) console.log("  ✗", e);
  for (const m of [...new Set(mock)]) console.log("  ·", m);
}
await browser.close();
process.exit(failed || errors.some((e) => e.startsWith("página")) ? 2 : 0);
