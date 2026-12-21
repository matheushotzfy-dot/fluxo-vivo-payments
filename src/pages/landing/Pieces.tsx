/**
 * Peças do painel DESENHADAS em HTML/CSS para a página pública (não são capturas nem ilustrações).
 * Todos os valores e nomes são exemplos; nada aqui lê o banco. Cada peça é `aria-hidden`: a frase ao lado já diz o que ela mostra.
 */
import { ArrowDownLeft, ArrowUpRight, Building2, Eye, Headset, KeyRound, ShieldAlert, Split } from "lucide-react";
import type { ReactNode } from "react";

/** "R$ 1.284.530,42" com o R$ menor e os centavos menores. */
export function Amount({ value, size = "md", sign }: { value: number; size?: "hero" | "lg" | "md" | "sm"; sign?: "+" | "-" }) {
  const [int, dec] = value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(",");
  return (
    <span className="lp-amt" data-size={size}>
      {sign && <span className="lp-amt-sign">{sign === "-" ? "−" : "+"}</span>}
      <span className="lp-amt-cur">R$</span>
      <span className="lp-amt-int">{int}</span>
      <span className="lp-amt-dec">,{dec}</span>
    </span>
  );
}

type Tone = "ok" | "warn" | "bad" | "run";
export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className="lp-st" data-tone={tone}><i />{children}</span>;

/** O topo: saldo da conta com entradas e saídas do dia. */
export function HeroPanel() {
  return (
    <div className="lp-hp" aria-hidden="true">
      <div className="lp-hp-bal">
        <div className="lp-hp-top">
          <span>Saldo disponível</span>
          <span className="lp-hp-eye"><Eye /></span>
          <span className="lp-hp-acct">Conta <b>004829</b></span>
        </div>
        <Amount value={1284530.42} size="hero" />
        <p className="lp-hp-sub"><span className="lp-up">+ R$ 525.292,50 hoje</span> Livre para transferir.</p>
        <div className="lp-hp-acts">
          <span className="lp-fbtn lp-fbtn--pri">Transferir</span>
          <span className="lp-fbtn">Cobrar</span>
          <span className="lp-fbtn">Saque em lote</span>
        </div>
        <div className="lp-hp-trio">
          <div><small>A liquidar</small><Amount value={345750.85} size="sm" /></div>
          <div><small>Bloqueado por MED</small><Amount value={18420} size="sm" /></div>
          <div><small>Subcontas ativas</small><b>193</b></div>
        </div>
      </div>
      <div className="lp-hp-feed">
        <p className="lp-hp-feed-t">Últimas transações</p>
        <Row dir="in" title="Pix recebido" sub="sc_0142, Loja Aurora" value={189.9} tone="ok" label="Concluído" />
        <Row dir="out" title="Pix enviado" sub="sc_0087, Mercado Ipê" value={12400} tone="ok" label="Concluído" />
        <Row dir="in" title="Pix recebido" sub="sc_0211, Studio Vento" value={47} tone="warn" label="Pendente" />
        <Row dir="out" title="Pix enviado" sub="sc_0211, Studio Vento" value={25000} tone="run" label="Processando" />
      </div>
    </div>
  );
}

function Row({ dir, title, sub, value, tone, label }: { dir: "in" | "out"; title: string; sub: string; value: number; tone: Tone; label: string }) {
  return (
    <div className="lp-row">
      <span className="lp-row-ic" data-dir={dir}>{dir === "in" ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
      <span className="lp-row-t"><b>{title}</b><small>{sub}</small></span>
      <Status tone={tone}>{label}</Status>
      <Amount value={value} size="sm" sign={dir === "in" ? "+" : "-"} />
    </div>
  );
}

/* ── peças de cada recurso ── */

export function PixPiece() {
  return (
    <div className="lp-pc lp-pc-pix" aria-hidden="true">
      <div className="lp-pc-card">
        <p className="lp-pc-k">Cobrança Pix</p>
        <Amount value={150} size="lg" />
        <p className="lp-pc-mono">00020126…5204 0000</p>
        <Status tone="ok">Paga às 20:10</Status>
      </div>
      <div className="lp-pc-card">
        <p className="lp-pc-k">Envio Pix</p>
        <Amount value={12400} size="lg" />
        <p className="lp-pc-mono">Chave CNPJ ••.•••.333/0001-••</p>
        <Status tone="run">Processando</Status>
      </div>
    </div>
  );
}

export function SubaccountsPiece() {
  const rows = [
    { id: "sc_0142", name: "Loja Aurora", v: 48210.35 },
    { id: "sc_0087", name: "Mercado Ipê", v: 12930.0 },
    { id: "sc_0211", name: "Studio Vento", v: 3870.55 },
  ];
  return (
    <div className="lp-pc lp-pc-list" aria-hidden="true">
      {rows.map((r) => (
        <div key={r.id} className="lp-pc-li">
          <span className="lp-pc-av"><Building2 /></span>
          <span className="lp-row-t"><b>{r.name}</b><small>{r.id}</small></span>
          <Amount value={r.v} size="sm" />
        </div>
      ))}
    </div>
  );
}

export function SplitPiece() {
  return (
    <div className="lp-pc lp-pc-split" aria-hidden="true">
      <div className="lp-pc-splitbar"><i style={{ width: "88%" }} /><i style={{ width: "12%" }} /></div>
      <div className="lp-pc-li"><span className="lp-dot" data-c="a" /><span className="lp-row-t"><b>Seller</b><small>sc_0142</small></span><Amount value={132} size="sm" /></div>
      <div className="lp-pc-li"><span className="lp-dot" data-c="b" /><span className="lp-row-t"><b>Sua gateway</b><small>conta principal</small></span><Amount value={18} size="sm" /></div>
      <span className="lp-pc-ic"><Split /></span>
    </div>
  );
}

export function MedPiece() {
  return (
    <div className="lp-pc lp-pc-med" aria-hidden="true">
      <div className="lp-pc-li">
        <span className="lp-pc-av" data-tone="bad"><ShieldAlert /></span>
        <span className="lp-row-t"><b>Infração Pix aberta</b><small>E1823612…41F9, R$ 890,00</small></span>
        <Status tone="warn">Vence em 6 dias</Status>
      </div>
      <div className="lp-pc-track"><i style={{ width: "40%" }} /></div>
      <div className="lp-pc-meta"><span>Aberta em 14/12</span><span>Prazo de defesa até 26/12</span></div>
    </div>
  );
}

export function WebhookPiece() {
  return (
    <pre className="lp-pc lp-pc-code" aria-hidden="true">
      <span className="k">POST</span> /webhooks/coinpag{"\n"}
      <span className="h">X-CoinPag-Event:</span> cobranca.paga{"\n"}
      <span className="h">X-CoinPag-Signature:</span>{"\n"}  t=1766250191,v1=9f2c…e41a
    </pre>
  );
}

export function SandboxPiece() {
  return (
    <div className="lp-pc lp-pc-env" aria-hidden="true">
      <div className="lp-pc-seg"><span>Produção</span><span data-on>Teste</span></div>
      <p className="lp-pc-band">Ambiente de teste. Nada aqui move dinheiro de verdade.</p>
      <p className="lp-pc-mono"><KeyRound /> cps_test_••••••••3f9a</p>
    </div>
  );
}

export function ManagerPiece() {
  return (
    <div className="lp-pc lp-pc-mgr" aria-hidden="true">
      <span className="lp-pc-av" data-round><Headset /></span>
      <span className="lp-row-t"><b>Gerente de conta</b><small><i className="lp-live" />Atende a sua empresa pelo painel</small></span>
    </div>
  );
}
