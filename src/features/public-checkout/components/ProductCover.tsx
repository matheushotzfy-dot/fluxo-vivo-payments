/** Capa do produto. Sem foto, uma capa na cor do vendedor com a inicial do nome (nunca um ícone cinza). */
export function ProductCover({ src, name, className }: { src: string | null; name: string; className?: string }) {
  const initial = (name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? "•").toUpperCase();
  return (
    <span className={`ck-cover${className ? ` ${className}` : ""}`} data-empty={src ? undefined : true} aria-hidden="true">
      {src ? <img src={src} alt="" /> : <span className="ck-cover-initial">{initial}</span>}
    </span>
  );
}
