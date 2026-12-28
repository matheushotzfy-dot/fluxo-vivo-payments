/**
 * Configurações (`/configuracoes`, docs/sub/especificacao.md §16): dados da conta, notificações por e-mail e
 * webhook, horário noturno, IPs liberados e ambiente de teste.
 *
 * Site real (`useSubSettings.ts`): dados da empresa, avisos por e-mail (a escolha fica gravada; o envio do e-mail
 * ainda não existe), horário noturno e IPs liberados por ambiente, gravados no servidor com senha e auditoria.
 * O ambiente de teste ainda não existe e a seção diz isso. Vitrine: tudo com dados de exemplo.
 */
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Ban, Bell, Building2, ChevronRight, FlaskConical, Globe, Moon, Plus, ShieldCheck, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button, Card, CardHead, CnRoot, Dialog, Field, Grid, Input, LabelTag, LineTabs, Menu, MenuItem, Note, Notice, PageHeader, Select, Skeleton, StatusChip, Switch, TileIcon } from "@/components/kit";
import { Mono } from "@/components/integrations/devParts";
import { Seo } from "@/components/Seo";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { IpRule, NotifyRule, SubOpsShowcase } from "@/features/sub/ops/opsTypes";
import { EMAIL_RE } from "@/features/sub/ops/subcontaModel";
import { ipProblem } from "@/features/sub/ops/configModel";
import { fmtAgo, fmtDate, parseMoney } from "@/features/sub/ops/opsFormat";
import { KeyRows } from "@/features/sub/ops/SidePanel";
import { St, rise } from "@/features/sub/ops/OpsParts";
import { SUB_REAL, subErrorMessage } from "@/features/sub/data/subRpc";
import { useSubCompany } from "@/features/sub/data/useSubCompany";
import { addIp, removeIp, saveNight, saveNotifications, toSettings, useInvalidateSettings, useSubSettings, type Settings } from "@/features/sub/data/useSubSettings";
import { ErrorState } from "@/components/kit";
import "@/features/sub/ops/ops.css";
import "./config.css";

