import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BalanceCard, BalanceUp, Button, GlassChip, Icon, Money, ToastCard, formatBRL } from "@/components/kit";
import { HERO_FACTS, SALE } from "./siteData";

/**
 * Topo da página: cena marinho com profundidade e a venda acontecendo.
 * O celular mostra o checkout gerando o Pix e aprovando; o aviso entra; o saldo de exemplo sobe o líquido da venda.
 * Tudo é exemplo (avisado na cena) e não lê nada. Com movimento reduzido a cena fica parada no fim.
 */

type Phase = "form" | "pix" | "paid";
const TIMING: Record<Phase, number> = { form: 1700, pix: 2900, paid: 5200 };
const NEXT: Record<Phase, Phase> = { form: "pix", pix: "paid", paid: "form" };

/** React 18 não conhece `inert`: passa como atributo cru (a cena é enfeite, nada nela recebe foco). */
export const INERT = { inert: "" } as Record<string, string>;

export const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Conta de 0 até o valor em ~900ms (uma vez por mudança). */
function useCountTo(target: number, still: boolean) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (still || typeof requestAnimationFrame === "undefined") { setValue(target); from.current = target; return undefined; }
    const start = from.current;
    if (start === target) return undefined;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min((now - t0) / 900, 1);
      const eased = 1 - Math.pow(1 - k, 3);
      setValue(Math.round((start + (target - start) * eased) * 100) / 100);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, still]);
  return value;
}

/** QR Code desenhado (não é um código de verdade): módulos fixos em volta dos três olhos. */
const QR_CELLS = (() => {
  const n = 21, cells: [number, number][] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const eye = (x: number, y: number) => x < 8 && y < 8 || x > n - 9 && y < 8 || x < 8 && y > n - 9;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!eye(x, y) && rnd() > 0.52) cells.push([x, y]);
  return cells;
})();

function QrArt() {
  const eye = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x + 0.5} y={y + 0.5} width="6" height="6" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x={x + 2} y={y + 2} width="3" height="3" rx="0.9" fill="currentColor" />
    </g>
  );
  return (
    <svg viewBox="0 0 21 21" className="ld-qr" aria-hidden>
      {QR_CELLS.map(([x, y]) => <rect key={`${x}.${y}`} x={x + 0.12} y={y + 0.12} width=".76" height=".76" rx=".28" fill="currentColor" />)}
      {eye(0, 0)}{eye(14, 0)}{eye(0, 14)}
      <g transform="translate(10.5 10.5) rotate(45) translate(-2 -2)"><rect width="4" height="4" rx="1" fill="#fff" /><rect x=".8" y=".8" width="2.4" height="2.4" rx=".7" fill="#1B5BFF" /></g>
    </svg>
  );
}

