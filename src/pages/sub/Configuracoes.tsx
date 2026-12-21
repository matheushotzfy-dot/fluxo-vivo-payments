/**
 * Configurações (`/configuracoes`, docs/sub/especificacao.md §16): dados da conta, notificações por e-mail e
 * webhook, horário noturno, IPs liberados e ambiente de teste.
 *
 * Site real: "Dados da conta" lê o perfil (o que existe hoje; mudar é em Conta da empresa). Notificações por
 * e-mail, horário noturno, IPs por empresa e ambiente de teste ainda não existem no servidor e cada seção diz
 * isso, com o atalho para o que já dá para usar. Vitrine: tudo funcionando com dados de exemplo.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, Bell, FlaskConical, Globe, Moon, Plus, Trash2 } from "lucide-react";
import { Button, Card, CnRoot, Dialog, Field, Input, Notice, PageHeader, Select, Skeleton, Switch, Tabs } from "@/components/kit";
import { Seo } from "@/components/Seo";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { useOpsShowcase } from "@/features/sub/ops/useOpsShowcase";
import type { IpRule, NotifyRule, SubOpsShowcase } from "@/features/sub/ops/opsTypes";
import { EMAIL_RE } from "@/features/sub/ops/subcontaModel";
import { ipProblem } from "@/features/sub/ops/configModel";
import { fmtAgo, fmtDate, parseMoney } from "@/features/sub/ops/opsFormat";
import { KeyRows } from "@/features/sub/ops/SidePanel";
import { St, rise } from "@/features/sub/ops/OpsParts";
import "@/features/sub/ops/ops.css";

type Sec = "empresa" | "avisos" | "noturno" | "ips" | "teste";
const SECS: Array<{ value: Sec; label: string }> = [
  { value: "empresa", label: "Dados da conta" }, { value: "avisos", label: "Notificações" }, { value: "noturno", label: "Horário noturno" },
  { value: "ips", label: "IPs liberados" }, { value: "teste", label: "Ambiente de teste" },
];
const STATUS_LABEL: Record<string, string> = { approved: "Aprovada", pending: "Documentos pendentes", pending_review: "Em análise", rejected: "Reprovada", blocked: "Bloqueada" };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function Configuracoes() {
  const { data, loading } = useOpsShowcase();
  const real = !data && !loading;
  const [sec, setSec] = useState<Sec>("empresa");
  return (
    <CnRoot area="seller">
      <Seo title="Configurações | CoinPag Sub" description="Dados da empresa, IPs e avisos." path="/configuracoes" noindex />
      <main className="cn-page op-page">
        <PageHeader className="cn-rise" title="Configurações" subtitle="Dados da conta, avisos, horário noturno, IPs liberados e ambiente de teste." />
        <div className="opcf-tabs cn-rise"><Tabs label="Seções das configurações" value={sec} onChange={(v) => setSec(v as Sec)} items={SECS} /></div>
        {real ? <RealSection sec={sec} /> : !data ? <Card><div className="op-card-b" style={{ paddingTop: 22 }}><Skeleton height={220} /></div></Card> : <ShowSection sec={sec} data={data} />}
      </main>
    </CnRoot>
  );
}

/* ---------------- site real ---------------- */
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
    <Card className="cn-rise" style={rise(1)} aria-label={m.title}>
      <div className="op-card-h"><div className="op-cell-lead"><span className="cn-chipic" aria-hidden>{m.icon}</span><span><h2 style={{ fontSize: 15 }}>{m.title}</h2></span></div><St tone="warn">Em implantação</St></div>
      <div className="op-card-b"><p className="op-muted" style={{ maxWidth: "64ch", fontSize: 14 }}>{m.text}</p>
        {m.link && <Link to={m.link.to} className="cn-btn cn-btn--sm" style={{ marginTop: 16 }}>{m.link.label}<ArrowRight aria-hidden /></Link>}</div>
    </Card>
  );
}

