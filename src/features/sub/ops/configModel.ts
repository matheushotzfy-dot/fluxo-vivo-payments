/** Regras puras da tela Configurações (`/configuracoes`). */

/** IPv4, IPv4/CIDR ou IPv6 (forma simples), sem rede privada. */
export function ipProblem(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "Informe o IP ou a faixa.";
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(\/(\d{1,2}))?$/.exec(v);
  if (v4) {
    const parts = v4.slice(1, 5).map(Number);
    if (parts.some((p) => p > 255)) return "IP inválido.";
    if (v4[6] && (Number(v4[6]) < 8 || Number(v4[6]) > 32)) return "Faixa de /8 a /32.";
    if (parts[0] === 10 || parts[0] === 127 || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 172 && parts[1]! >= 16 && parts[1]! <= 31)) return "IP de rede interna não chega à API. Use o IP público do servidor.";
    return null;
  }
  if (/^[0-9a-f:]+(\/\d{1,3})?$/i.test(v) && v.includes(":")) return null;
  return "Use um IPv4 (203.0.113.24), uma faixa (203.0.113.0/24) ou um IPv6.";
}
