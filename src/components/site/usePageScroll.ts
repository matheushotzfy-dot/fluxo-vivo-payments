import { useEffect } from "react";

/**
 * O app trava a rolagem do documento (o `body` do CSS antigo tem `height: 100%` e `overflow: hidden`, para a casca
 * rolar por dentro). As páginas públicas rolam a janela: enquanto montadas, soltam o `body` e marcam `html.vx-scroll`.
 */
export function usePageScroll() {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = { overflow: body.style.overflow, height: body.style.height };
    html.classList.add("vx-scroll");
    body.style.overflow = "visible";
    body.style.height = "auto";
    return () => {
      html.classList.remove("vx-scroll");
      body.style.overflow = prev.overflow;
      body.style.height = prev.height;
    };
  }, []);
}