type Sec = "empresa" | "avisos" | "noturno" | "ips" | "teste";
const SECS: Array<{ value: Sec; label: string; desc: string; icon: LucideIcon }> = [
  { value: "empresa", label: "Dados da conta", desc: "Razão social, CNPJ, contato e endereço", icon: Building2 },
  { value: "avisos", label: "Notificações", desc: "O que avisar por e-mail e para quem", icon: Bell },
  { value: "noturno", label: "Horário noturno", desc: "Limite menor para envios à noite", icon: Moon },
  { value: "ips", label: "IPs liberados", desc: "Endereços que podem chamar a API", icon: Globe },
  { value: "teste", label: "Ambiente de teste", desc: "Chaves e simulador do sandbox", icon: FlaskConical },
];
const STATUS_LABEL: Record<string, string> = { approved: "Aprovada", pending: "Documentos pendentes", pending_review: "Em análise", rejected: "Reprovada", blocked: "Bloqueada" };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function Configuracoes() {
  const { data, loading } = useOpsShowcase();
  const real = SUB_REAL || (!data && !loading);
  const [params] = useSearchParams();
  const fromUrl = SECS.find((x) => x.value === params.get("aba"))?.value ?? null;
  const [sec, setSec] = useState<Sec>(fromUrl ?? "empresa");
  // Celular (menos de 768 px): primeiro a lista de seções; tocar abre a seção, com "Voltar" para a lista.
  const mobile = useIsMobile();
  const [mOpen, setMOpen] = useState<Sec | null>(fromUrl);
  const open = (v: Sec) => { setSec(v); setMOpen(v); window.scrollTo({ top: 0 }); };
  const current = SECS.find((x) => x.value === sec)!;
  const content = SUB_REAL ? <ServerSection sec={sec} /> : real ? <RealSection sec={sec} /> : !data ? <Card><div className="op-card-b" style={{ paddingTop: 22 }}><Skeleton height={220} /></div></Card> : <ShowSection sec={sec} s={data.settings} />;
  return (
    <CnRoot area="seller">
      <Seo title="Configurações | CoinPag Sub" description="Dados da empresa, IPs e avisos." path="/configuracoes" noindex />
      <main className="cn-page op-page">
        {mobile && mOpen ? (
          <div className="cf-mhead cn-rise">
            <Button variant="ghost" size="sm" icon={<ArrowLeft aria-hidden />} onClick={() => setMOpen(null)}>Configurações</Button>
            <h1 className="cf-mtitle">{current.label}</h1>
          </div>
        ) : (
          <PageHeader className="cn-rise" title="Configurações" subtitle="Dados da conta, avisos, horário noturno, os IPs que podem chamar a API e o ambiente de teste." />
        )}
        {!mobile && <LineTabs<Sec> label="Seções das configurações" value={sec} onChange={setSec} items={SECS.map(({ value, label }) => ({ value, label }))} className="cf-tabs cn-rise" />}
        {mobile && !mOpen ? (
          <nav aria-label="Seções das configurações">
            <Card className="cf-mlist cn-rise">
              <ul>
                {SECS.map((x) => (
                  <li key={x.value}>
                    <button type="button" className="cf-mrow" onClick={() => open(x.value)}>
                      <TileIcon icon={x.icon} size="sm" />
                      <span className="cf-mrow-t"><b>{x.label}</b><small>{x.desc}</small></span>
                      <ChevronRight aria-hidden className="cf-mrow-go" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </nav>
        ) : content}
      </main>
    </CnRoot>
  );
}

/* ---------------- site real, com servidor ---------------- */
interface Api {
  saveNotify: (rules: NotifyRule[], emails: string[]) => Promise<unknown>;
  saveNight: (start: string, end: string, limit: number) => Promise<unknown>;
  addIp: (ip: IpRule) => Promise<unknown>;
  removeIp: (id: string) => Promise<unknown>;
}
function ServerSection({ sec }: { sec: Sec }) {
  const { user } = useAuth();
  const q = useSubSettings();
  const company = useSubCompany();
  const invalidate = useInvalidateSettings();
  if (sec === "teste") return <RealSection sec={sec} />;
  if (q.isError && !q.data) return <Card><ErrorState title="Não conseguimos carregar as configurações" text={subErrorMessage(q.error)} onRetry={() => void q.refetch()} /></Card>;
  if (!q.data || company.isLoading) return <Card><div className="op-card-b" style={{ paddingTop: 22 }}><Skeleton height={220} /></div></Card>;
  const s = toSettings(q.data, company.data, user?.email ?? "—");
  const wrap = <A extends unknown[]>(fn: (...a: A) => Promise<unknown>) => async (...a: A) => { await fn(...a); await invalidate(); };
  const api: Api = { saveNotify: wrap(saveNotifications), saveNight: wrap(saveNight), addIp: wrap(addIp), removeIp: wrap(removeIp) };
  return <ShowSection key={JSON.stringify(q.data)} sec={sec} s={s} api={api} />;
}

/* ---------------- site real sem servidor (antes do banco) ---------------- */
function RealSection({ sec }: { sec: Sec }) {
  const { user } = useAuth();
  const { profile, loading } = useProfile();
  if (sec === "empresa") {
    return (
      <Card className="cn-rise" style={rise(1)} aria-label="Dados da conta">
        <div className="op-card-h"><div><h2>Dados da conta</h2><p>Como estão no cadastro. Para mudar, use Conta da empresa.</p></div>
          <Link to="/perfil" className="cn-btn cn-btn--sm">Abrir conta da empresa<ArrowRight aria-hidden /></Link></div>
        <div className="op-card-b">
          {loading ? <Skeleton height={140} /> : (
            <KeyRows rows={[
              { k: "Nome", v: profile?.full_name || "—" },
              { k: "Documento", v: profile?.document_number_masked || "—", mono: true },
              { k: "E-mail de acesso", v: user?.email ?? profile?.email ?? "—" },
              { k: "Telefone", v: profile?.phone || "—" },
              { k: "Situação do cadastro", v: STATUS_LABEL[profile?.account_status ?? ""] ?? "—" },
            ]} />
          )}
        </div>
      </Card>
    );
  }
  const map: Record<Exclude<Sec, "empresa">, { icon: JSX.Element; title: string; text: string; link?: { label: string; to: string } }> = {
    avisos: { icon: <Bell />, title: "Notificações", text: "Avisos por e-mail para a equipe (MED, envio aprovado, limite perto do fim, chave vencendo) ainda não existem. Os eventos em tempo real já saem pelos webhooks.", link: { label: "Configurar webhooks", to: "/integracoes?tab=webhooks" } },
    noturno: { icon: <Moon />, title: "Horário noturno", text: "O limite noturno (das 20h às 6h) entra junto com os envios Pix a terceiros, que ainda não existem. Hoje só há saques para a conta da empresa.", link: { label: "Ver taxas e limites", to: "/taxas" } },
    ips: { icon: <Globe />, title: "IPs liberados", text: "A lista de IPs por empresa entra quando a API pública da Sub abrir. As chaves de API atuais ainda não autenticam chamadas.", link: { label: "Chaves de API", to: "/integracoes?tab=keys" } },
    teste: { icon: <FlaskConical />, title: "Ambiente de teste", text: "O ambiente de teste (sandbox), com chaves próprias e simulador de pagamento e MED, ainda não existe. Por isso o seletor Produção/Teste no topo fica só em Produção.", link: { label: "Ler a documentação", to: "/integracoes?tab=api" } },
  };
  const m = map[sec];
  return (
    <Card pad className="cn-rise cf-notyet" aria-label={m.title}>
      <div className="flex items-center gap-3"><span className="cn-chipic" data-size="lg" aria-hidden>{m.icon}</span><h2 className="cf-h">{m.title}</h2><StatusChip tone="warn" className="ml-auto">Em implantação</StatusChip></div>
      <p className="cf-p">{m.text}</p>
      {m.link && <div><Button asChild size="sm" iconEnd={<ArrowRight aria-hidden />}><Link to={m.link.to}>{m.link.label}</Link></Button></div>}
    </Card>
  );
}

/* ---------------- vitrine e site real (com `api`, grava no servidor) ---------------- */
function ShowSection({ sec, s, api }: { sec: Sec; s: SubOpsShowcase["settings"] | Settings; api?: Api }) {
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const contracted = "nightContracted" in s ? s.nightContracted : s.night.limit;
  /** Site real: chama o servidor e mostra o erro; vitrine: só a mensagem. */
  const act = async (call: (() => Promise<unknown>) | null, local: () => void, msg: string) => {
    if (!call) { local(); toast.success(msg); return true; }
    try { await call(); toast.success(msg); return true; } catch (e) { toast.error(subErrorMessage(e)); return false; }
  };
  const [notify, setNotify] = useState<NotifyRule[]>(s.notify);
  const [emails, setEmails] = useState(s.notifyEmails.join(", "));
  const [hook, setHook] = useState(s.webhookUrl);
  const [night, setNight] = useState({ start: s.night.start, end: s.night.end, raw: s.night.limit ? s.night.limit.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "" });
  const [ips, setIps] = useState<IpRule[]>(s.ips);
  const [adding, setAdding] = useState(false);
  const [sandbox, setSandbox] = useState(true);
  const emailsErr = emails.split(",").map((x) => x.trim()).filter(Boolean).some((x) => !EMAIL_RE.test(x)) ? "Um dos e-mails está inválido. Separe por vírgula." : null;
  const hookErr = api ? null : !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(hook.trim()) ? "Só endereço https público." : null;
  const nightLimit = parseMoney(night.raw);

  const body = (() => {
    if (sec === "empresa") {
      const c = s.company;
      return (
        <Card className="cn-rise" style={rise(1)} aria-label="Dados da conta">
          <div className="op-card-h"><div><h2>Dados da conta</h2><p>Mudança de sócio ou endereço é por pedido com documento.</p></div>
            <Link to="/perfil" className="cn-btn cn-btn--sm">Conta da empresa<ArrowRight aria-hidden /></Link></div>
          <div className="op-card-b">
            <KeyRows rows={[
              { k: "Razão social", v: c.legalName }, { k: "Nome fantasia", v: c.tradeName }, { k: "CNPJ", v: c.cnpj, mono: true },
              { k: "E-mail financeiro", v: c.email }, { k: "Telefone", v: c.phone }, { k: "Endereço", v: c.address },
              { k: "KYB", v: <St tone="ok">{c.kyb}</St> }, { k: "Cliente desde", v: fmtDate(c.since) },
            ]} />
          </div>
        </Card>
      );
    }
    if (sec === "avisos") {
      return (
        <div className="op-grid op-grid--2">
          <Card className="cn-rise" style={rise(1)} aria-label="Notificações">
            <div className="op-card-h"><div><h2>O que avisar</h2><p>{api ? "Por e-mail para a equipe. Os eventos para o seu sistema saem pelos webhooks." : "Por e-mail para a equipe e por webhook para o seu sistema."}</p></div></div>
            <div className="op-card-b">
              <ul className="opcf-notify">
                <li data-head><span>Aviso</span><span>E-mail</span><span>{api ? "" : "Webhook"}</span></li>
                {notify.map((n) => (
                  <li key={n.id}>
                    <span><b>{n.label}</b><small>{n.desc}{n.event ? <> · <span className="op-id">{n.event}</span></> : null}</small></span>
                    <span><Switch aria-label={`${n.label} por e-mail`} checked={n.email} onCheckedChange={(v) => setNotify((l) => l.map((x) => (x.id === n.id ? { ...x, email: v } : x)))} /></span>
                    <span>{api ? null : n.event ? <Switch aria-label={`${n.label} por webhook`} checked={n.webhook} onCheckedChange={(v) => setNotify((l) => l.map((x) => (x.id === n.id ? { ...x, webhook: v } : x)))} /> : <span className="op-muted">—</span>}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card className="cn-rise" style={rise(2)} aria-label="Destinos">
            <div className="op-card-h"><div><h2>Para onde</h2><p>{api ? "Até 10 e-mails." : "Mudar o webhook pede a sua senha."}</p></div></div>
            <div className="op-card-b op-form">
              <Field label="E-mails que recebem" error={emailsErr} hint="Separe por vírgula.">{(c) => <Input {...c} value={emails} onChange={(e) => setEmails(e.target.value)} />}</Field>
              {!api && <Field label="Endereço do webhook" error={hookErr}>{(c) => <Input {...c} value={hook} onChange={(e) => setHook(e.target.value)} />}</Field>}
              {api && <Notice tone="info">A escolha fica gravada. O envio dos e-mails de aviso entra quando o envio de e-mail da CoinPag Sub for ligado.</Notice>}
              <Button variant="primary" disabled={!!emailsErr || !!hookErr}
                onClick={() => api
                  ? void act(() => api.saveNotify(notify, emails.split(",").map((x) => x.trim()).filter(Boolean)), () => undefined, "Avisos salvos.")
                  : (hook !== s.webhookUrl ? sensitive.confirm("Trocar o endereço do webhook dos avisos.", async () => { toast.success("Avisos salvos."); }) : toast.success("Avisos salvos."))}>Salvar avisos</Button>
              <Link to="/integracoes?tab=webhooks" className="op-small op-strong">Ver entregas e segredo dos webhooks</Link>
            </div>
          </Card>
        </div>
      );
    }
    if (sec === "noturno") {
      const err = nightLimit == null || nightLimit <= 0 ? "Informe o limite."
        : api ? (contracted != null && nightLimit > contracted ? `Acima de ${brl(contracted)} (o contratado) precisa de pedido em Taxas e limites.` : null)
        : nightLimit > 2_000_000 ? `Acima de ${brl(1_000_000)} precisa de pedido em Taxas e limites.` : null;
      return (
        <Card className="cn-rise" style={rise(1)} aria-label="Horário noturno">
          <div className="op-card-h"><div><h2>Horário noturno</h2><p>Golpes de Pix se concentram à noite. Neste horário vale um limite menor para envios.</p></div>{api && !s.night.limit ? <St tone="neutral">Sem limite definido</St> : <St tone="ok">Ligado</St>}</div>
          <div className="op-card-b op-form">
            <div className="opcf-night">
              <Field label="Começa às">{(c) => <Select {...c} value={night.start} onValueChange={(v) => setNight((n) => ({ ...n, start: v }))} options={["19:00", "20:00", "21:00", "22:00"].map((h) => ({ value: h, label: h }))} />}</Field>
              <Field label="Termina às">{(c) => <Select {...c} value={night.end} onValueChange={(v) => setNight((n) => ({ ...n, end: v }))} options={["05:00", "06:00", "07:00"].map((h) => ({ value: h, label: h }))} />}</Field>
              <Field label="Limite no período" error={err}>{(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={night.raw} onChange={(e) => setNight((n) => ({ ...n, raw: e.target.value.replace(/[^\d.,]/g, "") }))} />}</Field>
            </div>
            <Notice tone="info">{contracted != null
              ? <>Diminuir vale na hora. Aumentar acima do contratado ({brl(contracted)}) é pedido em <Link to="/taxas" className="op-strong">Taxas e limites</Link>.</>
              : <>A CoinPag Sub ainda não definiu o limite noturno contratado da sua empresa. O que você salvar aqui vale como teto dos envios no período.</>}</Notice>
            <div><Button variant="primary" disabled={!!err} onClick={() => sensitive.confirm(`Horário noturno das ${night.start} às ${night.end}, limite de ${brl(nightLimit ?? 0)}.`, async () => {
              await act(api ? () => api.saveNight(night.start, night.end, nightLimit ?? 0) : null, () => undefined, "Horário noturno salvo.");
            })}>Salvar horário</Button></div>
          </div>
        </Card>
      );
    }
    if (sec === "ips") {
      const prod = ips.filter((x) => x.env === "producao");
      const kind = (c: string) => (c.includes(":") ? "IPv6" : "IPv4") + (c.includes("/") ? `, faixa com ${c.includes(":") ? "vários" : String(2 ** (32 - Number(c.split("/")[1] || 32)))} endereços` : ", um endereço");
      // Tentativas bloqueadas vêm dos registros da API (banco 2); no site real ficam em Logs da API.
      const BLOCKED = api ? [] : [{ ip: "45.160.12.9", what: "2 tentativas em envios, credencial Worker de saques" }];
      return (
        <Grid cols="main" className="cn-rise">
          <Card aria-label="IPs liberados">
            <CardHead title={`IPs liberados${prod.length ? " em produção" : ""}`} description="Só chamadas vindas destes endereços são aceitas pela API."
              action={<Button size="sm" variant="primary" icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>Adicionar IP</Button>} />
            <table className="cf-tbl">
              <caption className="cn-sr">IPs liberados</caption>
              <thead><tr><th>Endereço ou faixa</th><th>Descrição</th><th className="cf-hide-m">Vale para</th><th className="cf-hide-m">Adicionado em</th><th><span className="cn-sr">Ações</span></th></tr></thead>
              <tbody>
                {ips.map((ip) => (
                  <tr key={ip.id}>
                    <td><Mono className="cf-ip">{ip.cidr}</Mono><small>{kind(ip.cidr)}</small></td>
                    <td>{ip.label}<small className="cf-only-m">{ip.env === "teste" ? "Teste" : "Produção"}, {ip.scope === "tudo" ? "todas as rotas" : "só rotas de dinheiro"}</small></td>
                    <td className="cf-hide-m"><span className="cf-tags"><LabelTag>{ip.env === "teste" ? "Teste" : "Produção"}</LabelTag><LabelTag>{ip.scope === "tudo" ? "Todas as rotas" : "Só dinheiro"}</LabelTag></span></td>
                    <td className="cf-hide-m">{fmtDate(ip.createdAt)}</td>
                    <td className="r">
                      <Menu label={`Ações do IP ${ip.cidr}`}>
                        <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => sensitive.confirm(`Remover ${ip.cidr} (${ip.label}). Chamadas desse endereço passam a ser recusadas.`, async () => {
                          await act(api ? () => api.removeIp(ip.id) : null, () => setIps((l) => l.filter((x) => x.id !== ip.id)), "IP removido.");
                        })}>Remover</MenuItem>
                      </Menu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="cn-card-foot"><span>{ips.length} de 20 entradas. Mudar a lista pede a sua senha.</span></div>
            <AddIpDialog open={adding} onOpenChange={setAdding} onAdd={(ip) => sensitive.confirm(`Liberar ${ip.cidr} (${ip.label}) em ${ip.env === "teste" ? "teste" : "produção"}.`, async () => {
              if (await act(api ? () => api.addIp(ip) : null, () => setIps((l) => [...l, ip]), "IP liberado.")) setAdding(false);
            })} />
          </Card>
          <aside className="cf-side" aria-label="Bloqueios">
            <Card aria-label="Bloqueados nas últimas 24 h">
              <CardHead title="Bloqueados nas últimas 24 h" description="Tentativas de fora da lista" action={<span className="cn-cnt" data-tone="bad">{BLOCKED.length}</span>} />
              <div className="cn-card-body">
                {api && <p className="cn-small cn-mut">As chamadas recusadas por IP aparecem em <Link to="/desenvolvedores/logs" className="op-strong">Logs da API</Link>.</p>}
                {BLOCKED.map((b) => (
                  <div key={b.ip} className="cf-blk">
                    <TileIcon icon={Ban} tone="bad" size="sm" />
                    <span className="min-w-0 flex-1"><Mono className="cf-ip">{b.ip}</Mono><small>{b.what}</small></span>
                    <Button size="sm" onClick={() => setAdding(true)}>Liberar</Button>
                  </div>
                ))}
                <Note tone="warn" icon={TriangleAlert}>Só libere um endereço que você reconhece. Na dúvida, pergunte a quem cuida dos servidores.</Note>
              </div>
            </Card>
            <Card pad aria-label="Envios protegidos">
              <div className="flex items-start gap-3"><TileIcon icon={ShieldCheck} tone="ok" /><div><b className="cf-h">Envios protegidos</b><p className="cn-small cn-mut" style={{ marginTop: 2 }}>Com a lista vazia, nenhuma rota de envio funciona em produção.</p></div></div>
            </Card>
          </aside>
        </Grid>
      );
    }
    return (
      <div className="op-grid op-grid--2">
        <Card className="cn-rise" style={rise(1)} aria-label="Ambiente de teste">
          <div className="op-card-h"><div><h2>Ambiente de teste</h2><p>Nada aqui move dinheiro de verdade. Dados de teste nunca aparecem em produção.</p></div><St tone={sandbox ? "ok" : "neutral"}>{sandbox ? "Ligado" : "Desligado"}</St></div>
          <div className="op-card-b op-form">
            <KeyRows rows={[
              { k: "client_id de teste", v: s.sandbox.clientId, mono: true },
              { k: "Chaves de teste", v: String(s.sandbox.keys) },
              { k: "Último uso", v: fmtAgo(s.sandbox.lastUse) },
              { k: "Endereço", v: "https://sandbox.api.coinpag.example/v1", mono: true },
            ]} />
            <div className="op-headrow">
              <Button variant="ghost" onClick={() => sensitive.confirm(sandbox ? "Desligar o ambiente de teste. As chaves de teste param de funcionar." : "Ligar o ambiente de teste.", async () => { setSandbox((v) => !v); toast.success(sandbox ? "Ambiente de teste desligado." : "Ambiente de teste ligado."); })}>{sandbox ? "Desligar" : "Ligar"}</Button>
              <Link to="/integracoes?tab=keys" className="cn-btn">Chaves de teste<ArrowRight aria-hidden /></Link>
            </div>
          </div>
        </Card>
        <Card className="cn-rise" style={rise(2)} aria-label="Simulador do sandbox">
          <div className="op-card-h"><div><h2>Simulador</h2><p>Pela API de teste, sem esperar um pagador de verdade.</p></div></div>
          <div className="op-card-b">
            <ul className="opeq-roles" style={{ margin: "0 calc(var(--cn-pad) * -1)" }}>
              <li><b>Pagar uma cobrança</b><span className="op-id">POST /v1/sandbox/cobrancas/{"{id}"}/pagar</span><p>Confirma o pagamento de qualquer valor e dispara o webhook.</p></li>
              <li><b>Simular MED</b><span className="op-id">POST /v1/sandbox/recebidos/{"{e2e}"}/med</span><p>Abre uma infração com prazo curto de 10 minutos.</p></li>
              <li><b>Fazer um envio falhar</b><span className="op-id">POST /v1/sandbox/envios/{"{id}"}/devolver</span><p>Simula a devolução pelo recebedor.</p></li>
            </ul>
          </div>
        </Card>
      </div>
    );
  })();

  return <>{body}{sensitive.dialog}</>;
}

function AddIpDialog({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: (ip: IpRule) => void }) {
  const [cidr, setCidr] = useState("");
  const [label, setLabel] = useState("");
  const [env, setEnv] = useState<IpRule["env"]>("producao");
  const [scope, setScope] = useState<IpRule["scope"]>("tudo");
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (open) { setCidr(""); setLabel(""); setEnv("producao"); setScope("tudo"); setTouched(false); } }, [open]);
  const err = ipProblem(cidr);
  const labelErr = label.trim().length < 3 ? "Dê um nome (ex.: servidor de produção)." : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" title="Liberar IP" description="IPv4, IPv6 ou faixa (CIDR)."
      onSubmit={(e) => { e.preventDefault(); setTouched(true); if (err || labelErr) return; onAdd({ id: `ip_${Date.now()}`, cidr: cidr.trim(), label: label.trim(), env, scope, createdAt: new Date().toISOString() }); }}
      footerLead="Pede a sua senha."
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" variant="primary">Liberar</Button></>}>
      <Field label="IP ou faixa" error={touched ? err : null}>{(c) => <Input {...c} value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="203.0.113.24 ou 203.0.113.0/24" className="cn-code" />}</Field>
      <Field label="Nome" error={touched ? labelErr : null}>{(c) => <Input {...c} value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="Servidor de produção" />}</Field>
      <div className="op-form-2">
        <Field label="Ambiente">{(c) => <Select {...c} value={env} onValueChange={(v) => setEnv(v as IpRule["env"])} options={[{ value: "producao", label: "Produção" }, { value: "teste", label: "Teste" }]} />}</Field>
        <Field label="Vale para">{(c) => <Select {...c} value={scope} onValueChange={(v) => setScope(v as IpRule["scope"])} options={[{ value: "tudo", label: "Todas as rotas" }, { value: "dinheiro", label: "Só rotas de dinheiro" }]} />}</Field>
      </div>
    </Dialog>
  );
}

