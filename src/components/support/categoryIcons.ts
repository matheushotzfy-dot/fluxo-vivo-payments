import { Blocks, MessageCircle, Package, Receipt, UserRound, Wallet } from 'lucide-react';
import type { ComponentType } from 'react';
import type { ChipTone } from '@/components/kit';
import type { CategoryId } from './supportModel';

export const CATEGORY_ICON: Record<CategoryId, ComponentType<{ className?: string }>> = {
  payouts: Wallet, sales: Receipt, products: Package, account: UserRound, integrations: Blocks, other: MessageCircle,
};

/** Cor da pastilha de cada assunto (a mesma na central, na lista e no popup). */
export const CATEGORY_TONE: Record<CategoryId, ChipTone> = {
  payouts: 'teal', sales: 'blue', products: 'amber', account: 'sky', integrations: 'navy', other: 'slate',
};
