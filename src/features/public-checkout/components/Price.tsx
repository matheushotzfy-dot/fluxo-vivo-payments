import { formatBRL } from "../pricing";

/**
 * Preço no desenho da marca ("R$" pequeno, inteiro em destaque, centavos menores), com o texto real "R$ 297,00"
 * no documento (leitor de tela, copiar e colar e os testes leem o mesmo que se vê).
 */
export function Price({ value, size = "md", className }: { value: number; size?: "xl" | "lg" | "md" | "sm"; className?: string }) {
  const text = formatBRL(value).replace(/\u00a0/g, " ");
  const match = /^(-?)R\$\s?([\d.]+),(\d{2})$/.exec(text);
  if (!match) return <span className={`ck-price ck-num${className ? ` ${className}` : ""}`} data-size={size}>{text}</span>;
  const [, sign, int, dec] = match;
  return (
    <span className={`ck-price ck-num${className ? ` ${className}` : ""}`} data-size={size}>
      <span className="ck-price-cur">{sign}R$</span>{" "}
      <span className="ck-price-int">{int}</span>
      <span className="ck-price-dec">,{dec}</span>
    </span>
  );
}
