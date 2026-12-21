import { ArrowDownLeft, ArrowUpRight, Blocks, Building2, Landmark, MessageCircle, Package, Receipt, ShieldAlert } from 'lucide-react';
import type { ComponentType } from 'react';
import type { ChipTone } from '@/components/kit';
import type { CategoryId } from './supportModel';

export const CATEGORY_ICON: Record<CategoryId, ComponentType<{ className?: string }>> = {
  pix_in: ArrowDownLeft, pix_out: ArrowUpRight, med: ShieldAlert, payouts: Landmark, sales: Receipt, products: Package,
  account: Building2, integrations: Blocks, other: MessageCircle,
};

/** Cor da pastilha de cada assunto (a mesma na central, na lista e no popup). */
export const CATEGORY_TONE: Record<CategoryId, ChipTone> = {
  pix_in: 'teal', pix_out: 'blue', med: 'coral', payouts: 'amber', sales: 'blue', products: 'amber', account: 'sky', integrations: 'navy', other: 'slate',
};
