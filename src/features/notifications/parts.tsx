import {
  AlertTriangle, ArrowDownToLine, CheckCircle2, CircleDollarSign, Gift, GraduationCap, Info, Megaphone, OctagonAlert, Package,
  QrCode, Repeat, ShieldAlert, ShieldCheck, ShieldX, TicketPercent, UserRound, Users, type LucideIcon,
} from "lucide-react";
import { IconChip, type ChipTone } from "@/components/kit";
import type { NoticeIcon, NoticeTone } from "./noticeModel";

const ICONS: Record<NoticeIcon | "pix", LucideIcon> = {
  sale: CircleDollarSign, pix: QrCode, withdrawal: ArrowDownToLine, "dispute-open": ShieldAlert, "dispute-won": ShieldCheck, "dispute-lost": ShieldX,
  megaphone: Megaphone, warning: AlertTriangle, alert: OctagonAlert, success: CheckCircle2, product: Package, course: GraduationCap,
  coupon: TicketPercent, affiliate: Users, subscription: Repeat, referral: Gift, account: UserRound, info: Info,
};

/** Tom do aviso → pastilha do kit (nunca cinza). Turquesa, âmbar e coral só como estado. */
export const CHIP_TONE: Record<NoticeTone, ChipTone> = {
  brand: "blue", success: "teal", warning: "amber", danger: "coral", info: "sky", neutral: "navy",
};

/** Tom do aviso → tom de estado do kit (`data-tone` de faixa, etiqueta e texto). */
export const STATE_TONE: Record<NoticeTone, "info" | "ok" | "warn" | "bad"> = {
  brand: "info", success: "ok", warning: "warn", danger: "bad", info: "info", neutral: "info",
};

export function NoticeGlyph({ icon, tone, size = "md", className }: { icon: NoticeIcon | "pix"; tone: NoticeTone; size?: "sm" | "md" | "lg"; className?: string }) {
  const Glyph = ICONS[icon] ?? Info;
  return (
    <IconChip tone={CHIP_TONE[tone]} size={size} round className={className}>
      <Glyph aria-hidden strokeWidth={2} />
    </IconChip>
  );
}
