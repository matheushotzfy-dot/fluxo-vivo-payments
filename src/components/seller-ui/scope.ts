/**
 * Escopo do desenho novo para as peças comuns do seller.
 *
 * As peças de `seller-ui` são usadas por telas que ainda estão na casca antiga (sem `<CnRoot>`), então
 * cada uma leva o próprio `data-cn` (aninhar com o da casca nova é inofensivo). Os popups e menus que as
 * telas abrem com o `DialogContent`/`DropdownMenuContent` do shadcn ficam em portal, fora de qualquer escopo:
 * `useAdoptScope` põe os atributos do escopo no popup (e no véu) a partir de uma peça de dentro dele
 * (`DialogHead`, `DialogBody`, `DialogFoot`, `SellerMenuItem`), antes da pintura. O React não mexe em
 * atributos que ele não escreveu, então eles ficam até o popup fechar.
 *
 * O CSS (`seller-ui.css`) traz as peças e a ponte das classes antigas mais usadas pelas telas
 * (`vp-cta`, `vp-ghost`, `vp-field`, `vp-sheet`…), redesenhadas dentro de `[data-cn]`.
 */
import { useLayoutEffect, type RefObject } from "react";
import { useCnAttrs } from "@/components/kit";
import "./seller-ui.css";

export const useScopeAttrs = useCnAttrs;

/**
 * Põe o escopo `data-cn` no ancestral mais próximo que casa com `selector` (o popup) e marca o véu
 * (irmão anterior com `data-state`) com `data-sui-veil`. Sem ancestral (peça fora de popup), não faz nada.
 */
export function useAdoptScope(ref: RefObject<HTMLElement>, selector: string, size?: string) {
  const attrs = useCnAttrs();
  const area = attrs["data-cn"];
  const theme = attrs["data-cn-theme"];
  const density = attrs["data-cn-density"];
  useLayoutEffect(() => {
    const box = ref.current?.closest<HTMLElement>(selector);
    if (!box) return;
    box.setAttribute("data-cn", area);
    if (theme) box.setAttribute("data-cn-theme", theme);
    if (density) box.setAttribute("data-cn-density", density);
    if (size && !box.hasAttribute("data-sui-size")) box.setAttribute("data-sui-size", size);
    const veil = box.previousElementSibling as HTMLElement | null;
    if (veil && veil.hasAttribute("data-state") && !veil.getAttribute("role")) {
      veil.setAttribute("data-cn", area);
      veil.setAttribute("data-sui-veil", "");
    }
  }, [ref, selector, size, area, theme, density]);
}
