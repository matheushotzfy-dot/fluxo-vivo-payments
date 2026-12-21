/**
 * Saque em lote (tela 7): modelo da planilha, leitura do CSV e validação linha a linha no navegador, sem mexer
 * em saldo. Testes em `src/test/sub-money.test.ts`.
 */
import { detectarChave, documentoValido } from "./transferModel";

export const LOTE_COLUNAS = ["subconta_id", "tipo_destino", "chave", "ispb", "agencia", "conta", "tipo_conta", "documento", "nome", "valor", "descricao", "id_externo"] as const;
export type LoteColuna = (typeof LOTE_COLUNAS)[number];
export const LOTE_MAX_LINHAS = 5000;
export const LOTE_MAX_BYTES = 5 * 1024 * 1024;

/** Modelo para baixar, com duas linhas de exemplo (dados fictícios). */
export function loteModeloCsv(): string {
  const linhas = [
    LOTE_COLUNAS.join(";"),
    "sc_0142;chave;loja.aurora@exemplo.com;;;;;12345678909;Loja Aurora Ltda;1250,00;Saque semanal;saque-0001",
    "sc_0087;dados_bancarios;;00360305;0001;123456-7;corrente;11222333000181;Mercado Ipê Ltda;980,50;Saque semanal;saque-0002",
  ];
  return `\uFEFF${linhas.join("\r\n")}\r\n`;
}

export interface LoteLinha {
  linha: number;
  dados: Record<LoteColuna, string>;
  valor: number | null;
  erros: Array<{ coluna: LoteColuna | "linha"; motivo: string }>;
}
export interface LoteLeitura {
  ok: boolean;
  /** Erro do arquivo inteiro (não é CSV, sem cabeçalho, grande demais). */
  erroArquivo?: string;
  linhas: LoteLinha[];
}

