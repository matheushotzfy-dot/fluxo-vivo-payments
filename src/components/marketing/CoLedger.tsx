import { useState } from "react";
import { Check, Copy, LogOut, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { Avatar, Button, Menu, MenuItem, MenuSeparator, Pagination, StatusTag, formatBRL } from "@/components/kit";
import { STATE_META, coState, type CoDirection, type CoProduction } from "./coproMeta";
import { Thumb, toTone } from "./Thumb";

export interface CoRow {
  cp: CoProduction;
  dir: CoDirection;
  productName: string;
  productImage: string | null;
  productPrice: number;
  partner: string;
  /** Sua parte, em %, do valor líquido de cada venda. */
  mine: number;
}

export interface CoLedgerProps {
  rows: CoRow[];
  busyId: string | null;
  onAccept: (r: CoRow) => void;
  onReject: (r: CoRow) => void;
  onEdit: (r: CoRow) => void;
  onCancel: (r: CoRow) => void;
  onReinvite: (r: CoRow) => void;
  onLeave: (r: CoRow) => void;
  onCopyEmail: (r: CoRow) => void;
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).replace(/\./g, "");

const PAGE = 8;

/** Parcerias numa lista: parceiro, produto, a divisão numa barra Você/Parceiro, situação e ações escritas. */
export function CoLedger(p: CoLedgerProps) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(p.rows.length / PAGE));
  const current = Math.min(page, pages);
  const shown = p.rows.slice((current - 1) * PAGE, current * PAGE);

  return (
    <>
      <ul className="mk-co" aria-label="Coproduções">
        {shown.map((r) => {
          const st = coState(r.cp);
          const meta = STATE_META[st];
          const busy = p.busyId === r.cp.id;
          const answer = r.dir === "received" && r.cp.status === "pending";
          const hasMenu = !answer && !(r.dir === "received" && r.cp.status === "rejected");
          const partnerPct = 100 - r.mine;
          return (
            <li key={r.cp.id} className="mk-co-row" data-busy={busy || undefined} data-state={st}>
              <div className="mk-co-who">
                <Avatar name={r.partner} shape="soft" />
                <span className="min-w-0">
                  <b>{r.partner}</b>
                  <small>{r.dir === "sent" ? `Você convidou em ${dayLabel(r.cp.created_at)}` : `Convite para ${r.cp.co_producer_email}, ${dayLabel(r.cp.created_at)}`}</small>
                </span>
              </div>

              <div className="mk-co-prod">
                <Thumb src={r.productImage} name={r.productName} size="sm" />
                <span className="min-w-0">
                  <b>{r.productName}</b>
                  <small className="cn-num">{r.productPrice > 0 ? formatBRL(r.productPrice) : "Preço indisponível"}</small>
                </span>
              </div>

              <div className="mk-co-split" aria-label={`Você fica com ${r.mine}% e o parceiro com ${partnerPct}%`}>
                <span className="mk-co-split-n"><b>{r.mine}%</b> para você</span>
                <span className="mk-co-split-bar" aria-hidden><i style={{ width: `${r.mine}%` }} /></span>
              </div>

              <div className="mk-co-st">
                <StatusTag tone={toTone(meta.tone)} size="sm" live={st === "pending"}>{meta.label}</StatusTag>
                {st === "unlinked" && <small>A divisão começa quando a conta do parceiro for vinculada.</small>}
              </div>

              <div className="mk-co-act">
                {answer ? (
                  <>
                    <Button size="sm" variant="ghost" icon={<X aria-hidden />} disabled={busy} onClick={() => p.onReject(r)}>Recusar</Button>
                    <Button size="sm" variant="primary" icon={<Check aria-hidden />} busy={busy} onClick={() => p.onAccept(r)}>Aceitar</Button>
                  </>
                ) : hasMenu ? (
                  <>
                    {r.dir === "sent" && r.cp.status === "pending" && <Button size="sm" variant="soft" disabled={busy} onClick={() => p.onEdit(r)}>Alterar divisão</Button>}
                    {r.dir === "sent" && r.cp.status === "rejected" && <Button size="sm" variant="soft" disabled={busy} onClick={() => p.onReinvite(r)}>Convidar de novo</Button>}
                    <RowMenu r={r} {...p} />
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {p.rows.length > PAGE && <Pagination page={current} pageSize={PAGE} total={p.rows.length} noun="parcerias" onPageChange={setPage} />}
    </>
  );
}

function RowMenu({ r, onEdit, onCancel, onReinvite, onLeave, onCopyEmail }: { r: CoRow } & CoLedgerProps) {
  const sent = r.dir === "sent";
  const status = r.cp.status;
  return (
    <Menu label={`Ações da coprodução com ${r.partner}`}>
      {sent && status === "pending" && <MenuItem icon={<Pencil aria-hidden />} onSelect={() => onEdit(r)}>Alterar divisão</MenuItem>}
      {sent && status === "rejected" && <MenuItem icon={<RotateCcw aria-hidden />} onSelect={() => onReinvite(r)}>Convidar de novo</MenuItem>}
      {sent && <MenuItem icon={<Copy aria-hidden />} onSelect={() => onCopyEmail(r)}>Copiar e-mail do parceiro</MenuItem>}
      {sent && <MenuSeparator />}
      {sent && <MenuItem icon={<Trash2 aria-hidden />} tone="danger" onSelect={() => onCancel(r)}>{status === "accepted" ? "Encerrar parceria" : status === "pending" ? "Cancelar convite" : "Remover da lista"}</MenuItem>}
      {!sent && status === "accepted" && <MenuItem icon={<LogOut aria-hidden />} tone="danger" onSelect={() => onLeave(r)}>Sair da parceria</MenuItem>}
    </Menu>
  );
}
