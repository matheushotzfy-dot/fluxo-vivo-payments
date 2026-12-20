/**
 * CoinPag, desenho novo: tira o CSS legado de dentro do escopo `[data-cn]`.
 *
 * As folhas antigas (index.css, coinpag-seller.css, coinpag-admin.css) têm regras
 * globais com `!important` (raio de botão forçado, classe com "border" repintada,
 * box-shadow zerado, fontes forçadas). Em vez de brigar com elas tela a tela, este
 * plugin acrescenta a cada seletor dessas folhas uma guarda de especificidade zero:
 *
 *   .x  ->  .x:where(:not([data-cn],[data-cn] *),[data-cn-old],[data-cn-old] *)
 *
 * Resultado: dentro de um elemento com `data-cn` nenhuma regra legada se aplica
 * (e os utilitários do Tailwind voltam a valer como estão escritos). Um trecho
 * antigo que precise continuar com o desenho antigo dentro do escopo novo leva
 * `data-cn-old`. Fora de `[data-cn]` nada muda. Ver DESIGN.md, seção "Escopo".
 */
const parser = require("postcss-selector-parser");

const LEGACY = [/src[\\/]index\.css$/, /src[\\/]styles[\\/]coinpag-seller\.css$/, /src[\\/]styles[\\/]coinpag-admin\.css$/];
const GUARD = ":where(:not([data-cn],[data-cn] *),[data-cn-old],[data-cn-old] *)";
const OLD_PSEUDO_ELEMENTS = new Set([":before", ":after", ":first-line", ":first-letter"]);

const isPseudoElement = (node) =>
  node.type === "pseudo" && (node.value.startsWith("::") || OLD_PSEUDO_ELEMENTS.has(node.value.toLowerCase()));

const guardSelectors = parser((root) => {
  root.each((selector) => {
    if (selector.type !== "selector" || selector.nodes.length === 0) return;
    // Último composto: tudo depois do último combinador.
    let start = 0;
    selector.nodes.forEach((node, i) => { if (node.type === "combinator") start = i + 1; });
    let at = selector.nodes.length;
    for (let i = start; i < selector.nodes.length; i++) {
      if (isPseudoElement(selector.nodes[i])) { at = i; break; }
    }
    const guard = parser.pseudo({ value: GUARD });
    if (at >= selector.nodes.length) {
      // Preserva o espaço em branco final do seletor.
      const last = selector.nodes[selector.nodes.length - 1];
      const after = last && last.spaces ? last.spaces.after : "";
      if (last && last.spaces) last.spaces.after = "";
      guard.spaces.after = after || "";
      selector.append(guard);
    } else {
      const target = selector.nodes[at];
      guard.spaces.before = target.spaces.before || "";
      target.spaces.before = "";
      selector.insertBefore(target, guard);
    }
  });
});

const insideKeyframes = (rule) => {
  for (let p = rule.parent; p; p = p.parent) {
    if (p.type === "atrule" && /keyframes$/i.test(p.name)) return true;
    if (p.type === "atrule" && /^(font-face|property|page)$/i.test(p.name)) return true;
  }
  return false;
};

module.exports = () => ({
  postcssPlugin: "coinpag-cn-guard",
  Once(root) {
    // Regra a regra: o index.css traz por @import a base nova (coinpag-base.css), que fica de fora.
    root.walkRules((rule) => {
      const file = (rule.source && rule.source.input && rule.source.input.file) || "";
      if (!LEGACY.some((re) => re.test(file))) return;
      if (insideKeyframes(rule)) return;
      if (!rule.selector || rule.selector.includes("data-cn")) return;
      try {
        rule.selector = guardSelectors.processSync(rule.selector);
      } catch {
        /* seletor que o parser não entende fica como está */
      }
    });
  },
});
module.exports.postcss = true;
