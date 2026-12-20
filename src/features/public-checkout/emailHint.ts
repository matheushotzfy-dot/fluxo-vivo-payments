/**
 * Sugestão para erro de digitação no domínio do e-mail ("gmial.com" → "gmail.com"). E-mail errado é a principal
 * causa de comprador que paga e não recebe o acesso, então o checkout oferece a correção com um toque.
 * Só corrige domínios muito conhecidos e nunca muda nada sozinho.
 */
const TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gmil.com": "gmail.com", "gamil.com": "gmail.com", "gmaill.com": "gmail.com",
  "gmail.con": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.com.br": "gmail.com", "gmail.om": "gmail.com", "gnail.com": "gmail.com", "g-mail.com": "gmail.com",
  "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmil.com": "hotmail.com", "hotmail.con": "hotmail.com", "hotmail.co": "hotmail.com", "hotmaill.com": "hotmail.com", "hotnail.com": "hotmail.com",
  "outlok.com": "outlook.com", "outloo.com": "outlook.com", "outlook.con": "outlook.com", "outlook.co": "outlook.com", "outllok.com": "outlook.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yahoo.con": "yahoo.com", "yahoo.co": "yahoo.com", "yaho.com.br": "yahoo.com.br", "yahoo.com.b": "yahoo.com.br",
  "icloud.con": "icloud.com", "iclod.com": "icloud.com", "icoud.com": "icloud.com", "icloud.co": "icloud.com",
  "live.con": "live.com", "uol.com": "uol.com.br", "bol.com": "bol.com.br", "terra.com": "terra.com.br",
};

export function suggestEmail(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return null;
  const fixed = TYPOS[value.slice(at + 1)];
  return fixed ? `${value.slice(0, at)}@${fixed}` : null;
}

const COMMON_DOMAINS = ["gmail.com", "hotmail.com", "outlook.com", "icloud.com", "yahoo.com.br", "live.com", "uol.com.br", "bol.com.br"];

/**
 * Atalhos para completar o domínio depois que a pessoa digitou o "@" ("maria@" ou "maria@ho" → "maria@hotmail.com").
 * Só sugere enquanto o domínio digitado é o começo de um domínio conhecido e ainda não está completo; no máximo três.
 */
export function completeEmail(raw: string, limit = 3): string[] {
  const value = raw.trim().toLowerCase();
  const at = value.indexOf("@");
  if (at < 1 || value.indexOf("@", at + 1) !== -1) return [];
  const local = value.slice(0, at);
  const typed = value.slice(at + 1);
  if (/\s/.test(local)) return [];
  if (COMMON_DOMAINS.includes(typed)) return [];
  return COMMON_DOMAINS.filter((domain) => domain.startsWith(typed)).slice(0, limit).map((domain) => `${local}@${domain}`);
}
