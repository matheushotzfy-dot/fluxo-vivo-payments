import { useEffect, useState } from "react";
import { toneOf } from "@/components/kit";

const initialsOf = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

/** Foto do participante no desenho do kit (`cn-avatar`); se faltar ou não carregar, as iniciais com cor tirada do nome. */
export function Face({ name, src, size = "md", className = "" }: { name: string; src?: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const photo = !!src && !broken;
  return (
    <span
      className={`cn-avatar rc-face ${className}`}
      data-size={size === "md" ? undefined : size}
      data-shape={photo ? undefined : "soft"}
      data-tone={photo ? undefined : toneOf(name)}
      aria-hidden
    >
      {photo ? <img src={src as string} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} /> : initialsOf(name)}
    </span>
  );
}