/* ---------------- vitrine ---------------- */
function ShowSection({ sec, data }: { sec: Sec; data: SubOpsShowcase }) {
  const s = data.settings;
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [notify, setNotify] = useState<NotifyRule[]>(s.notify);
  const [emails, setEmails] = useState(s.notifyEmails.join(", "));
  const [hook, setHook] = useState(s.webhookUrl);
  const [night, setNight] = useState({ start: s.night.start, end: s.night.end, raw: s.night.limit.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) });
  const [ips, setIps] = useState<IpRule[]>(s.ips);
  const [adding, setAdding] = useState(false);
  const [sandbox, setSandbox] = useState(true);
  const emailsErr = emails.split(",").map((x) => x.trim()).filter(Boolean).some((x) => !EMAIL_RE.test(x)) ? "Um dos e-mails está inválido. Separe por vírgula." : null;
  const hookErr = !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(hook.trim()) ? "Só endereço https público." : null;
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
            <div className="op-card-h"><div><h2>O que avisar</h2><p>Por e-mail para a equipe e por webhook para o seu sistema.</p></div></div>
            <div className="op-card-b">
              <ul className="opcf-notify">
                <li data-head><span>Aviso</span><span>E-mail</span><span>Webhook</span></li>
                {notify.map((n) => (
                  <li key={n.id}>
                    <span><b>{n.label}</b><small>{n.desc}{n.event ? <> · <span className="op-id">{n.event}</span></> : null}</small></span>
                    <span><Switch aria-label={`${n.label} por e-mail`} checked={n.email} onCheckedChange={(v) => setNotify((l) => l.map((x) => (x.id === n.id ? { ...x, email: v } : x)))} /></span>
                    <span>{n.event ? <Switch aria-label={`${n.label} por webhook`} checked={n.webhook} onCheckedChange={(v) => setNotify((l) => l.map((x) => (x.id === n.id ? { ...x, webhook: v } : x)))} /> : <span className="op-muted">—</span>}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card className="cn-rise" style={rise(2)} aria-label="Destinos">
            <div className="op-card-h"><div><h2>Para onde</h2><p>Mudar o webhook pede a sua senha.</p></div></div>
            <div className="op-card-b op-form">
              <Field label="E-mails que recebem" error={emailsErr} hint="Separe por vírgula.">{(c) => <Input {...c} value={emails} onChange={(e) => setEmails(e.target.value)} />}</Field>
              <Field label="Endereço do webhook" error={hookErr}>{(c) => <Input {...c} value={hook} onChange={(e) => setHook(e.target.value)} />}</Field>
              <Button variant="primary" disabled={!!emailsErr || !!hookErr}
                onClick={() => (hook !== s.webhookUrl ? sensitive.confirm("Trocar o endereço do webhook dos avisos.", async () => { toast.success("Avisos salvos."); }) : toast.success("Avisos salvos."))}>Salvar avisos</Button>
              <Link to="/integracoes?tab=webhooks" className="op-small op-strong">Ver entregas e segredo dos webhooks</Link>
            </div>
          </Card>
        </div>
      );
    }
    if (sec === "noturno") {
      const err = nightLimit == null || nightLimit <= 0 ? "Informe o limite." : nightLimit > 2_000_000 ? `Acima de ${brl(1_000_000)} precisa de pedido em Taxas e limites.` : null;
      return (
        <Card className="cn-rise" style={rise(1)} aria-label="Horário noturno">
          <div className="op-card-h"><div><h2>Horário noturno</h2><p>Golpes de Pix se concentram à noite. Neste horário vale um limite menor para envios.</p></div><St tone="ok">Ligado</St></div>
          <div className="op-card-b op-form">
            <div className="opcf-night">
              <Field label="Começa às">{(c) => <Select {...c} value={night.start} onValueChange={(v) => setNight((n) => ({ ...n, start: v }))} options={["19:00", "20:00", "21:00", "22:00"].map((h) => ({ value: h, label: h }))} />}</Field>
              <Field label="Termina às">{(c) => <Select {...c} value={night.end} onValueChange={(v) => setNight((n) => ({ ...n, end: v }))} options={["05:00", "06:00", "07:00"].map((h) => ({ value: h, label: h }))} />}</Field>
              <Field label="Limite no período" error={err}>{(c) => <Input {...c} money prefix="R$" inputMode="decimal" value={night.raw} onChange={(e) => setNight((n) => ({ ...n, raw: e.target.value.replace(/[^\d.,]/g, "") }))} />}</Field>
            </div>
            <Notice tone="info">Diminuir vale na hora. Aumentar acima do contratado ({brl(s.night.limit)}) é pedido em <Link to="/taxas" className="op-strong">Taxas e limites</Link>.</Notice>
            <div><Button variant="primary" disabled={!!err} onClick={() => sensitive.confirm(`Horário noturno das ${night.start} às ${night.end}, limite de ${brl(nightLimit ?? 0)}.`, async () => { toast.success("Horário noturno salvo."); })}>Salvar horário</Button></div>
          </div>
        </Card>
      );
    }
    if (sec === "ips") {
      return (
        <Card className="cn-rise" style={rise(1)} aria-label="IPs liberados">
          <div className="op-card-h"><div><h2>IPs liberados</h2><p>Só estes endereços chamam a API. Lista vazia em produção = nenhum envio de Pix pela API funciona.</p></div>
            <Button size="sm" variant="soft" icon={<Plus />} onClick={() => setAdding(true)}>Liberar IP</Button></div>
          <div className="op-card-b">
            <ul className="opcf-ips">
              {ips.map((ip) => (
                <li key={ip.id}>
                  <span><code>{ip.cidr}</code><small>{ip.label}, desde {fmtDate(ip.createdAt)}</small></span>
                  <span className="op-pill-row"><span className="op-tag" data-tone={ip.env === "teste" ? "warn" : undefined}>{ip.env === "teste" ? "Teste" : "Produção"}</span><span className="op-tag">{ip.scope === "tudo" ? "Todas as rotas" : "Só rotas de dinheiro"}</span></span>
                  <Button size="sm" variant="ghost" icon={<Trash2 />} aria-label={`Remover ${ip.cidr}`}
                    onClick={() => sensitive.confirm(`Remover ${ip.cidr} (${ip.label}). Chamadas desse endereço passam a ser recusadas.`, async () => { setIps((l) => l.filter((x) => x.id !== ip.id)); toast.success("IP removido."); })}>Remover</Button>
                </li>
              ))}
            </ul>
            <Notice tone="warn" className="mt-4" title="Bloqueados nas últimas 24 h">2 chamadas de <span className="op-id">45.160.12.9</span> foram recusadas (fora da lista). Se for seu servidor, libere o IP.</Notice>
          </div>
          <AddIpDialog open={adding} onOpenChange={setAdding} onAdd={(ip) => sensitive.confirm(`Liberar ${ip.cidr} (${ip.label}) em ${ip.env === "teste" ? "teste" : "produção"}.`, async () => { setIps((l) => [...l, ip]); setAdding(false); toast.success("IP liberado."); })} />
        </Card>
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

