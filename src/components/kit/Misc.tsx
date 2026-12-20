import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChipTone } from "./Icon";

const initialsOf = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";
const TONES: ChipTone[] = ["blue", "amber", "sky", "teal", "coral", "navy"];
/** Cor estável por nome, para as iniciais de uma lista não saírem todas iguais. */
export const toneOf = (name: string): ChipTone => TONES[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % TONES.length]!;

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
  /** round: a pessoa da conta (degradê azul claro). soft: quadrado macio com cor por nome, para cliente/produto em lista. */
  shape?: "round" | "soft";
  /** Só no `soft`; sem isso a cor sai do nome. */
  tone?: ChipTone;
  className?: string;
}

export function Avatar({ name, src, size = "md", shape = "round", tone, className }: AvatarProps) {
  return (
    <span className={cn("cn-avatar", className)} data-size={size === "md" ? undefined : size} data-shape={shape === "soft" ? "soft" : undefined} data-tone={shape === "soft" ? tone ?? toneOf(name) : undefined} aria-hidden>
      {src ? <img src={src} alt="" /> : initialsOf(name)}
    </span>
  );
}

/** Valor para copiar (ID, link, Pix copia e cola) em pílula. Mostra "Copiado" por 2 s no próprio botão. */
export function CopyField({ value, label, display, className }: { value: string; label: string; display?: ReactNode; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" className={cn("cn-copy", className)} onClick={copy} aria-label={copied ? `${label}: copiado` : `Copiar ${label}`}>
      <span>{copied ? "Copiado" : display ?? value}</span>
      <span aria-hidden>{copied ? <Check /> : <Copy />}</span>
    </button>
  );
}

export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="cn-kbd">{children}</kbd>;
