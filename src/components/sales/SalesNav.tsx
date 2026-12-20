import type { CSSProperties } from "react";
import { Link2, Receipt, Scale } from "lucide-react";
import { PillNav } from "@/components/kit";
import "./vendas.css";

export type SalesScreen = "vendas" | "links" | "disputas";

const ITEMS = [
  { value: "vendas", label: <><span className="vd-lg-only">Todas as vendas</span><span className="vd-sm-only">Vendas</span></>, to: "/vendas", icon: <Receipt aria-hidden /> },
  { value: "links", label: <><span className="vd-lg-only">Links de pagamento</span><span className="vd-sm-only">Links</span></>, to: "/vendas/link-pagamento", icon: <Link2 aria-hidden /> },
  { value: "disputas", label: "Disputas", to: "/vendas/disputas", icon: <Scale aria-hidden /> },
];

/** As três telas da seção Vendas em pílulas no topo da página (guia, seção 5.2). */
export function SalesNav({ value, className, style }: { value: SalesScreen; className?: string; style?: CSSProperties }) {
  return (
    <div className={className ? `vd-nav ${className}` : "vd-nav"} style={style}>
      <PillNav label="Telas de Vendas" value={value} items={ITEMS} />
    </div>
  );
}
