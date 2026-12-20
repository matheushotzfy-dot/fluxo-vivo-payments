import { Award, Crown, Flame, Gem, Sparkles, Star, Trophy, type LucideIcon } from "lucide-react";
import braceletCard from "@/assets/awards/coinpag-bracelet-10k.webp";
import plaque100k from "@/assets/awards/coinpag-plaque-100k.webp";
import plaque250k from "@/assets/awards/coinpag-plaque-250k.webp";
import plaque500k from "@/assets/awards/coinpag-plaque-500k.webp";
import plaque1m from "@/assets/awards/coinpag-plaque-1m.webp";
import plaque5m from "@/assets/awards/coinpag-plaque-5m.webp";
import plaque10m from "@/assets/awards/coinpag-plaque-10m.webp";

/**
 * Todas as imagens das peças usam a mesma tela, com o piso na mesma linha. Os arquivos têm o dobro (1562 x 1424)
 * para telas de alta densidade; 781 x 712 é a medida de desenho (proporção e coordenadas da placa-reserva).
 */
export const ART_W = 781;
export const ART_H = 712;

export interface AwardItem {
  id: string;
  value: number;
  label: string;
  tier: string;
  roman: string;
  title: string;
  description: string;
  /** null quando a peça foi criada no admin sem imagem: a tela desenha uma placa no lugar. */
  image: string | null;
  /** Imagem enviada pelo admin (não é a arte que acompanha o app). */
  custom: boolean;
  /** Cor da luz do palco para a peça, como "H S% L%". */
  glow: string;
  rewards: string[];
  phrase: string;
  reference: string;
  icon: LucideIcon;
}

export const BRAND_GLOW = "222 92% 62%";
const GLOW: Record<string, string> = {
  "100k": "28 70% 56%",
  "250k": "230 20% 80%",
  "5m": "220 24% 88%",
  "10m": "42 94% 58%",
};
export const glowFor = (id: string) => GLOW[id] ?? BRAND_GLOW;

type Base = Omit<AwardItem, "glow" | "custom">;

const BASE: Base[] = [
  { id: "10k", roman: "I", value: 10_000, label: "R$ 10K", tier: "Iniciante", title: "Kit Pulseiras CoinPag", description: "Duas pulseiras, uma preta e uma azul, com fecho metálico gravado, entregues em estojo.", image: braceletCard, rewards: ["Pulseira preta", "Pulseira azul"], phrase: "Toda operação grande começou na primeira venda.", reference: "CPG-001", icon: Flame },
  { id: "100k", roman: "II", value: 100_000, label: "R$ 100K", tier: "Bronze", title: "Placa 100 MIL", description: "Vidro grafite com moldura em bronze e o símbolo CoinPag aceso em azul.", image: plaque100k, rewards: ["Placa 100 MIL emoldurada"], phrase: "O primeiro marco prova que o sistema funciona.", reference: "CPG-100", icon: Award },
  { id: "250k", roman: "III", value: 250_000, label: "R$ 250K", tier: "Prata", title: "Placa 250 MIL", description: "Moldura em aço polido e o símbolo retroiluminado em azul.", image: plaque250k, rewards: ["Placa 250 MIL iluminada"], phrase: "Constância pesa mais que sorte.", reference: "CPG-250", icon: Star },
  { id: "500k", roman: "IV", value: 500_000, label: "R$ 500K", tier: "Elite", title: "Placa 500 MIL", description: "Obsidiana com um anel de luz azul em volta do símbolo.", image: plaque500k, rewards: ["Placa 500 MIL", "Acesso ao grupo VIP"], phrase: "Meio milhão não acontece por acaso.", reference: "CPG-500", icon: Crown },
  { id: "1m", roman: "V", value: 1_000_000, label: "R$ 1M", tier: "Milionário", title: "Placa 1 MILHÃO", description: "Cristal de safira lapidado, com o símbolo em relevo iluminado por dentro.", image: plaque1m, rewards: ["Placa 1 MILHÃO", "CoinPag Inner Circle"], phrase: "O primeiro milhão muda o jogo.", reference: "CPG-1MM", icon: Gem },
  { id: "5m", roman: "VI", value: 5_000_000, label: "R$ 5M", tier: "Platina", title: "Placa 5 MILHÕES", description: "Moldura em platina polida sobre vidro preto.", image: plaque5m, rewards: ["Placa em platina", "Encontro privado"], phrase: "Elite não é título. É hábito.", reference: "CPG-5MM", icon: Sparkles },
  { id: "10m", roman: "VII", value: 10_000_000, label: "R$ 10M", tier: "Lenda", title: "Placa 10 MILHÕES", description: "Peça em ouro 24K com filetes dourados, registrada no Hall of Fame CoinPag.", image: plaque10m, rewards: ["Placa em ouro 24K", "Hall of Fame", "Premiação exclusiva"], phrase: "Lendas não morrem. Faturam.", reference: "CPG-10M", icon: Trophy },
];

export const AWARDS: AwardItem[] = BASE.map((a) => ({ ...a, custom: false, glow: glowFor(a.id) }));

export const formatMoney = (value: number) => new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL", maximumFractionDigits: 0,
}).format(value);
