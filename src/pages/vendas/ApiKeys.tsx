/**
 * Credenciais de API: chaves para o sistema do vendedor falar com a CoinPag.
 * A chave secreta nasce na edge function `generate-api-key` e só aparece uma vez; o banco guarda o hash.
 * Pausar é reversível. Revogar é permanente (o banco recusa reativar) e exige confirmação.
 * Trocar cria uma chave nova com a antiga ainda valendo; só depois de o vendedor trocar no sistema dele é que revoga.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpenText, Hourglass, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Seo } from "@/components/Seo";
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, SearchInput, Skeleton } from "@/components/kit";
import { IntegrationsHead } from "@/components/integrations/IntegrationsHead";
import { copyText } from "@/components/seller-ui/copy";
import { KeyNameDialog, SecretDialog, type KeyNameTarget, type RevealedKey, type SaveResult } from "@/components/integrations/KeyDialogs";
import { KeyList } from "@/components/integrations/KeyList";
import { MAX_API_KEYS, functionErrorMessage, keyState, nextKeyName, type ApiKeyRow } from "@/components/integrations/intMeta";

const COLUMNS = "id, name, public_key, secret_key_prefix, is_active, created_at, last_used_at, expires_at, revoked_at";

type Confirm = { kind: "revoke" | "delete"; key: ApiKeyRow } | null;

export default function ApiKeys() {
  const { user } = useAuth();
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [q, setQ] = useState("");
  const [nameTarget, setNameTarget] = useState<{ target: KeyNameTarget; id?: string; replaces?: ApiKeyRow } | null>(null);
  const [swapId, setSwapId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<RevealedKey | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase.from("api_keys").select(COLUMNS).eq("user_id", user.id).order("created_at", { ascending: false });
    if (error) { setLoadError(true); } else { setKeys((data ?? []) as ApiKeyRow[]); setLoadError(false); }
    setLoading(false);
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return term ? keys.filter((k) => k.name.toLowerCase().includes(term) || k.public_key.toLowerCase().includes(term)) : keys;
  }, [keys, q]);

  const full = keys.length >= MAX_API_KEYS;

  const saveName = async (name: string): Promise<SaveResult> => {
    const editing = nameTarget?.id;
    const replaces = nameTarget?.replaces;
    const { data, error } = await supabase.functions.invoke("generate-api-key", { body: editing ? { action: "rename", keyId: editing, name } : { action: "create", name } });
    if (error || !data?.success) return { ok: false, message: await functionErrorMessage(error, editing ? "Não foi possível renomear a chave." : "Não foi possível criar a chave.") };
    // A função responde { success, data: { name, public_key, secret_key } }; sem a secreta não há o que mostrar.
    const created = editing ? null : (data.data ?? data);
    if (!editing && !created?.secret_key) { await load(); return { ok: false, message: "A chave foi criada, mas não conseguimos mostrar a secreta. Exclua essa chave e crie outra." }; }
    setNameTarget(null);
    if (editing) { toast.success("Nome atualizado."); }
    else {
      setRevealed({ name: created.name, public_key: created.public_key, secret_key: created.secret_key, replaces: replaces?.name });
      if (replaces) setSwapId(replaces.id);
    }
    await load();
    return { ok: true };
  };

  const toggle = async (k: ApiKeyRow) => {
    if (!user || busyId) return;
    const next = !k.is_active;
    setBusyId(k.id);
    const { error } = await supabase.from("api_keys").update({ is_active: next }).eq("id", k.id).eq("user_id", user.id);
    setBusyId(null);
    if (error) { toast.error(next ? "Não foi possível reativar a chave." : "Não foi possível pausar a chave."); return; }
    toast.success(next ? "Chave reativada." : "Chave pausada. Ela não autentica enquanto estiver assim.");
    await load();
  };

  const copyPublic = (k: ApiKeyRow) => { void copyText(k.public_key, "Chave pública copiada."); };

  const runConfirm = async () => {
    if (!confirm || !user) return;
    const { kind, key } = confirm;
    setConfirmBusy(true);
    if (kind === "revoke") {
      const { error } = await supabase.from("api_keys").update({ is_active: false, revoked_at: new Date().toISOString() }).eq("id", key.id).eq("user_id", user.id);
      setConfirmBusy(false);
      if (error) { toast.error("Não foi possível revogar a chave. Tente de novo."); return; }
      toast.success("Chave revogada.");
    } else {
      const { error } = await supabase.functions.invoke("generate-api-key", { body: { action: "delete", keyId: key.id } });
      setConfirmBusy(false);
      if (error) { toast.error(await functionErrorMessage(error, "Não foi possível excluir a chave.")); return; }
      toast.success("Chave excluída.");
    }
    setConfirm(null);
    if (swapId === key.id) setSwapId(null);
    await load();
  };

  const noRoom = () => toast.error(`Você já tem ${MAX_API_KEYS} chaves. Chaves revogadas e expiradas também contam: exclua uma da lista para criar outra.`);

  const newKey = () => {
    if (full) { noRoom(); return; }
    setNameTarget({ target: { mode: "create" } });
  };

  const swapKey = (k: ApiKeyRow) => {
    if (full) { noRoom(); return; }
    setNameTarget({ target: { mode: "replace", name: nextKeyName(k.name, keys.map((x) => x.name)), from: k.name }, replaces: k });
  };

  const empty = !loading && !loadError && keys.length === 0;

  const active = keys.filter((k) => keyState(k) === "active").length;

  return (
    <>
      <Seo title="Credenciais de API | CoinPag Sub" description="Crie e gerencie as chaves que conectam a sua gateway à CoinPag Sub." path="/integracoes?tab=keys" noindex />

      <IntegrationsHead
        title="Credenciais de API"
        subtitle="As chaves que o sistema da sua gateway usa para falar com a CoinPag Sub."
        actions={
          <>
            <Button asChild icon={<BookOpenText aria-hidden />}><Link to="/integracoes?tab=api">Documentação</Link></Button>
            {!empty && <Button variant="primary" icon={<Plus aria-hidden />} onClick={newKey}>Nova chave</Button>}
          </>
        }
      />

      <div className="ky-top cn-rise" style={{ "--d": 2 } as React.CSSProperties}>
        <section className="cn-feature ky-api" aria-label="Situação da API">
          <span className="ky-api-ic" aria-hidden><Hourglass /></span>
          <div className="min-w-0">
            <h2>A API Pix ainda está em implantação</h2>
            <p>Cobranças e envios Pix pela API ainda não estão abertos. As chaves ficam guardadas e passam a valer quando abrirem; até lá não autenticam nada, por isso não há uso nem requisições para mostrar.</p>
            <Button asChild size="sm" variant="soft"><Link to="/integracoes?tab=api#cobrancas">Ver a prévia da API</Link></Button>
          </div>
        </section>
        <Card pad className="ky-cap" aria-label="Uso das chaves">
          <p className="ky-cap-n"><b>{keys.length}</b><span>de {MAX_API_KEYS} chaves</span></p>
          <span aria-hidden className="ky-cap-bar">
            {Array.from({ length: MAX_API_KEYS }, (_, i) => <i key={i} data-on={i < keys.length || undefined} data-full={full || undefined} />)}
          </span>
          <p className="cn-small cn-muted">{full ? "Limite atingido. Exclua uma para criar outra." : `${active} ${active === 1 ? "ativa" : "ativas"}. As revogadas e vencidas também contam até você excluir.`}</p>
        </Card>
      </div>

      {loadError ? (
        <Card><ErrorState title="Não foi possível carregar as chaves" text="Confira sua conexão e tente de novo. Suas chaves continuam salvas." onRetry={() => { setLoading(true); void load(); }} /></Card>
      ) : loading ? (
        <div className="ky-list" aria-busy="true">{Array.from({ length: 2 }, (_, i) => <Skeleton key={i} height={132} className="ky-skel" />)}</div>
      ) : empty ? (
        <Card className="ky-empty cn-rise" style={{ "--d": 3 } as React.CSSProperties}>
          <div className="ky-empty-text">
            <h2>Cada chave vem em duas partes</h2>
            <p>Crie uma chave para cada sistema da sua gateway. Se uma vazar, você revoga só ela e o resto continua funcionando.</p>
            <div><Button variant="primary" icon={<Plus aria-hidden />} onClick={newKey}>Criar a primeira chave</Button></div>
          </div>
          <dl className="ky-parts">
            <div>
              <dt>pk_live_••••••••••••</dt>
              <dd><b>Pública.</b> Identifica a sua conta. Pode aparecer em telas e registros.</dd>
            </div>
            <div data-secret>
              <dt>sk_live_••••••••••••••••••••</dt>
              <dd><b>Secreta.</b> Autoriza as ações. Aparece inteira uma única vez, na hora de criar.</dd>
            </div>
          </dl>
        </Card>
      ) : (
        <>
          {keys.length > 3 && <SearchInput label="Buscar chave" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou chave pública" className="ky-search" />}
          {shown.length === 0 ? (
            <Card><EmptyState title="Nenhuma chave encontrada" text="Tente outro nome." actions={<Button onClick={() => setQ("")}>Limpar busca</Button>} /></Card>
          ) : (
            <KeyList
              keys={shown} busyId={busyId} swapId={swapId}
              onCopy={copyPublic}
              onRename={(k) => setNameTarget({ target: { mode: "rename", name: k.name }, id: k.id })}
              onSwap={swapKey}
              onToggle={(k) => void toggle(k)}
              onRevoke={(k) => setConfirm({ kind: "revoke", key: k })}
              onDelete={(k) => setConfirm({ kind: "delete", key: k })}
              onDismissSwap={() => setSwapId(null)}
            />
          )}
        </>
      )}

      <KeyNameDialog target={nameTarget?.target ?? null} taken={keys.map((k) => k.name)} onOpenChange={(o) => { if (!o) setNameTarget(null); }} onSave={saveName} />
      <SecretDialog value={revealed} onClose={() => setRevealed(null)} />

      <ConfirmDialog
        open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null); }} busy={confirmBusy} tone="danger"
        title={confirm?.kind === "revoke" ? `Revogar "${confirm.key.name}"?` : `Excluir "${confirm?.key.name}"?`}
        confirmLabel={confirm?.kind === "revoke" ? "Revogar chave" : "Excluir chave"}
        description={confirm?.kind === "revoke"
          ? "A chave para de funcionar na hora e não pode ser reativada. Quem usa essa chave vai receber erro de autenticação. A chave continua na lista como revogada."
          : confirm && keyState(confirm.key) === "active"
            ? "A chave deixa de funcionar e some da lista. Quem usa essa chave vai receber erro de autenticação. Isso não pode ser desfeito."
            : "A chave some da lista. Isso não pode ser desfeito."}
        onConfirm={runConfirm}
      />
    </>
  );
}
