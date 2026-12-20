import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

/** Quem pediu menos movimento no sistema. Hook próprio para não puxar a biblioteca de animação só por isso. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia?.(QUERY);
    if (!media) return;
    const onChange = () => setReduced(media.matches);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}
