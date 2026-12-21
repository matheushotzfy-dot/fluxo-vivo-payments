/**
 * Credenciais de API: chaves para o sistema do vendedor falar com a CoinPag.
 * A chave secreta nasce na edge function `generate-api-key` e só aparece uma vez; o banco guarda o hash.
 * Pausar é reversível. Revogar é permanente (o banco recusa reativar) e exige confirmação.
 * Trocar cria uma chave nova com a antiga ainda valendo; só depois de o vendedor trocar no sistema dele é que revoga.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpenText, Hourglass, KeyRound, Plus, Webhook } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Seo } from "@/components/Seo";
import { Button, Card, CardHead, ConfirmDialog, ErrorState, FilterBar, Grid, Skeleton, StatusChip, TileIcon } from "@/components/kit";
import { Pills, SideRow } from "@/components/integrations/devParts";
import { IntegrationsHead } from "@/components/integrations/IntegrationsHead";
import { copyText } from "@/components/seller-ui/copy";
import { KeyNameDialog, SecretDialog, type KeyNameTarget, type RevealedKey, type SaveResult } from "@/components/integrations/KeyDialogs";
import { KeyList } from "@/components/integrations/KeyList";
import { MAX_API_KEYS, functionErrorMessage, keyState, nextKeyName, type ApiKeyRow } from "@/components/integrations/intMeta";

const COLUMNS = "id, name, public_key, secret_key_prefix, is_active, created_at, last_used_at, expires_at, revoked_at, permissions";

type View = "active" | "paused" | "closed";
const VIEW_OF = (k: ApiKeyRow): View => { const st = keyState(k); return st === "active" ? "active" : st === "paused" ? "paused" : "closed"; };

type Confirm = { kind: "revoke" | "delete"; key: ApiKeyRow } | null;

export default function ApiKeys() {
  const { user } = useAuth();
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [view, setView] = useState<View | null>(null);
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

  const counts = useMemo(() => ({
    active: keys.filter((k) => VIEW_OF(k) === "active").length,
    paused: keys.filter((k) => VIEW_OF(k) === "paused").length,
    closed: keys.filter((k) => VIEW_OF(k) === "closed").length,
  }), [keys]);
  // Sem escolha, abre a primeira aba que tem chave (Ativas, se houver).
  const current: View = view ?? (counts.active ? "active" : counts.paused ? "paused" : counts.closed ? "closed" : "active");
  const shown = useMemo(() => keys.filter((k) => VIEW_OF(k) === current), [keys, current]);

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
      <Seo title="Chaves de API | CoinPag Sub" description="Crie e gerencie as chaves que conectam a sua gateway à CoinPag Sub." path="/integracoes?tab=keys" noindex />

      <IntegrationsHead
        title="Chaves de API"
        subtitle="As credenciais que o sistema da sua gateway usa para falar com a CoinPag Sub."
        actions={
          <>
            <Button asChild icon={<BookOpenText aria-hidden />}><Link to="/integracoes?tab=api">Documentação</Link></Button>
            {!empty && <Button variant="primary" icon={<Plus aria-hidden />} onClick={newKey}>Nova credencial</Button>}
          </>
        }
      />

      <Grid cols="main" className="cn-rise">
        <Card className="dv-creds" aria-label="Credenciais">
          {loadError ? (
            <ErrorState title="Não foi possível carregar as chaves" text="Confira sua conexão e tente de novo. Suas chaves continuam salvas." onRetry={() => { setLoading(true); void load(); }} />
          ) : loading ? (
            <div className="dv-cred" aria-busy="true"><Skeleton height={150} /></div>
          ) : empty ? (
            <>
              <CardHead title="Cada credencial vem em duas partes" description="Crie uma para cada sistema da sua gateway. Se uma vazar, você revoga só ela e o resto continua funcionando." />
              <div className="cn-card-body">
                <dl className="dv-parts">
                  <div><dt>pk_live_••••••••••••</dt><dd><b>Pública.</b> Identifica a sua conta. Pode aparecer em telas e registros.</dd></div>
                  <div><dt>sk_live_••••••••••••••••••••</dt><dd><b>Secreta.</b> Autoriza as ações. Aparece inteira uma única vez, na hora de criar.</dd></div>
                </dl>
                <div style={{ marginTop: 16 }}><Button variant="primary" icon={<Plus aria-hidden />} onClick={newKey}>Criar a primeira credencial</Button></div>
              </div>
            </>
          ) : (
            <>
              <FilterBar>
                <Pills<View> label="Filtrar credenciais" value={current} onChange={setView} items={[
                  { value: "active", label: "Ativas", count: counts.active },
                  { value: "paused", label: "Pausadas", count: counts.paused },
                  { value: "closed", label: "Revogadas e vencidas", count: counts.closed },
                ]} />
              </FilterBar>
              {shown.length === 0 ? (
                <p className="dv-cred cn-mut">{current === "paused" ? "Nenhuma credencial pausada." : current === "closed" ? "Nenhuma credencial revogada ou vencida." : "Nenhuma credencial ativa."}</p>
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
        </Card>

        <aside className="dv-side" aria-label="Resumo">
          <Card pad aria-label="Uso das credenciais">
            <div className="flex items-center justify-between gap-3"><span className="cn-small" style={{ fontWeight: 600, color: "rgb(var(--cn-ink-2))" }}>Credenciais de produção</span><StatusChip plain>Limite de {MAX_API_KEYS}</StatusChip></div>
            <p className="flex items-baseline gap-2" style={{ marginTop: 16 }}><span className="dv-big">{keys.length}</span><span className="cn-mut">de {MAX_API_KEYS} em uso</span></p>
            <span aria-hidden className="dv-slots">
              {Array.from({ length: MAX_API_KEYS }, (_, i) => {
                const k = keys[i];
                const dead = k && VIEW_OF(k) === "closed";
                return <i key={i} data-on={(k && !dead) || undefined} data-dead={dead || undefined} />;
              })}
            </span>
            <p className="cn-small cn-mut" style={{ marginTop: 12 }}>
              {full ? "Limite atingido. Exclua uma revogada ou vencida para criar outra." : `${counts.active} ${counts.active === 1 ? "ativa" : "ativas"}${counts.closed ? ` e ${counts.closed} ${counts.closed === 1 ? "revogada ou vencida" : "revogadas ou vencidas"}` : ""}. As revogadas e vencidas contam no limite até você excluir.`}
            </p>
          </Card>

          <Card aria-label="Situação da API">
            <CardHead title="API Pix em implantação" description="O que já funciona e o que ainda vem" />
            <div className="cn-card-body">
              <SideRow lead={<TileIcon icon={Hourglass} tone="warn" size="sm" />} title="Cobranças e envios pela API" sub="Ainda não abertos. As credenciais ficam guardadas e passam a valer quando abrirem." end={<StatusChip tone="warn">Em breve</StatusChip>} />
              <SideRow lead={<TileIcon icon={Webhook} tone="ok" size="sm" />} title="Webhooks" sub="Já funcionam: cada Pix pago, devolução e saque chega assinado no seu servidor." end={<StatusChip tone="ok">No ar</StatusChip>} />
              <SideRow lead={<TileIcon icon={KeyRound} tone="neutral" size="sm" />} title="Segredo da credencial" sub="Guardado só como hash. Nem a equipe consegue ver de novo." />
            </div>
          </Card>

          <Card pad aria-label="Prévia da API">
            <div className="flex items-center gap-3">
              <TileIcon icon={BookOpenText} tone="run" />
              <div className="min-w-0 flex-1"><b style={{ fontWeight: 600 }}>Quer ver como vai ser?</b><p className="cn-small cn-mut" style={{ marginTop: 2 }}>A documentação tem a prévia das rotas de cobrança e envio. <Link to="/integracoes?tab=api" className="cn-link">Abrir</Link></p></div>
            </div>
          </Card>
        </aside>
      </Grid>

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
