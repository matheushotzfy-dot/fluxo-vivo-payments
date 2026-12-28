/**
 * Documentação da API (aba Integrações > Documentação e /documentacao, a versão pública).
 * Só descreve o que existe: os webhooks (eventos, formato e assinatura iguais aos do worker) e a API Pix da Sub
 * (função `sub-api`): as rotas listadas vêm de `API_ROUTES`, a mesma lista que o servidor atende; o que ainda não
 * responde (MED, subcontas, split…) fica em "Ainda não disponível".
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpenText, Check, ExternalLink, KeyRound, Webhook } from "lucide-react";
import { Seo } from "@/components/Seo";
import { Button, Card, CardHead, Grid, StatusChip, TileIcon } from "@/components/kit";
import { SideRow } from "@/components/integrations/devParts";
import { IntegrationsHead } from "@/components/integrations/IntegrationsHead";
import { C, CodeBlock, CodeTabs, DocSection, Endpoint, Note, ParamList, Prose, Steps, Sub } from "@/components/integrations/docs/DocBlocks";
import { API_NOT_YET, API_REFERENCE, CHARGE_SNIPPET, SIGN_SNIPPET, TOKEN_SNIPPET } from "@/features/sub/apiDocs";
import {
  API_ERRORS, API_ERROR_EXAMPLE, NODE_RECEIVER, PAYMENT_EVENT_EXAMPLE, PAYMENT_FIELDS,
  PAYOUT_EVENT_EXAMPLE, PHP_RECEIVER, PYTHON_RECEIVER, RATE_LIMITS, SUB_EVENT_EXAMPLE, SUB_EVENT_FIELDS, WEBHOOK_HEADERS,
} from "@/components/integrations/docs/docsData";
import { EVENT_GROUPS, MAX_ATTEMPTS, RETRY_PLAN } from "@/components/integrations/webhookMeta";

export const DOC_SECTIONS = [
  { id: "comecar", label: "Comece aqui", group: "Primeiros passos" },
  { id: "autenticacao", label: "Autenticação", group: "Primeiros passos" },
  { id: "webhooks", label: "Webhooks", group: "Referência" },
  { id: "cobrancas", label: "API Pix", group: "Referência" },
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
                <SideRow lead={<TileIcon icon={KeyRound} tone="ok" size="sm" />} title="API Pix" sub="Cobranças, devoluções, envios, lotes, saldo e extrato, com ambiente de teste que não move dinheiro." end={<StatusChip tone="ok">No ar</StatusChip>} />
              </div>
            </Card>
            <Card aria-label="O que vem">
              <CardHead title="O que vem" description="Está no desenho e ainda não responde" />
              <div className="cn-card-body">
                <SideRow lead={<TileIcon icon={ArrowRight} tone="warn" size="sm" />} title="MED, subcontas e split pela API" sub="Hoje pelo painel. Veja a lista completa na seção API Pix." end={<StatusChip tone="warn">Em breve</StatusChip>} />
                <SideRow lead={<TileIcon icon={BookOpenText} tone="neutral" size="sm" />} title="Rotas da API" sub="Caminhos, permissões e quais movem dinheiro." end={<button type="button" className="cn-link" onClick={() => go("cobrancas")}>Ver</button>} />
              </div>
            </Card>
          </Grid>

          <DocSection id="autenticacao" title="Autenticação" status={{ label: "Disponível", tone: "ok" }} intro="A API usa credenciais da empresa, uma por sistema e por ambiente. Os webhooks não usam essas credenciais: eles usam a chave secreta de cada endpoint.">
            <Sub title="Sua credencial">
              <ParamList plain label="Partes da credencial" rows={[
                { name: "client_id", type: "cps_test_… / cps_live_…", desc: "Identifica a credencial e o ambiente: teste (simulador, nada sai de verdade) ou produção." },
                { name: "client_secret", type: "cpss_…", desc: "Troca por um token. Aparece uma única vez, quando você cria a credencial." },
                { name: "Segredo de assinatura", type: "cpsig_…", desc: "Assina as rotas que movem dinheiro (devolução, envio e lote). Também aparece uma vez só." },
                { name: "Permissões", desc: "Cada credencial só faz o que você marcou ao criar (cobrancas.ler, envios.escrever…)." },
              ]} />
            </Sub>
            <Sub title="1. Peça um token">
              <Prose>O token vale 1 hora. Mande o client_id e o client_secret em Basic, no endereço <C>{"<funções>/sub-api"}</C>.</Prose>
              <CodeBlock label="Token" code={TOKEN_SNIPPET} />
            </Sub>
            <Sub title="2. Chame a API">
              <Prose>Mande <C>Authorization: Bearer</C> com o token e, em todo <C>POST</C>, uma <C>Idempotency-Key</C> única.</Prose>
              <CodeBlock label="Criar cobrança" code={CHARGE_SNIPPET} />
            </Sub>
            <Sub title="3. Assine o que move dinheiro">
              <Prose>Devolução, envio e lote também levam <C>X-CPS-Timestamp</C> e <C>X-CPS-Signature</C>: HMAC-SHA256 em hexadecimal de <C>{"<timestamp>.<MÉTODO>.<caminho com query>.<sha256 do corpo>"}</C> com o segredo de assinatura. O caminho começa em <C>/v1/</C>. A janela é de 5 minutos e a mesma assinatura não vale duas vezes.</Prose>
              <CodeBlock label="Assinatura em Node.js" code={SIGN_SNIPPET} />
              <Note tone="warn" title="IPs liberados">Em produção, as rotas de dinheiro só aceitam chamadas dos IPs liberados em Configurações. Sem nenhum IP liberado, elas são recusadas com <C>ip_nao_liberado</C>.</Note>
              <Note tone="warn" title="Só no seu servidor">Nunca coloque os segredos no navegador, em app de celular ou em repositório. Se vazarem, revogue em Credenciais e crie outra.</Note>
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
              <Prose>O botão Enviar teste simula qualquer um desses eventos, com o mesmo formato do real e dados de exemplo, e coloca <C>"test": true</C> no corpo. Ignore esses no processamento de verdade. Um endpoint sem eventos escolhidos recebe todos.</Prose>
            </Sub>

            <Sub title="Formato do evento">
              <Prose>Os eventos da Sub (cobranças, Pix, devoluções, envios, lotes, MED e subcontas) têm sempre o mesmo envelope, e em <C>dados</C> vem o objeto no formato da API. Cada endpoint escolhe se recebe produção, teste ou os dois; o padrão é só produção.</Prose>
              <CodeBlock label="Cobrança paga, cobranca.paga" code={SUB_EVENT_EXAMPLE} />
              <ParamList label="Campos de um evento da Sub" rows={SUB_EVENT_FIELDS.map((f) => ({ name: f.name, type: f.type, desc: f.desc }))} />
              <Prose>Os eventos que já saem hoje (Pix pago, devolução, contestação e saque para a conta da empresa) usam o formato abaixo. Os de pagamento e de contestação têm o mesmo formato; os de saque trazem o valor, a taxa e o tipo do saque.</Prose>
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

          <DocSection id="cobrancas" title="API Pix" status={{ label: "Disponível", tone: "ok" }} intro="Como a sua gateway cria cobranças, devolve, envia Pix e acompanha o saldo pela API da CoinPag Sub.">
            <Note title="Ambiente de teste">Com a credencial <C>cps_test_</C> nada é cobrado nem enviado. A empresa recebe R$ 100.000,00 fictícios no primeiro token; cobrança de até R$ 10,00 é paga sozinha em segundos; envio de até R$ 10,00 conclui, de R$ 10,01 a R$ 20,00 falha depois e acima disso falha na hora.</Note>
            {API_REFERENCE.map((g) => (
              <Sub key={g.id} title={g.title}>
                <Prose>{g.text}</Prose>
                <div className="dc-endpoints">
                  {g.routes.map((r) => <Endpoint key={r.method + r.path} method={r.method as "GET" | "POST"} path={r.path} desc={`${r.desc}${r.money ? " (move dinheiro: assinatura e IP liberado)" : ""}${r.scope ? `. Permissão ${r.scope}` : ""}`} />)}
                </div>
              </Sub>
            ))}
            <Sub title="Idempotência">
              <Prose>Todo <C>POST</C> exige o cabeçalho <C>Idempotency-Key</C> (de 10 a 64 caracteres; recomendamos um UUID). A mesma chave com o mesmo corpo devolve a resposta original com <C>Idempotent-Replayed: true</C>; com corpo diferente, 409. Num envio de Pix, isso garante que uma queda de conexão não manda o dinheiro duas vezes: em erro 5XX, consulte o envio antes de tentar de novo, com a MESMA chave. Valores vão em centavos.</Prose>
            </Sub>
            <Sub title="Ainda não disponível">
              <ul className="dc-bullets">{API_NOT_YET.map((x) => <li key={x}>{x}</li>)}</ul>
            </Sub>
          </DocSection>

          <DocSection id="erros" title="Erros e limites" status={{ label: "Disponível", tone: "ok" }} intro="Valem para a API Pix. As mensagens vêm em português; o código é o que não muda.">
            <Sub title="Formato do erro">
              <Prose>Todo erro vem no mesmo envelope. Guarde o <C>request_id</C>: o suporte usa ele para achar a chamada.</Prose>
              <CodeBlock label="Regra de negócio, 422" code={API_ERROR_EXAMPLE} />
            </Sub>
            <Sub title="Códigos de erro">
              <ParamList label="Códigos de erro" rows={API_ERRORS.map(([http, code, when]) => ({ name: code, type: `HTTP ${http}`, desc: when }))} />
            </Sub>
            <Sub title="Limites de chamadas">
              <ParamList label="Limites de chamadas" rows={RATE_LIMITS.map(([name, limit, why]) => ({ name, desc: `${limit}. ${why}` }))} />
              <Prose>Toda resposta traz <C>RateLimit-Limit</C>, <C>RateLimit-Remaining</C> e <C>RateLimit-Reset</C>. Ao passar do limite, a resposta é 429 com <C>Retry-After</C>. Gateways grandes podem pedir aumento ao gerente.</Prose>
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
