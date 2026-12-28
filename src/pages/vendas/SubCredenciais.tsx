/**
 * Credenciais da API da CoinPag Sub (site real; o vitrine segue com `ApiKeys`). Uma credencial é da EMPRESA e de um
 * ambiente: teste (`cps_test_…`, simulador, nada sai de verdade) ou produção (`cps_live_…`, só com o cadastro
 * aprovado). Criar passa pela função `sub-pix` (`credential_create`): client_secret e segredo de assinatura aparecem
 * UMA vez; o banco guarda só o HMAC do segredo e o de assinatura cifrado. Pausar, reativar e revogar pedem a senha
 * de novo (RPC `sub_api_credential_set`); revogada não volta.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpenText, Copy, KeyRound, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Seo } from "@/components/Seo";
import { Button, Card, CardHead, Checkbox, Dialog, ErrorState, Field, Input, Note, Segmented, Skeleton, StatusChip, TileIcon } from "@/components/kit";
import { IntegrationsHead } from "@/components/integrations/IntegrationsHead";
import { SideRow } from "@/components/integrations/devParts";
import { copyText } from "@/components/seller-ui/copy";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { callSubPix } from "@/features/sub/subPixApi";
import { API_SCOPES } from "@/features/sub/apiDocs";

interface Cred { id: string; environment: "producao" | "teste"; name: string; client_id: string; secret_prefix: string; scopes: string[]; status: "ativa" | "pausada" | "revogada"; expires_at: string | null; last_used_at: string | null; created_at: string }
interface Created { client_id: string; client_secret: string; segredo_assinatura: string; ambiente: string }

const DATE = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

export default function SubCredenciais() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [env, setEnv] = useState<"teste" | "producao">("teste");
  const [creating, setCreating] = useState(false);
  const [shown, setShown] = useState<Created | null>(null);
  const q = useQuery<Cred[]>({
    queryKey: ["sub-api-creds", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("sub_api_credentials" as never)
        .select("id, environment, name, client_id, secret_prefix, scopes, status, expires_at, last_used_at, created_at").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Cred[];
    },
  });
  const list = (q.data ?? []).filter((c) => c.environment === env);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["sub-api-creds"] });

  const setStatus = (c: Cred, status: Cred["status"]) => {
    const what = status === "revogada" ? `Revogar "${c.name}"? Ela para de funcionar na hora e não volta.` : status === "pausada" ? `Pausar "${c.name}"?` : `Reativar "${c.name}"?`;
    sensitive.confirm(what, async () => {
      const { error } = await supabase.rpc("sub_api_credential_set" as never, { _id: c.id, _status: status } as never);
      if (error) { toast.error("Não foi possível mudar a credencial. Tente de novo."); return; }
      toast.success(status === "revogada" ? "Credencial revogada." : status === "pausada" ? "Credencial pausada: ela não autentica enquanto estiver assim." : "Credencial reativada.");
      refresh();
    });
  };

  return (
    <>
      <Seo title="Credenciais da API | CoinPag Sub" description="Credenciais de teste e de produção da API da CoinPag Sub." path="/integracoes?tab=keys" noindex />
      <IntegrationsHead title="Credenciais da API" subtitle="O sistema da sua gateway usa estas credenciais para criar cobranças e enviar Pix pela API."
        actions={<>
          <Button asChild icon={<BookOpenText aria-hidden />}><Link to="/integracoes?tab=api">Documentação</Link></Button>
          <Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setCreating(true)}>Nova credencial</Button>
        </>} />

      <div className="cn-rise" style={{ display: "grid", gap: 16 }}>
        <Segmented label="Ambiente" value={env} onChange={(v) => setEnv(v === "producao" ? "producao" : "teste")} items={[{ value: "teste", label: "Teste (sandbox)" }, { value: "producao", label: "Produção" }]} />
        {env === "teste"
          ? <Note icon={ShieldCheck}>No ambiente de teste nada é cobrado nem enviado de verdade. A empresa recebe R$ 100.000,00 fictícios no primeiro token; cobrança de até R$ 10,00 é paga sozinha em segundos e envio de até R$ 10,00 conclui.</Note>
          : <Note icon={ShieldCheck} tone="or">Produção fala com a instituição parceira. Rotas que movem dinheiro só aceitam chamadas de IPs liberados em Configurações e com a assinatura HMAC.</Note>}
        <Card aria-label="Credenciais">
          {q.isError ? <ErrorState title="Não foi possível carregar as credenciais" text="Confira sua conexão e tente de novo." onRetry={() => void q.refetch()} />
            : q.isLoading ? <div style={{ padding: 20 }}><Skeleton height={120} /></div>
            : list.length === 0 ? (
              <>
                <CardHead title={env === "teste" ? "Nenhuma credencial de teste" : "Nenhuma credencial de produção"} description="Cada credencial tem três partes: client_id, client_secret e o segredo de assinatura das rotas de dinheiro." />
                <div className="cn-card-body"><Button variant="primary" icon={<Plus aria-hidden />} onClick={() => setCreating(true)}>Criar credencial</Button></div>
              </>
            ) : (
              <div className="cn-card-body" style={{ display: "grid", gap: 12 }}>
                {list.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center gap-3" style={{ padding: "12px 0", borderBottom: "1px solid rgb(var(--cn-line))" }}>
                    <TileIcon icon={KeyRound} tone={c.status === "ativa" ? "ok" : "neutral"} />
                    <div className="min-w-0 flex-1">
                      <b style={{ fontWeight: 600 }}>{c.name}</b> <StatusChip tone={c.status === "ativa" ? "ok" : c.status === "pausada" ? "warn" : "neutral"}>{c.status === "ativa" ? "Ativa" : c.status === "pausada" ? "Pausada" : "Revogada"}</StatusChip>
                      <div className="cn-small cn-mut" style={{ marginTop: 4 }}>
                        <code>{c.client_id}</code> · segredo {c.secret_prefix}… · {c.scopes.join(", ")}
                      </div>
                      <div className="cn-small cn-mut">Criada em {DATE.format(new Date(c.created_at))}{c.expires_at ? `, vale até ${DATE.format(new Date(c.expires_at))}` : ""}{c.last_used_at ? `, último token ${DATE.format(new Date(c.last_used_at))}` : ", ainda não usada"}</div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" icon={<Copy aria-hidden />} onClick={() => void copyText(c.client_id, "client_id copiado.")}>Copiar client_id</Button>
                      {c.status === "ativa" && <Button size="sm" onClick={() => setStatus(c, "pausada")}>Pausar</Button>}
                      {c.status === "pausada" && <Button size="sm" onClick={() => setStatus(c, "ativa")}>Reativar</Button>}
                      {c.status !== "revogada" && <Button size="sm" variant="danger" onClick={() => setStatus(c, "revogada")}>Revogar</Button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Card>
        <Card aria-label="Como funciona">
          <CardHead title="Como a sua gateway usa" />
          <div className="cn-card-body">
            <SideRow lead={<TileIcon icon={KeyRound} size="sm" />} title="1. Token" sub="POST /v1/oauth/token com client_id e client_secret (Basic). O token vale 1 hora." />
            <SideRow lead={<TileIcon icon={KeyRound} size="sm" />} title="2. Chamadas" sub="Authorization: Bearer <token> e Idempotency-Key em todo POST." />
            <SideRow lead={<TileIcon icon={ShieldCheck} size="sm" />} title="3. Dinheiro" sub="Devolução, envio e lote também levam X-CPS-Timestamp e X-CPS-Signature (HMAC com o segredo de assinatura)." />
          </div>
        </Card>
      </div>

      {creating && <CreateDialog env={env} onClose={() => setCreating(false)} onCreated={(c) => { setCreating(false); setShown(c); refresh(); }} confirm={sensitive.confirm} />}
      {shown && <SecretsDialog c={shown} onClose={() => setShown(null)} />}
      {sensitive.dialog}
    </>
  );
}

function CreateDialog({ env, onClose, onCreated, confirm }: { env: "teste" | "producao"; onClose: () => void; onCreated: (c: Created) => void; confirm: (d: string, a: () => Promise<void>) => void }) {
  const [name, setName] = useState(env === "teste" ? "Teste" : "Produção");
  const [scopes, setScopes] = useState<string[]>(API_SCOPES.map((s) => s.id));
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) { setErr("Dê um nome à credencial."); return; }
    if (!scopes.length) { setErr("Escolha pelo menos uma permissão."); return; }
    confirm(`Criar a credencial "${name.trim()}" de ${env === "teste" ? "teste" : "produção"}.`, async () => {
      const r = await callSubPix<Created>("credential_create", { env, name: name.trim(), scopes, days: 365 });
      if (!r.ok || !r.data) { setErr(r.erro?.mensagem ?? "Não foi possível criar."); return; }
      onCreated(r.data);
    });
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} size="sm" title={`Nova credencial de ${env === "teste" ? "teste" : "produção"}`} description="Vale por 1 ano. Pede a sua senha." onSubmit={submit} error={err}
      footer={<><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary">Criar</Button></>}>
      <Field label="Nome">{(c) => <Input {...c} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <div style={{ display: "grid", gap: 8 }}>
        <p className="cn-label">Permissões</p>
        {API_SCOPES.map((s) => (
          <Checkbox key={s.id} label={<><b>{s.label}</b> <span className="cn-mut">({s.id})</span></>} checked={scopes.includes(s.id)}
            onCheckedChange={(v) => setScopes((xs) => (v ? [...new Set([...xs, s.id])] : xs.filter((x) => x !== s.id)))} />
        ))}
      </div>
    </Dialog>
  );
}

function SecretsDialog({ c, onClose }: { c: Created; onClose: () => void }) {
  const row = (label: string, v: string) => (
    <div style={{ display: "grid", gap: 4 }}>
      <span className="cn-label">{label}</span>
      <div className="flex items-center gap-2"><code style={{ wordBreak: "break-all", flex: 1 }}>{v}</code><Button size="sm" icon={<Copy aria-hidden />} onClick={() => void copyText(v, `${label} copiado.`)}>Copiar</Button></div>
    </div>
  );
  return (
    <Dialog open onOpenChange={() => {}} size="md" title="Guarde agora: aparece uma vez só" description="Nem a equipe da CoinPag Sub consegue ver estes segredos de novo. Se perder, revogue e crie outra credencial."
      footer={<Button variant="primary" onClick={onClose}>Já guardei</Button>}>
      <div style={{ display: "grid", gap: 14 }}>
        {row("client_id", c.client_id)}
        {row("client_secret", c.client_secret)}
        {row("Segredo de assinatura", c.segredo_assinatura)}
      </div>
    </Dialog>
  );
}
