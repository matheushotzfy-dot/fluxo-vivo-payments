import type { CSSProperties } from "react";
import { Copy, Link2, Pause, Pencil, Play, Plus, Trash2, CopyPlus } from "lucide-react";
import { Button, Card, EmptyState, Menu, MenuItem, MenuSeparator } from "@/components/kit";
import { couponState, type Coupon } from "./couponMeta";
import { CouponTicket } from "./CouponTicket";

export interface CouponsLedgerProps {
  coupons: Coupon[];
  productName: (id: string | null) => string;
  /** Link do checkout do produto (vazio se o produto não tem página pública). */
  productLink: (id: string | null) => string;
  /** Vendido com cada cupom (vendas pagas), quando a conta foi feita. */
  soldBy?: Record<string, number> | null;
  loading: boolean;
  /** Há cupons, mas a busca ou o filtro não achou nenhum. */
  filtering: boolean;
  busyId: string | null;
  onCreate: () => void;
  onEdit: (c: Coupon) => void;
  onDuplicate: (c: Coupon) => void;
  onToggle: (c: Coupon) => void;
  onDelete: (c: Coupon) => void;
  onCopyCode: (c: Coupon) => void;
  onCopyLink: (c: Coupon) => void;
  onClearFilters: () => void;
}

/** Cupons como tíquetes, dois por linha no computador e um no celular. */
export function CouponsLedger(p: CouponsLedgerProps) {
  const now = Date.now();

  if (p.loading && p.coupons.length === 0) {
    return (
      <ul className="mk-tk-grid" aria-busy="true" aria-label="Carregando cupons">
        {Array.from({ length: 4 }, (_, i) => <li key={i} className="mk-tk-skel cn-skel" />)}
      </ul>
    );
  }
  if (p.coupons.length === 0) {
    return (
      <Card>
        <EmptyState
          center
          title={p.filtering ? "Nenhum cupom encontrado" : "Crie seu primeiro cupom"}
          text={p.filtering ? "Nenhum cupom bate com a busca ou com o filtro escolhido." : "Dê um código de desconto para campanhas, parcerias ou clientes que pediram uma condição melhor. O cliente digita no checkout."}
          actions={p.filtering
            ? <Button onClick={p.onClearFilters}>Limpar filtros</Button>
            : <Button variant="primary" icon={<Plus aria-hidden />} onClick={p.onCreate}>Novo cupom</Button>}
        />
      </Card>
    );
  }

  return (
    <ul className="mk-tk-grid" aria-label="Cupons">
      {p.coupons.map((c, i) => {
        const st = couponState(c, now);
        const hasLink = !!c.product_id && !!p.productLink(c.product_id);
        return (
          <li key={c.id} className="cn-rise" style={{ "--d": Math.min(i, 8) } as CSSProperties}>
            <CouponTicket
              coupon={c} state={st} now={now} busy={p.busyId === c.id}
              productName={p.productName(c.product_id)}
              sold={p.soldBy ? p.soldBy[c.id] ?? 0 : null}
              onCopyCode={() => p.onCopyCode(c)}
              menu={<RowMenu c={c} st={st} hasLink={hasLink} {...p} />}
            />
          </li>
        );
      })}
    </ul>
  );
}

function RowMenu({ c, st, hasLink, busyId, onEdit, onDuplicate, onToggle, onDelete, onCopyCode, onCopyLink }: { c: Coupon; st: ReturnType<typeof couponState>; hasLink: boolean } & CouponsLedgerProps) {
  const paused = !c.is_active;
  return (
    <Menu label={`Ações do cupom ${c.code}`}>
      <MenuItem icon={<Pencil aria-hidden />} onSelect={() => onEdit(c)} disabled={busyId === c.id}>Editar cupom</MenuItem>
      <MenuItem icon={<Copy aria-hidden />} onSelect={() => onCopyCode(c)}>Copiar o código</MenuItem>
      {hasLink && <MenuItem icon={<Link2 aria-hidden />} onSelect={() => onCopyLink(c)}>Copiar link com desconto</MenuItem>}
      <MenuItem icon={<CopyPlus aria-hidden />} onSelect={() => onDuplicate(c)}>Duplicar</MenuItem>
      {st !== "expired" && st !== "exhausted" && st !== "held" && (
        <MenuItem icon={paused ? <Play aria-hidden /> : <Pause aria-hidden />} onSelect={() => onToggle(c)} disabled={busyId === c.id}>{paused ? "Reativar" : "Pausar"}</MenuItem>
      )}
      <MenuSeparator />
      <MenuItem icon={<Trash2 aria-hidden />} tone="danger" onSelect={() => onDelete(c)}>Excluir</MenuItem>
    </Menu>
  );
}
