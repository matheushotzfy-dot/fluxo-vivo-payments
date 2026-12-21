import { CalendarClock, Copy, KeyRound, Pause, Pencil, Play, Repeat2, ShieldOff, Trash2 } from "lucide-react";
import { Bar, Button, LabelTag, Menu, MenuItem, MenuSeparator, Note, StatusChip, TileIcon, type SubTone } from "@/components/kit";
import { Mono } from "./devParts";
import { KEY_STATE, ago, dateShort, daysUntil, keyAttention, keyLife, keyState, type ApiKeyRow, type KeyState } from "./intMeta";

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

const TONE: Record<KeyState, SubTone> = { active: "ok", paused: "neutral", expired: "bad", revoked: "neutral" };

/** "há 8 h" durante a primeira semana; depois a data curta. */
function lastUsedText(iso: string | null): string {
  if (!iso) return "Nunca usada";
  return Date.now() - new Date(iso).getTime() < 8 * 86_400_000 ? ago(iso) : dateShort(iso);
}

function validity(k: ApiKeyRow, st: KeyState): { text: string; sub?: string; warn: boolean } {
  if (st === "revoked") return { text: k.revoked_at ? `Revogada em ${dateShort(k.revoked_at)}` : "Sem validade", warn: false };
  if (!k.expires_at) return { text: "Sem validade", warn: false };
  const d = daysUntil(k.expires_at);
  if (d <= 0) return { text: "Expirou", sub: `em ${dateShort(k.expires_at)}`, warn: true };
  if (st === "active" && d <= 14) return { text: `Vence em ${d} ${d === 1 ? "dia" : "dias"}`, sub: `em ${dateShort(k.expires_at)}`, warn: true };
  return { text: `Faltam ${d} ${d === 1 ? "dia" : "dias"}`, sub: `até ${dateShort(k.expires_at)}`, warn: false };
}

export function KeyList(p: KeyListProps) {
  return (
    <ul className="dv-cred-list" aria-label="Chaves de API">
      {p.keys.map((k) => <KeyCard key={k.id} k={k} {...p} />)}
    </ul>
  );
}

function KeyCard({ k, ...p }: { k: ApiKeyRow } & KeyListProps) {
  const st = keyState(k);
  const meta = KEY_STATE[st];
  const val = validity(k, st);
  const life = keyLife(k);
  const attention = keyAttention(k);
  const swapping = p.swapId === k.id && st !== "revoked";
  const off = st === "revoked" || st === "expired" || st === "paused";
  const perms = k.permissions ?? [];

  return (
    <li className="dv-cred" data-state={st} data-off={off || undefined} aria-busy={p.busyId === k.id || undefined}>
      <div className="dv-cred-hd">
        <TileIcon icon={KeyRound} tone={off ? "neutral" : undefined} />
        <div className="dv-cred-tl">
          <div className="dv-cred-t"><h3 className="dv-cred-nm">{k.name}</h3><StatusChip tone={TONE[st]}>{meta.label}</StatusChip></div>
          <p className="dv-cred-s">Criada em {dateShort(k.created_at)}</p>
        </div>
        {attention && !swapping && (
          <Button size="sm" variant="soft" icon={<Repeat2 aria-hidden />} onClick={() => p.onSwap(k)}>Trocar chave</Button>
        )}
        <RowMenu k={k} st={st} {...p} />
      </div>

      <div className="dv-cred-ids">
        <span className="cn-idm" data-box>
          <span className="truncate">{k.public_key.length > 22 ? `${k.public_key.slice(0, 16)}…${k.public_key.slice(-4)}` : k.public_key}</span>
          <button type="button" onClick={() => p.onCopy(k)} aria-label={`Copiar a chave pública de ${k.name}`}><Copy aria-hidden /></button>
        </span>
        <span className="dv-cred-sec">Segredo <Mono>{k.secret_key_prefix}••••••••</Mono>, mostrado só na criação</span>
      </div>

      {perms.length > 0 && (
        <div className="dv-tags" aria-label="Permissões">{perms.slice(0, 4).map((x) => <LabelTag key={x}>{x}</LabelTag>)}{perms.length > 4 && <LabelTag>+{perms.length - 4}</LabelTag>}</div>
      )}

      <dl className="dv-cred-meta">
        <div>
          <dt className="k">Validade</dt>
          <dd className={`v${val.warn ? " cn-tone-warn" : ""}`}>{val.text}{val.sub && <small> {val.sub}</small>}</dd>
          {life.days != null && !off && <Bar value={life.fraction * 100} tone={val.warn ? "warn" : "ok"} label="Validade que resta" />}
        </div>
        <div><dt className="k">Último uso</dt><dd className="v">{lastUsedText(k.last_used_at)}</dd></div>
        <div><dt className="k">Requisições</dt><dd className="v cn-mut">API em implantação</dd></div>
        <div><dt className="k">Proteções</dt><dd className="v">Segredo guardado só como hash</dd></div>
      </dl>

      {swapping ? (
        <div className="cn-note" data-tone="or">
          <Repeat2 aria-hidden />
          <div className="min-w-0 flex-1">
            <b>A chave nova já existe.</b> Troque no seu sistema e depois revogue esta, para fechar a troca.
            <div className="dv-cred-swap"><Button size="sm" variant="danger" onClick={() => p.onRevoke(k)}>Revogar esta</Button><Button size="sm" variant="ghost" onClick={p.onDismissSwap}>Depois</Button></div>
          </div>
        </div>
      ) : attention && (
        <Note tone={attention === "expired" ? "bad" : "warn"} icon={CalendarClock}>
            {attention === "expired"
              ? <><b>Esta chave não autentica mais.</b> Crie uma nova e troque no seu sistema.</>
              : <><b>Esta chave vence logo.</b> Crie a nova antes, para o seu sistema não ficar sem chave. A atual continua valendo até você revogar.</>}
          </Note>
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
