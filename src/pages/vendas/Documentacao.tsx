/**
 * Documentação da API (aba Integrações > Documentação e /documentacao, a versão pública).
 * Só descreve o que existe: os webhooks (eventos, formato e assinatura iguais aos do worker) e as chaves.
 * A API Pix da sub (cobranças, envios, saldo, extrato, MED; desenho em docs/sub/api.md) aparece só como prévia
 * "Em breve": nenhuma dessas rotas existe no servidor ainda.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpenText, Check, ExternalLink, KeyRound, Webhook } from "lucide-react";
import { Seo } from "@/components/Seo";
import { Button, Card, CardHead, Grid, StatusChip, TileIcon } from "@/components/kit";
import { SideRow } from "@/components/integrations/devParts";
import { IntegrationsHead } from "@/components/integrations/IntegrationsHead";
import { C, CodeBlock, CodeTabs, DocSection, Endpoint, Note, ParamList, Prose, Steps, Sub } from "@/components/integrations/docs/DocBlocks";
import {
  API_ERRORS, API_ERROR_EXAMPLE, API_PREVIEW, NODE_RECEIVER, PAYMENT_EVENT_EXAMPLE, PAYMENT_FIELDS,
  PAYOUT_EVENT_EXAMPLE, PHP_RECEIVER, PYTHON_RECEIVER, RATE_LIMITS, WEBHOOK_HEADERS,
} from "@/components/integrations/docs/docsData";
import { EVENT_GROUPS, MAX_ATTEMPTS, RETRY_PLAN } from "@/components/integrations/webhookMeta";

export const DOC_SECTIONS = [
  { id: "comecar", label: "Comece aqui", group: "Primeiros passos" },
  { id: "autenticacao", label: "Autenticação", group: "Primeiros passos" },
  { id: "webhooks", label: "Webhooks", group: "Referência" },
  { id: "cobrancas", label: "API Pix (prévia)", group: "Referência" },
  { id: "erros", label: "Erros e limites", group: "Referência" },
  { id: "valores", label: "Valores e taxas", group: "Referência" },
] as const;
const NAV_GROUPS = ["Primeiros passos", "Referência"] as const;

type SectionId = (typeof DOC_SECTIONS)[number]["id"];

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Marca como ativa a seção que está na parte de cima da tela. */
function useActiveSection(): [SectionId, (id: SectionId) => void] {
  const [active, setActive] = useState<SectionId>(DOC_SECTIONS[0].id);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const seen = new Set<string>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) seen.add(e.target.id); else seen.delete(e.target.id); }
      const first = DOC_SECTIONS.find((s) => seen.has(s.id));
      if (first) setActive(first.id);
    }, { rootMargin: "-12% 0px -70% 0px" });
    for (const s of DOC_SECTIONS) { const el = document.getElementById(s.id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, []);

  const go = useCallback((id: SectionId) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1) as SectionId;
    if (hash && DOC_SECTIONS.some((s) => s.id === hash)) window.setTimeout(() => go(hash), 150);
  }, [go]);

  return [active, go];
}

