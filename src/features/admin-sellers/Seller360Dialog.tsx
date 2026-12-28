import { lazy, Suspense } from "react";
import { Dialog, SkeletonRows } from "@/components/kit";

const Seller360Panel = lazy(() => import("@/features/admin-finance/Seller360Panel").then((m) => ({ default: m.Seller360Panel })));

/** Visão 360 de um seller num popup do kit (Top Sellers e Inativos). A ficha completa, com ações, fica em Sellers. */
export function Seller360Dialog({ seller, onClose }: { seller: { id: string; name: string } | null; onClose: () => void }) {
  return (
    <Dialog open={!!seller} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" className="sx-360-dialog"
      title={seller ? `Visão 360 de ${seller.name}` : "Visão 360"}
      description="Saldo, vendas, disputas e saques desta conta. Ações e ajustes ficam na ficha completa, em Gateways.">
      {seller && <Suspense fallback={<SkeletonRows rows={6} />}><Seller360Panel userId={seller.id} /></Suspense>}
    </Dialog>
  );
}
