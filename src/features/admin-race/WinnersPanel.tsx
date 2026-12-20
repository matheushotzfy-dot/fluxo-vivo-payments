import { Copy } from "lucide-react";
import { copyText } from "@/components/seller-ui/copy";
import { Avatar, Button, EmptyState, StatusTag } from "@/components/kit";
import { Note } from "./ChoiceCards";
import { brl2, phaseOf, prizeHolders, prizeLabel, shortDate, winnersText, type RaceDetail } from "./raceModel";

const SHOWN = 8;

/** Quem leva cada prêmio pelo ranking de agora, com e-mail para entrar em contato e aviso de quem não tem conta. */
export function WinnersPanel({ detail }: { detail: RaceDetail }) {
  const { race, prizes, board } = detail;
  const rows = prizeHolders(prizes, board);
  const ended = phaseOf(race) === "ended";
  const orphan = rows.filter((r) => r.holders.some((h) => !h.has_account));

  if (prizes.length === 0) return <EmptyState title="Nenhum prêmio cadastrado" text="Crie os prêmios na aba Prêmios para ver quem leva cada um." />;

  return (
    <div className="rc-sec">
      <div className="rc-sec-head">
        <p className="cn-small cn-muted">
          {ended ? `Resultado final: a corrida terminou em ${shortDate(race.ends_at)}.` : `Resultado parcial, pelo ranking de agora. A corrida vai até ${shortDate(race.ends_at)}.`}
        </p>
        <Button size="sm" variant="soft" icon={<Copy />} onClick={() => void copyText(winnersText(race.title, rows), "Lista copiada.")}>Copiar lista</Button>
      </div>

      {orphan.length > 0 && (
        <Note>
          {orphan.length === 1 ? "Um prêmio está" : `${orphan.length} prêmios estão`} com alguém sem conta na plataforma: não existe e-mail nem endereço para entregar.
          Ajuste o ranking em “Valores fixos” antes de encerrar.
        </Note>
      )}

      <ul className="rc-wins" aria-label="Quem leva cada prêmio">
        {rows.map(({ prize, holders }) => (
          <li key={prize.id} className="rc-win">
            <p className="rc-prize-title"><b>{prize.title}</b><StatusTag tone={prize.kind === "place" ? "info" : "ok"} size="sm">{prizeLabel(prize)}</StatusTag></p>
            {holders.length === 0 ? (
              <p className="rc-quiet">{prize.kind === "place" ? "Ninguém nesta posição ainda." : "Ninguém bateu a meta ainda."}</p>
            ) : (
              <ul className="rc-win-list">
                {holders.slice(0, SHOWN).map((h) => (
                  <li key={`${h.rank}-${h.seller_id ?? h.name}`} data-ghost={!h.has_account || undefined}>
                    <span className="rc-pos">{h.rank}º</span>
                    <Avatar name={h.name} shape="soft" size="sm" />
                    <div className="rc-who">
                      <p><b>{h.name}</b>{!h.has_account && <StatusTag tone="warn" size="sm">Sem conta, ninguém para receber</StatusTag>}</p>
                      {h.email && <small>{h.email}</small>}
                    </div>
                    <b className="rc-win-amt cn-num">{brl2(h.revenue_cents)}</b>
                  </li>
                ))}
                {holders.length > SHOWN && <li className="rc-win-more">e mais {(holders.length - SHOWN).toLocaleString("pt-BR")}. A lista copiada traz todos.</li>}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