function PhoneCheckout({ phase }: { phase: Phase }) {
  return (
    <div className="ld-phone" data-phase={phase}>
      <div className="ld-phone-notch" />
      <div className="ld-phone-screen">
        <div className="ld-pk-prod">
          <span className="ld-pk-thumb"><Icon name="chart" size={18} /></span>
          <div><b>{SALE.product}</b><small>Curso online com área de membros</small></div>
        </div>
        <div className="ld-pk-price"><Money size="lg" value={SALE.price} /></div>
        <div className="ld-pk-stage">
          <div className="ld-pk-pane" data-pane="form">
            <div className="ld-pk-methods"><span data-on><Icon name="pix" size={16} />Pix</span><span><Icon name="card" size={16} />Cartão</span><span><Icon name="boleto" size={16} />Boleto</span></div>
            <div className="ld-pk-field"><small>Nome</small><b>Mariana Costa</b></div>
            <div className="ld-pk-field"><small>E-mail</small><b>mariana@exemplo.com</b></div>
            <div className="ld-pk-pay"><Icon name="pix" size={17} />Pagar com Pix</div>
          </div>
          <div className="ld-pk-pane" data-pane="pix">
            <div className="ld-pk-qr"><QrArt /></div>
            <div className="ld-pk-copy"><span>00020126580014br.gov.bcb.pix…</span><b>Copiar</b></div>
            <p className="ld-pk-wait"><i />Aguardando o pagamento</p>
          </div>
          <div className="ld-pk-pane" data-pane="paid">
            <span className="ld-pk-ok"><Icon name="check" size={30} /></span>
            <b>Pagamento aprovado</b>
            <small>O acesso vai para o e-mail da compra.</small>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HeroScene({ onSignup, onLogin }: { onSignup: () => void; onLogin: () => void }) {
  const [still] = useState(reducedMotion);
  const [phase, setPhase] = useState<Phase>(still ? "paid" : "form");
  const [sales, setSales] = useState(still ? 1 : 0);
  const stage = useRef<HTMLElement>(null);
  const visible = useRef(true);

  // A venda em laço, só enquanto o topo aparece e a aba está visível.
  useEffect(() => {
    if (still) return undefined;
    let timer = 0;
    const tick = (p: Phase) => {
      timer = window.setTimeout(() => {
        if (!visible.current || document.visibilityState !== "visible") { tick(p); return; }
        const next = NEXT[p];
        setPhase(next);
        if (next === "paid") setSales((n) => n + 1);
        tick(next);
      }, TIMING[p]);
    };
    tick("form");
    return () => window.clearTimeout(timer);
  }, [still]);

  // Profundidade: as camadas seguem o ponteiro e a rolagem (variáveis CSS, sem renderizar de novo).
  useEffect(() => {
    const el = stage.current;
    if (!el || still) return undefined;
    let raf = 0;
    let px = 0, py = 0;
    const paint = () => {
      raf = 0;
      const h = el.offsetHeight || 1;
      const sy = Math.min(Math.max(window.scrollY / h, 0), 1);
      el.style.setProperty("--px", px.toFixed(3));
      el.style.setProperty("--py", py.toFixed(3));
      el.style.setProperty("--sy", sy.toFixed(3));
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      px = ((e.clientX - r.left) / r.width) * 2 - 1;
      py = ((e.clientY - r.top) / r.height) * 2 - 1;
      queue();
    };
    const onLeave = () => { px = 0; py = 0; queue(); };
    const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; }) : null;
    io?.observe(el);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", queue, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      io?.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", queue);
    };
  }, [still]);

  const balance = useCountTo(Math.round((SALE.balance + sales * SALE.net) * 100) / 100, still);
  const today = Math.round(sales * SALE.net * 100) / 100;

  return (
    <section ref={stage} className="ld-hero" aria-labelledby="ld-hero-title" style={{ "--px": 0, "--py": 0, "--sy": 0 } as CSSProperties}>
      <div className="ld-hero-sky" aria-hidden>
        <svg className="ld-hero-mark" viewBox="0 0 400 400">
          <defs>
            <linearGradient id="ld-mk-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#57C7FF" stopOpacity=".55" /><stop offset="1" stopColor="#1B5BFF" stopOpacity="0" /></linearGradient>
            <linearGradient id="ld-mk-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".16" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          </defs>
          <g transform="rotate(45 200 200)">
            <rect x="62" y="62" width="128" height="128" rx="38" fill="url(#ld-mk-b)" />
            <rect x="210" y="62" width="128" height="128" rx="64" fill="none" stroke="#8BDBFF" strokeOpacity=".28" strokeWidth="1.4" />
            <rect x="62" y="210" width="128" height="128" rx="38" fill="url(#ld-mk-a)" />
            <rect x="210" y="210" width="128" height="128" rx="38" fill="none" stroke="#fff" strokeOpacity=".12" strokeWidth="1.4" />
          </g>
        </svg>
        <span className="ld-hero-orb ld-hero-orb--a" />
        <span className="ld-hero-orb ld-hero-orb--b" />
        <svg className="ld-hero-waves" viewBox="0 0 1400 260" preserveAspectRatio="none">
          <path d="M0 170C220 120 420 230 700 170S1180 90 1400 140" fill="none" stroke="#8BDBFF" strokeOpacity=".22" strokeWidth="1.2" />
          <path d="M0 205C260 160 460 260 720 205S1180 130 1400 180" fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth="1" />
        </svg>
      </div>

      <div className="ld-hero-in">
        <div className="ld-hero-copy">
          <GlassChip>Gateway de pagamentos para produtos digitais</GlassChip>
          <h1 id="ld-hero-title" className="cn-display">Checkout, área de membros e saque por Pix numa conta só.</h1>
          <p className="ld-hero-lead">
            A CoinPag cobra em Pix, cartão em até 12x e boleto, libera o curso para o e-mail da compra, divide a venda com coprodutor e afiliado e avisa o seu servidor a cada venda.
          </p>
          <div className="ld-hero-cta">
            <Button variant="white" size="lg" bubble icon={<Icon name="arrow-right" />} onClick={onSignup}>Abrir conta grátis</Button>
            <Button variant="glass" size="lg" onClick={onLogin}>Já tenho conta</Button>
          </div>
        </div>

        <div className="ld-scene" aria-hidden {...INERT}>
          <div className="ld-rig">
            <div className="ld-layer ld-layer--bal">
              <BalanceCard
                label="Disponível para saque"
                amount={<Money size="hero" value={balance} />}
                sub={sales > 0 ? <><span>Vendas aprovadas hoje <b>{sales}</b></span><BalanceUp>{formatBRL(today)} hoje</BalanceUp></> : <span>Esperando a primeira venda do dia</span>}
                actions={<><span className="cn-btn cn-btn--white cn-btn--lg cn-btn--bubble"><span className="cn-btn-bi"><Icon name="pix" /></span>Cobrar via Pix</span><span className="cn-btn cn-btn--glass cn-btn--lg cn-btn--bubble"><span className="cn-btn-bi"><Icon name="withdraw" /></span>Sacar</span></>}
              />
            </div>
            <div className="ld-layer ld-layer--phone"><PhoneCheckout phase={phase} /></div>
            <div className="ld-layer ld-layer--toast" data-phase={phase}>
              {phase === "paid" ? (
                <ToastCard key={`paid-${sales}`} eyebrow="Venda aprovada" time="agora" title={SALE.product} durationMs={TIMING.paid}>você recebe <strong>{formatBRL(SALE.net)}</strong></ToastCard>
              ) : phase === "pix" ? (
                <ToastCard key={`pix-${sales}`} eyebrow="Pix gerado" time="agora" title={SALE.product} icon={<Icon name="pix" />}>{SALE.buyer} vai pagar <strong>{formatBRL(SALE.price)}</strong></ToastCard>
              ) : null}
            </div>
          </div>
          <p className="ld-scene-note">Exemplo: nomes e valores fictícios.</p>
        </div>
      </div>

      <dl className="ld-facts" aria-label="Condições">
        {HERO_FACTS.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
      </dl>
    </section>
  );
}
