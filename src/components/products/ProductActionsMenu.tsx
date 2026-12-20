import { useState, type ReactNode } from "react";
import { CheckCircle2, Copy, Crosshair, ExternalLink, Files, GraduationCap, MoreHorizontal, Palette, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Dialog, IconButton, Menu, MenuItem, MenuSeparator, Money, StatusTag } from "@/components/kit";
import { useIsMobile } from "@/hooks/use-mobile";
import type { Product } from "./productPresentation";
import { STATUS_META, getEffectiveStatus, isCheckoutLive } from "./productPresentation";
import { ProductThumb, statusTone } from "./ProductCover";

export type ProductMenuHandlers = {
  onCopyLink: (product: Product) => void;
  onOpenCheckout: (product: Product) => void;
  onOpenPixels: (product: Product) => void;
  onEditProduct: (product: Product) => void;
  onOpenMembers: (product: Product) => void;
  onDeleteProduct: (product: Product) => void;
  onDuplicateProduct: (product: Product) => void;
  onToggleStatus: (product: Product) => void;
};

type ProductActionsMenuProps = ProductMenuHandlers & {
  copied: boolean;
  product: Product;
};

/** Pausar só existe para produto no ar; reativar, só para o que o próprio vendedor pausou. Rascunho e produto em revisão não têm o que ligar. */
export function toggleAction(product: Product): "pause" | "resume" | null {
  if (product.status === "active") return "pause";
  if (product.status === "inactive") return "resume";
  return null;
}

type Action = { key: string; icon: ReactNode; label: string; run: () => void; tone?: "danger"; keepOpen?: boolean };

/**
 * Menu ⋯ do produto: de qual produto é, o link de venda em cima e as ações por assunto; excluir por último, em coral.
 * No computador é o `Menu` do kit; no celular (menu longo) vira a folha de baixo do `Dialog` do kit.
 */
export function ProductActionsMenu({
  copied, product, onCopyLink, onDeleteProduct, onEditProduct, onOpenCheckout, onOpenMembers, onOpenPixels, onDuplicateProduct, onToggleStatus,
}: ProductActionsMenuProps) {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const [sheet, setSheet] = useState(false);
  const status = getEffectiveStatus(product);
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  const live = isCheckoutLive(product);
  const toggle = toggleAction(product);

  const head = (
    <div className="pr-menu-head">
      <ProductThumb product={product} size={46} />
      <div className="min-w-0 flex-1">
        <p className="pr-menu-name">{product.name || "Sem nome"}</p>
        <p className="pr-menu-sub"><Money value={Number(product.price)} /><StatusTag size="sm" tone={statusTone(meta.tone)}>{meta.label}</StatusTag></p>
      </div>
    </div>
  );
  const note = (
    <p className="pr-menu-note">
      {status === "pending_review" ? "Em análise pela equipe. O link de venda abre quando o produto for aprovado."
        : status === "inactive" ? "Vendas pausadas: o link de venda está fora do ar."
        : "Rascunho: termine o cadastro para ter o link de venda."}
    </p>
  );
  const groups: Action[][] = [
    [
      { key: "edit", icon: <Pencil aria-hidden />, label: "Editar produto", run: () => onEditProduct(product) },
      { key: "builder", icon: <Palette aria-hidden />, label: "Personalizar checkout", run: () => navigate(`/vendas/produtos/${product.id}/checkout-builder`, { state: { product } }) },
      { key: "members", icon: <GraduationCap aria-hidden />, label: "Área de membros", run: () => onOpenMembers(product) },
      { key: "pixels", icon: <Crosshair aria-hidden />, label: "Pixels e rastreamento", run: () => onOpenPixels(product) },
    ],
    [
      { key: "dup", icon: <Files aria-hidden />, label: "Duplicar", run: () => onDuplicateProduct(product) },
      ...(toggle ? [{ key: "toggle", icon: toggle === "pause" ? <Pause aria-hidden /> : <Play aria-hidden />, label: toggle === "pause" ? "Pausar vendas" : "Reativar vendas", run: () => onToggleStatus(product) }] : []),
    ],
    [{ key: "delete", icon: <Trash2 aria-hidden />, label: "Excluir produto", run: () => onDeleteProduct(product), tone: "danger" as const }],
  ];

  if (mobile) {
    const pick = (run: () => void) => { setSheet(false); run(); };
    return (
      <>
        <IconButton label="Mais ações do produto" size="sm" variant="outline" onClick={() => setSheet(true)}><MoreHorizontal aria-hidden /></IconButton>
        <Dialog open={sheet} onOpenChange={setSheet} title="Ações do produto" size="sm" className="pr-sheet">
          {head}
          {live ? (
            <div className="pr-menu-tiles">
              <button type="button" className="pr-sheet-tile" onClick={() => onCopyLink(product)}>{copied ? <CheckCircle2 aria-hidden /> : <Copy aria-hidden />}{copied ? "Link copiado" : "Copiar link"}</button>
              <button type="button" className="pr-sheet-tile" onClick={() => pick(() => onOpenCheckout(product))}><ExternalLink aria-hidden />Abrir checkout</button>
            </div>
          ) : note}
          {groups.map((group, i) => (
            <ul key={i} className="pr-sheet-group">
              {group.map((a) => (
                <li key={a.key}><button type="button" className="pr-sheet-item" data-tone={a.tone} onClick={() => pick(a.run)}>{a.icon}<span>{a.label}</span></button></li>
              ))}
            </ul>
          ))}
        </Dialog>
      </>
    );
  }

  return (
    <Menu label="Mais ações do produto" className="pr-menu">
      {/* De qual produto é o menu, e em que situação ele está. */}
      {head}
      {/* O link de venda é o que mais se usa: fica em cima, em dois botões. Sem link no ar, o menu diz por quê. */}
      {live ? (
        <div className="pr-menu-tiles">
          <MenuItem className="pr-menu-tile" icon={copied ? <CheckCircle2 aria-hidden /> : <Copy aria-hidden />} onSelect={(e) => { e.preventDefault(); onCopyLink(product); }}>
            {copied ? "Link copiado" : "Copiar link"}
          </MenuItem>
          <MenuItem className="pr-menu-tile" icon={<ExternalLink aria-hidden />} onSelect={() => onOpenCheckout(product)}>Abrir checkout</MenuItem>
        </div>
      ) : note}
      {groups.map((group, i) => (
        <div key={i}>
          <MenuSeparator />
          {group.map((a) => <MenuItem key={a.key} icon={a.icon} tone={a.tone} onSelect={a.run}>{a.label}</MenuItem>)}
        </div>
      ))}
    </Menu>
  );
}