export default function Documentacao({ standalone = false }: { standalone?: boolean }) {
  const [active, go] = useActiveSection();

  const nav = (
    <nav aria-label="Seções da documentação" className="dc-nav">
      {NAV_GROUPS.map((g) => (
        <div key={g} className="dc-nav-group">
          <p className="dc-nav-title">{g}</p>
          <ul>
            {DOC_SECTIONS.filter((s) => s.group === g).map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => go(s.id)} aria-current={active === s.id ? "true" : undefined}>{s.label}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!standalone && (
        <div className="dc-nav-group">
          <p className="dc-nav-title">Atalhos</p>
          <ul>
            <li><Link to="/integracoes?tab=webhooks">Webhooks</Link></li>
            <li><Link to="/integracoes?tab=keys">Chaves de API</Link></li>
            <li><Link to="/desenvolvedores/logs">Logs da API</Link></li>
          </ul>
        </div>
      )}
    </nav>
  );

  return (
    <>
      {!standalone && <Seo title="Documentação da API | CoinPag Sub" description="Como receber eventos por webhook e a prévia da API Pix para gateways." path="/integracoes?tab=api" noindex />}
      {!standalone && (
        <IntegrationsHead title="Documentação"
          subtitle="Guia de integração, exemplos prontos e a referência da API. Hoje funcionam os webhooks; a API Pix está em implantação."
          actions={<Button asChild icon={<ExternalLink aria-hidden />}><a href="/documentacao" target="_blank" rel="noopener noreferrer">Abrir em nova aba</a></Button>} />
      )}

      <div className="dc-layout cn-rise" style={{ "--d": 2 } as React.CSSProperties}>
        {nav}

        <div className="dc-main">
          <section id="comecar" aria-labelledby="comecar-title" className="cn-card dc-hero">
            <div className="dc-hero-l">
              <div className="flex items-start gap-3"><StatusChip tone="or" plain>Comece aqui</StatusChip><span className="cn-small cn-mut">Webhooks no ar desde já, API Pix em implantação</span></div>
              <h2 id="comecar-title">Do endpoint ao primeiro webhook em três passos</h2>
              <p className="dc-hero-p">Cada Pix pago, devolução e saque chega no servidor da sua gateway, assinado. Comece por aqui.</p>
              <ol className="dc-hsteps">
                <li><b><Check aria-hidden /></b><div><strong>Cadastre o endereço</strong><span>Em Webhooks, Novo endpoint: cole a URL <C>https</C> do seu servidor e escolha os eventos.</span></div></li>
                <li data-now><b>2</b><div><strong>Guarde a chave e confira a assinatura</strong><span>A chave <C>whsec_</C> aparece uma vez. Use o exemplo ao lado para validar o <C>X-CoinPag-Signature</C>.</span></div></li>
                <li><b>3</b><div><strong>Envie um teste</strong><span>No endpoint, aba Eventos: escolha um evento e veja a resposta do seu servidor.</span></div></li>
              </ol>
              <div className="dc-hero-acts">
                <Button asChild variant={standalone ? "soft" : "primary"} iconEnd={<ArrowRight aria-hidden />}><Link to="/integracoes?tab=webhooks">Cadastrar endpoint</Link></Button>
                <Button icon={<BookOpenText aria-hidden />} onClick={() => go("webhooks")}>Ver a referência</Button>
              </div>
            </div>
            <div className="dc-hero-r">
              <CodeTabs label="Linguagem do exemplo" tabs={[
                { id: "node", label: "Node.js", code: NODE_RECEIVER },
                { id: "python", label: "Python", code: PYTHON_RECEIVER },
                { id: "php", label: "PHP", code: PHP_RECEIVER },
              ]} />
            </div>
          </section>

          <Grid cols="2">
            <Card aria-label="O que já funciona">
              <CardHead title="O que já funciona" description="Pode integrar hoje" />
              <div className="cn-card-body">
                <SideRow lead={<TileIcon icon={Webhook} tone="ok" size="sm" />} title="Webhooks assinados" sub={`Pix pago, devolução, chargeback e saque. Até ${MAX_ATTEMPTS} tentativas por entrega.`} end={<StatusChip tone="ok">No ar</StatusChip>} />
                <SideRow lead={<TileIcon icon={KeyRound} tone="neutral" size="sm" />} title="Credenciais de API" sub="Já dá para criar e guardar. Passam a valer quando a API abrir." end={<StatusChip>Pronto</StatusChip>} />
              </div>
            </Card>
            <Card aria-label="O que vem">
              <CardHead title="O que vem" description="Desenho da API, pode mudar antes de abrir" />
              <div className="cn-card-body">
                <SideRow lead={<TileIcon icon={ArrowRight} tone="warn" size="sm" />} title="Cobranças e envios Pix" sub="Criar cobrança, enviar Pix, lotes, saldo e extrato pelo seu servidor." end={<StatusChip tone="warn">Em breve</StatusChip>} />
                <SideRow lead={<TileIcon icon={BookOpenText} tone="neutral" size="sm" />} title="Prévia das rotas" sub="Caminhos, campos e códigos de erro previstos." end={<button type="button" className="cn-link" onClick={() => go("cobrancas")}>Ver</button>} />
              </div>
            </Card>
          </Grid>

          <DocSection id="autenticacao" title="Autenticação" intro="As chaves de API vão identificar o servidor da sua gateway na API Pix. Os webhooks não usam essas chaves: eles usam a chave secreta de cada endpoint.">
            <Sub title="Suas chaves">
              <ParamList plain label="Sobre as chaves de API" rows={[
                { name: "Chave pública", type: "pk_live_…", desc: "Identifica a chave. Pode aparecer em logs." },
                { name: "Chave secreta", type: "sk_live_…", desc: "Autentica as chamadas. Aparece uma única vez, quando você cria a chave." },
                { name: "Validade", desc: "Cada chave vale 90 dias. Em Chaves de API você vê quanto falta." },
                { name: "Limite", desc: "Até 5 chaves por conta. Pausar bloqueia a chave sem apagar. Revogar é definitivo." },
              ]} />
            </Sub>
            <Sub title="Como enviar a chave">
              <Prose>Mande a chave secreta em um destes cabeçalhos. Os dois funcionam do mesmo jeito.</Prose>
              <CodeBlock label="Cabeçalho" code={`Authorization: Bearer sk_live_suachave\n# ou\nX-API-Key: sk_live_suachave`} />
              <Note tone="warn" title="Só no seu servidor">Nunca coloque a chave secreta no navegador, em app de celular ou em repositório. Se ela vazar, revogue em Credenciais de API e crie outra.</Note>
            </Sub>
          </DocSection>

          <DocSection id="webhooks" title="Webhooks" status={{ label: "Disponível", tone: "ok" }} intro="Quando algo acontece na conta, a CoinPag Sub envia um POST com JSON para o endereço que você cadastrou. Cada envio vai assinado, para você ter certeza de que veio da CoinPag Sub.">
            <Sub title="Eventos">
              {EVENT_GROUPS.map((g) => (
                <div key={g.label} className="dc-group">
                  <p className="dc-group-label">{g.label}</p>
                  <ParamList label={g.label} rows={g.events.map((e) => ({ name: e.key, desc: `${e.label}. ${e.hint}.` }))} />
                </div>
              ))}
              <Prose>O botão Enviar teste simula qualquer um desses eventos, com o mesmo formato do real e dados de exemplo, e coloca <C>"test": true</C> no corpo. Ignore esses no seu sistema de pedidos. Um endpoint sem eventos escolhidos recebe todos.</Prose>
            </Sub>

            <Sub title="Formato do evento">
              <Prose>Eventos de pagamento e de chargeback têm o mesmo formato. Os de saque trazem o valor, a taxa e o tipo do saque.</Prose>
              <CodeBlock label="Pagamento aprovado, payment.approved" code={PAYMENT_EVENT_EXAMPLE} />
              <ParamList label="Campos de um evento de pagamento" rows={PAYMENT_FIELDS.map((f) => ({ name: f.name, type: f.type, desc: f.desc }))} />
              <CodeBlock label="Saque aprovado, payout.approved" code={PAYOUT_EVENT_EXAMPLE} />
            </Sub>

            <Sub title="Cabeçalhos de cada chamada">
              <ParamList label="Cabeçalhos do webhook" rows={WEBHOOK_HEADERS.map(([name, desc]) => ({ name, desc }))} />
            </Sub>

            <Sub title="Conferir a assinatura">
              <Prose>A assinatura é um HMAC-SHA256 em hexadecimal do texto <C>{"<t>.<corpo>"}</C>. A chave é o segredo do endpoint, exatamente como aparece, com o <C>whsec_</C> no começo. Calcule sobre o corpo como ele chegou, antes de converter em objeto.</Prose>
              <Steps items={[
                { title: "Leia t e v1", body: <>O cabeçalho vem como <C>t=1732482632,v1=ab12…</C>. O <C>t</C> é a hora do envio e o <C>v1</C> é a assinatura.</> },
                { title: "Monte o texto assinado", body: <>Junte <C>t</C>, um ponto e o corpo bruto da requisição.</> },
                { title: "Calcule e compare", body: "Gere o HMAC-SHA256 com a chave secreta e compare com o v1 em tempo constante." },
                { title: "Recuse envios velhos", body: "Se o t tiver mais de 5 minutos, trate como inválido. Isso barra repetições de um envio capturado." },
              ]} />
              <CodeTabs label="Linguagem do exemplo" tabs={[
                { id: "node", label: "Node.js", code: NODE_RECEIVER },
                { id: "python", label: "Python", code: PYTHON_RECEIVER },
                { id: "php", label: "PHP", code: PHP_RECEIVER },
              ]} />
              <Note tone="warn" title="Compare em tempo constante">Use <C>timingSafeEqual</C> no Node.js, <C>compare_digest</C> no Python e <C>hash_equals</C> no PHP. Comparar com == revela a assinatura aos poucos.</Note>
            </Sub>

            <Sub title="Entrega e novas tentativas">
              <ParamList plain label="Regras de entrega" rows={[
                { name: "Resposta esperada", desc: "Qualquer status 2xx em até 10 segundos. Outro status, erro ou demora contam como falha." },
                { name: "Novas tentativas", desc: `Até ${MAX_ATTEMPTS} tentativas no total, esperando ${RETRY_PLAN} entre elas. Depois disso a entrega fica como falhou e aparece em Webhooks, na aba Entregas.` },
                { name: "Endereço", desc: "Só https e público. localhost, redes internas e IPs privados não são aceitos." },
                { name: "Redirecionamentos", desc: "Não são seguidos. Cadastre o endereço final." },
                { name: "Repetidos", desc: "O mesmo evento pode chegar mais de uma vez. Use o X-CoinPag-Delivery para ignorar o que você já tratou." },
                { name: "Ordem", desc: "A ordem de chegada pode variar, principalmente quando há nova tentativa. Use o created_at do evento para decidir." },
              ]} />
            </Sub>

            <Sub title="Boas práticas">
              <ul className="dc-bullets">
                <li>Responda 2xx logo e processe o resto em segundo plano.</li>
                <li>Guarde a chave secreta em uma variável de ambiente, nunca no código.</li>
                <li>Se suspeitar de vazamento, gire a chave em Webhooks. A anterior para de valer na hora.</li>
                <li>Trate o evento de forma idempotente: receber duas vezes não pode liberar dois pedidos.</li>
              </ul>
            </Sub>
          </DocSection>

          <DocSection id="cobrancas" title="API Pix (prévia)" status={{ label: "Em breve", tone: "wait" }} intro="Como a sua gateway vai criar cobranças, enviar Pix e acompanhar o saldo pela API da CoinPag Sub.">
            <Note tone="warn" title="Ainda não está no ar">Nenhuma rota desta seção responde hoje. É o desenho da API e os caminhos, campos e códigos podem mudar antes da abertura. Para saber quando um Pix entrou ou um saque saiu, use os webhooks acima.</Note>
            {API_PREVIEW.map((g) => (
              <Sub key={g.id} title={g.title}>
                <Prose>{g.text}</Prose>
                <div className="dc-endpoints">
                  {g.routes.map((r) => <Endpoint key={r.method + r.path} method={r.method} path={r.path} desc={r.money ? `${r.desc} (move dinheiro)` : r.desc} />)}
                </div>
              </Sub>
            ))}
            <Sub title="Idempotência">
              <Prose>Todo <C>POST</C> vai exigir o cabeçalho <C>Idempotency-Key</C> (de 10 a 64 caracteres; recomendamos um UUID). A mesma chave com o mesmo corpo devolve a resposta original, sem criar nada de novo. Num envio de Pix, isso garante que uma queda de conexão não manda o dinheiro duas vezes. Valores vão em centavos.</Prose>
            </Sub>
          </DocSection>

          <DocSection id="erros" title="Erros e limites" status={{ label: "Em breve", tone: "wait" }} intro="Valem para a API Pix, quando ela abrir. As mensagens vêm em português; o código é o que não muda.">
            <Sub title="Formato do erro">
              <Prose>Todo erro vem no mesmo envelope. Guarde o <C>request_id</C>: o suporte usa ele para achar a chamada.</Prose>
              <CodeBlock label="Regra de negócio, 422" code={API_ERROR_EXAMPLE} />
            </Sub>
            <Sub title="Códigos de erro">
              <ParamList label="Códigos de erro" rows={API_ERRORS.map(([http, code, when]) => ({ name: code, type: `HTTP ${http}`, desc: when }))} />
            </Sub>
            <Sub title="Limites de chamadas">
              <ParamList label="Limites de chamadas" rows={RATE_LIMITS.map(([name, limit, why]) => ({ name, desc: `${limit}. ${why}` }))} />
              <Prose>Ao passar do limite, a resposta é 429 com o cabeçalho <C>Retry-After</C>. Valores propostos, a ajustar antes da abertura; gateways grandes podem pedir aumento ao gerente.</Prose>
            </Sub>
          </DocSection>

          <DocSection id="valores" title="Valores e taxas">
            <ParamList plain label="Valores e taxas" rows={[
              { name: "Centavos", desc: <>Na API e nos webhooks, todo valor vem em centavos. <C>4990</C> é R$ 49,90. O painel mostra em reais.</> },
              { name: "Valor líquido", desc: <>O <C>net_amount_cents</C> é o que sobra para a sua conta depois das taxas. As taxas ficam em Taxas e limites.</> },
              { name: "Saques", desc: <>Hoje o saque para a conta da empresa é pedido no painel, em Transferir, e você recebe os eventos <C>payout.approved</C> e <C>payout.rejected</C> por webhook.</> },
            ]} />
          </DocSection>
        </div>
      </div>
    </>
  );
}