/** Divide uma linha de CSV com `;`, respeitando aspas. */
export function dividirLinha(linha: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i]!;
    if (q) {
      if (ch === '"' && linha[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ";") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** "1.250,00", "1250,5", "1250.50" → número; inválido → null. */
export function lerValor(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  let norm = t;
  if (t.includes(",")) norm = t.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(norm)) return null;
  return Number(norm);
}

export interface LoteContexto {
  /** Subcontas ativas da empresa (ids). `null` = não conferir. */
  subcontasAtivas: Set<string> | null;
  /** IDs externos já usados em envios anteriores. */
  externosUsados?: Set<string>;
}

/** Lê o CSV e valida cada linha. Nada aqui reserva saldo nem fala com o servidor. */
export function lerLote(texto: string, ctx: LoteContexto, bytes = texto.length): LoteLeitura {
  if (bytes > LOTE_MAX_BYTES) return { ok: false, erroArquivo: "O arquivo passa de 5 MB. Divida em mais de um lote.", linhas: [] };
  const brutas = texto.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (brutas.length === 0) return { ok: false, erroArquivo: "O arquivo está vazio.", linhas: [] };
  const cab = dividirLinha(brutas[0]!).map((c) => c.toLowerCase());
  if (cab.length < 3 || !cab.includes("valor") || !cab.includes("tipo_destino")) {
    return { ok: false, erroArquivo: "Não conseguimos ler o arquivo. Confira se é CSV com ; e use o modelo.", linhas: [] };
  }
  const faltando = LOTE_COLUNAS.filter((c) => !cab.includes(c));
  if (faltando.length) return { ok: false, erroArquivo: `Faltam colunas do modelo: ${faltando.join(", ")}.`, linhas: [] };
  if (brutas.length - 1 > LOTE_MAX_LINHAS) return { ok: false, erroArquivo: `O lote vai até ${LOTE_MAX_LINHAS.toLocaleString("pt-BR")} linhas.`, linhas: [] };

  const vistos = new Map<string, number>();
  const linhas: LoteLinha[] = brutas.slice(1).map((bruta, i) => {
    const cel = dividirLinha(bruta);
    const dados = Object.fromEntries(LOTE_COLUNAS.map((c) => [c, cel[cab.indexOf(c)] ?? ""])) as Record<LoteColuna, string>;
    const erros: LoteLinha["erros"] = [];
    const n = i + 2;
    const tipo = dados.tipo_destino.toLowerCase();
    if (!dados.subconta_id) erros.push({ coluna: "subconta_id", motivo: "Subconta em branco." });
    else if (ctx.subcontasAtivas && !ctx.subcontasAtivas.has(dados.subconta_id)) erros.push({ coluna: "subconta_id", motivo: "Subconta não existe ou não está ativa." });
    if (tipo === "chave") {
      if (!detectarChave(dados.chave)) erros.push({ coluna: "chave", motivo: "Chave Pix inválida." });
    } else if (tipo === "dados_bancarios") {
      if (!/^\d{8}$/.test(dados.ispb)) erros.push({ coluna: "ispb", motivo: "ISPB tem 8 números." });
      if (!/^\d{1,5}$/.test(dados.agencia)) erros.push({ coluna: "agencia", motivo: "Agência só com números." });
      if (!/^\d{3,12}-?[\dxX]?$/.test(dados.conta)) erros.push({ coluna: "conta", motivo: "Conta inválida." });
      if (!["corrente", "poupanca", "pagamento"].includes(dados.tipo_conta.toLowerCase())) erros.push({ coluna: "tipo_conta", motivo: "Use corrente, poupanca ou pagamento." });
    } else {
      erros.push({ coluna: "tipo_destino", motivo: "Use chave ou dados_bancarios." });
    }
    if (!documentoValido(dados.documento)) erros.push({ coluna: "documento", motivo: "CPF/CNPJ inválido." });
    if (dados.nome.trim().length < 3) erros.push({ coluna: "nome", motivo: "Nome do favorecido em branco." });
    const valor = lerValor(dados.valor);
    if (valor === null) erros.push({ coluna: "valor", motivo: "Valor inválido (use 1250,00)." });
    else if (valor <= 0) erros.push({ coluna: "valor", motivo: "Valor precisa ser maior que zero." });
    if (dados.descricao.length > 140) erros.push({ coluna: "descricao", motivo: "Descrição passa de 140 caracteres." });
    if (dados.id_externo) {
      const antes = vistos.get(dados.id_externo);
      if (antes) erros.push({ coluna: "id_externo", motivo: `Repetido (linha ${antes}).` });
      else if (ctx.externosUsados?.has(dados.id_externo)) erros.push({ coluna: "id_externo", motivo: "Já usado em outro envio." });
      else vistos.set(dados.id_externo, n);
    }
    return { linha: n, dados, valor, erros };
  });
  return { ok: true, linhas };
}

export interface LoteResumo {
  validas: number;
  invalidas: number;
  total: number;
  porSubconta: Array<{ subconta: string; qtd: number; total: number }>;
  maiores: LoteLinha[];
}

/** Resumo para a tela e para a aprovação: só as linhas válidas entram no total. */
export function resumoDoLote(linhas: LoteLinha[]): LoteResumo {
  const validas = linhas.filter((l) => l.erros.length === 0);
  const mapa = new Map<string, { qtd: number; total: number }>();
  let total = 0;
  for (const l of validas) {
    const v = l.valor ?? 0;
    total += v;
    const s = mapa.get(l.dados.subconta_id) ?? { qtd: 0, total: 0 };
    s.qtd += 1; s.total += v; mapa.set(l.dados.subconta_id, s);
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    validas: validas.length,
    invalidas: linhas.length - validas.length,
    total: r(total),
    porSubconta: [...mapa.entries()].map(([subconta, s]) => ({ subconta, qtd: s.qtd, total: r(s.total) })).sort((a, b) => b.total - a.total),
    maiores: [...validas].sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0)).slice(0, 3),
  };
}

/** Relatório de erros para baixar (linha, coluna, motivo). */
export function relatorioErrosCsv(linhas: LoteLinha[]): string {
  const out = ["linha;coluna;motivo"];
  for (const l of linhas) for (const e of l.erros) out.push(`${l.linha};${e.coluna};${e.motivo.replace(/;/g, ",")}`);
  return `\uFEFF${out.join("\r\n")}\r\n`;
}
