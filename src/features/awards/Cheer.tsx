import { X } from "lucide-react";
import { Button, IconButton } from "@/components/kit";
import type { AwardItem } from "./awards-data";
import { PieceArt } from "./PieceArt";

/**
 * Comemoração discreta das peças liberadas desde a última visita: a arte entra com um brilho que corre uma vez
 * (nada com "menos movimento") e o aviso some quando a pessoa abre a peça ou dispensa.
 */
export function Cheer({ pieces, onOpen, onDismiss }: { pieces: AwardItem[]; onOpen: () => void; onDismiss: () => void }) {
  if (pieces.length === 0) return null;
  const first = pieces[0];
  return (
    <section className="aw-cheer" role="status" aria-label="Peça liberada">
      <span className="aw-cheer-art" aria-hidden>
        <span className="aw-cheer-rays" />
        <PieceArt award={first} alt="" />
      </span>
      <div className="aw-cheer-text">
        <p className="aw-cheer-k">{pieces.length === 1 ? "Peça liberada desde a sua última visita" : `${pieces.length} peças liberadas desde a sua última visita`}</p>
        <p className="aw-cheer-t">{pieces.map((p) => p.title).join(", ")}</p>
      </div>
      <div className="aw-cheer-end">
        <Button variant="soft" size="sm" onClick={onOpen}>Ver a peça</Button>
        <IconButton label="Dispensar aviso" size="sm" variant="ghost" onClick={onDismiss}><X aria-hidden /></IconButton>
      </div>
    </section>
  );
}
