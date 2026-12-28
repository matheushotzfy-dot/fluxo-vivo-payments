import {
  ArrowDownToLine, BookKey, ChartColumn, CodeXml, FileCheck2, FileText, Gauge, IdCard, Landmark, Layers, MapPin, Shield,
  ShieldAlert, ShieldCheck, StickyNote, TrendingUp, Undo2, Users, Webhook, Zap, type LucideIcon,
} from "lucide-react";
import type { OpIcon } from "./types";

/** Ícone de cada nome curto usado nos dados da operação (os dados não carregam componentes). */
export const OP_ICON: Record<OpIcon, LucideIcon> = {
  kyb: FileCheck2, layers: Layers, gauge: Gauge, webhook: Webhook, withdraw: ArrowDownToLine, med: ShieldAlert, trend: TrendingUp,
  pin: MapPin, landmark: Landmark, key: BookKey, zap: Zap, code: CodeXml, file: FileText, id: IdCard, users: Users,
  chart: ChartColumn, shield: ShieldCheck, note: StickyNote, refund: Undo2,
};
export const opIcon = (name: OpIcon): LucideIcon => OP_ICON[name] ?? Shield;
