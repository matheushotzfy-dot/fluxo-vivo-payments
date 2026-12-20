import { useEffect } from "react";

/**
 * Popups, fichas, menus e listas suspensas do admin abrem em portal (direto no `<body>`), fora do `<CnRoot>` da casca.
 * Sem o atributo `data-cn` eles ficariam com o desenho antigo (o CSS legado vale fora do escopo) e sem os tokens novos.
 * Enquanto o painel está montado, este gancho marca cada portal novo do Radix com os atributos do escopo do admin
 * (`data-cn="admin"`, densidade compacta) e com `data-adx-portal`, que é por onde `admin-next.css` desenha diálogos,
 * fichas laterais, menus e listas antigos no visual novo. Portal que já nasce com `data-cn` (os do kit) fica como está.
 */
const PORTAL_SELECTOR = "[data-radix-portal], [data-radix-popper-content-wrapper], [role='dialog'], [role='alertdialog'], [data-state]";

export function tagAdminPortal(node: Element) {
  if (!(node instanceof HTMLElement)) return;
  if (node.id === "root" || node.hasAttribute("data-cn") || node.hasAttribute("data-sonner-toaster")) return;
  if (node.tagName === "SCRIPT" || node.tagName === "STYLE" || node.tagName === "LINK") return;
  // Radix põe o portal como filho direto do body: um `div` com o overlay e o conteúdo, ou o embrulho do popper.
  const isPortal = node.matches(PORTAL_SELECTOR) || node.querySelector(PORTAL_SELECTOR) !== null;
  if (!isPortal) return;
  node.setAttribute("data-cn", "admin");
  node.setAttribute("data-cn-density", "compact");
  node.setAttribute("data-adx-portal", "");
}

export function useAdminPortals(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    Array.from(document.body.children).forEach(tagAdminPortal);
    const observer = new MutationObserver((records) => {
      for (const record of records) record.addedNodes.forEach((n) => { if (n instanceof Element) tagAdminPortal(n); });
    });
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, [enabled]);
}
