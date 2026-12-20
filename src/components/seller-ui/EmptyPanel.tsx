import type { ReactNode } from "react";
import { EmptyState } from "@/components/kit";
import { useScopeAttrs } from "./scope";

/**
 * Estado vazio (`EmptyState` do kit, centrado): o losango da marca com um módulo faltando, o que falta e o
 * próximo passo. `icon` ficou por compatibilidade; o desenho é sempre o da marca.
 */
export function EmptyPanel({ title, text, action }: { icon?: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div {...useScopeAttrs()} className="sui-scope">
      <EmptyState center title={title} text={text} actions={action} className="py-12" />
    </div>
  );
}
