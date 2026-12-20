import { Copy, Pause, Pencil, Play, Repeat2, ShieldOff, Trash2 } from "lucide-react";
import { Button, Menu, MenuItem, MenuSeparator, Notice } from "@/components/kit";
import { StatusPill } from "@/components/seller-ui/tx";
import { KeyRing } from "./KeyRing";
import { KEY_STATE, ago, dateShort, daysUntil, keyAttention, keyState, shortKey, type ApiKeyRow, type KeyState } from "./intMeta";

export interface KeyListProps {
  keys: ApiKeyRow[];
  busyId: string | null;
  /** Chave que acabou de ser substituída: a linha pergunta se já pode revogar. */
  swapId: string | null;
  onCopy: (k: ApiKeyRow) => void;
  onRename: (k: ApiKeyRow) => void;
  onSwap: (k: ApiKeyRow) => void;
  onToggle: (k: ApiKeyRow) => void;
  onRevoke: (k: ApiKeyRow) => void;
  onDelete: (k: ApiKeyRow) => void;
  onDismissSwap: () => void;
}

/** "há 8 h" durante a primeira semana; depois a data curta. */
function lastUsedText(iso: string | null): string {
  if (!iso) return "Nunca usada";
  return Date.now() - new Date(iso).getTime() < 8 * 86_400_000 ? ago(iso) : dateShort(iso);
}

function validity(k: ApiKeyRow, st: KeyState): { text: string; warn: boolean } {
  if (st === "revoked") return { text: k.revoked_at ? `Revogada em ${dateShort(k.revoked_at)}` : "Revogada", warn: false };
  if (!k.expires_at) return { text: "Sem validade", warn: false };
  const d = daysUntil(k.expires_at);
  if (d <= 0) return { text: `Expirou em ${dateShort(k.expires_at)}`, warn: true };
  if (st === "active" && d <= 14) return { text: `Vence em ${d} ${d === 1 ? "dia" : "dias"}`, warn: true };
  return { text: `Até ${dateShort(k.expires_at)}`, warn: false };
}

export function KeyList(p: KeyListProps) {
  return (
    <ul className="ky-list" aria-label="Chaves de API">
      {p.keys.map((k) => <KeyCard key={k.id} k={k} {...p} />)}
    </ul>
  );
}

function KeyCard({ k, ...p }: { k: ApiKeyRow } & KeyListProps) {
  const st = keyState(k);
  const meta = KEY_STATE[st];
  const val = validity(k, st);
  const attention = keyAttention(k);
  const swapping = p.swapId === k.id && st !== "revoked";

  return (
    <li className="ky-card" data-state={st} data-busy={p.busyId === k.id || undefined}>
      <div className="ky-main">
        <KeyRing k={k} state={st} />

        <div className="ky-id">
          <div className="ky-title">
            <h3>{k.name}</h3>
            <StatusPill label={meta.label} tone={meta.tone} />
          </div>
          <p className="ky-created">Criada em {dateShort(k.created_at)}</p>
          <div className="ky-keys">
            <button type="button" onClick={() => p.onCopy(k)} className="ky-pk" aria-label={`Copiar a chave pública de ${k.name}`}>
              <span>{shortKey(k.public_key)}</span>
              <Copy aria-hidden />
            </button>
            <span className="ky-sk" title="Só o começo da chave secreta. Ela inteira aparece uma vez, na criação.">{k.secret_key_prefix}••••••</span>
          </div>
        </div>

        <dl className="ky-facts">
          <div>
            <dt>Último uso</dt>
            <dd>{lastUsedText(k.last_used_at)}</dd>
          </div>
          <div>
            <dt>Validade</dt>
            <dd data-warn={val.warn || undefined}>{val.text}</dd>
          </div>
        </dl>

        <div className="ky-menu"><RowMenu k={k} st={st} {...p} /></div>
      </div>

      {swapping ? (
        <div className="ky-foot">
          <Notice tone="info" actions={<><Button size="sm" variant="ghost" onClick={p.onDismissSwap}>Depois</Button><Button size="sm" variant="danger" onClick={() => p.onRevoke(k)}>Revogar esta</Button></>}>
            A chave nova já existe. Troque no seu sistema e depois revogue esta, para fechar a troca.
          </Notice>
        </div>
      ) : attention && (
        <div className="ky-foot">
          <Notice tone={attention === "expired" ? "bad" : "warn"} actions={<Button size="sm" icon={<Repeat2 aria-hidden />} onClick={() => p.onSwap(k)}>Trocar chave</Button>}>
            {attention === "expired" ? "Esta chave não autentica mais. Crie uma nova e troque no seu sistema." : "Esta chave vence logo. Crie a nova antes, para o seu sistema não ficar sem chave."}
          </Notice>
        </div>
      )}
    </li>
  );
}

function RowMenu({ k, st, busyId, onCopy, onRename, onSwap, onToggle, onRevoke, onDelete }: { k: ApiKeyRow; st: KeyState } & KeyListProps) {
  const canToggle = st === "active" || st === "paused";
  return (
    <Menu label={`Ações da chave ${k.name}`}>
      <MenuItem icon={<Copy />} onSelect={() => onCopy(k)}>Copiar chave pública</MenuItem>
      <MenuItem icon={<Pencil />} onSelect={() => onRename(k)}>Renomear</MenuItem>
      {st !== "revoked" && <MenuItem icon={<Repeat2 />} onSelect={() => onSwap(k)}>Trocar por uma nova</MenuItem>}
      {canToggle && <MenuItem icon={st === "paused" ? <Play /> : <Pause />} disabled={busyId === k.id} onSelect={() => onToggle(k)}>{st === "paused" ? "Reativar chave" : "Pausar chave"}</MenuItem>}
      <MenuSeparator />
      {st !== "revoked" && <MenuItem icon={<ShieldOff />} tone="danger" onSelect={() => onRevoke(k)}>Revogar para sempre</MenuItem>}
      <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => onDelete(k)}>Excluir da lista</MenuItem>
    </Menu>
  );
}
