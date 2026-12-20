import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Icon } from "@/components/kit";
import { NAV_LINKS } from "./siteData";

export interface SiteHeaderProps {
  onLogin: () => void;
  onSignup: () => void;
}

const WIDE = "(min-width: 1280px)";

/**
 * Menu flutuante em pílula. A partir de 1280px os links ficam na pílula; abaixo disso, um botão abre a folha do menu:
 * foco preso dentro dela, Esc e o véu fecham, a página não rola por trás e o foco volta ao botão.
 */
export function SiteHeader({ onLogin, onSignup }: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) toggle.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const html = document.documentElement;
    html.classList.add("ld-menu-open");
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    sheet.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab" || !sheet.current) return;
      const items = [toggle.current, ...Array.from(sheet.current.querySelectorAll<HTMLElement>("a, button"))].filter(Boolean) as HTMLElement[];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1);
      e.preventDefault();
      items[next]?.focus();
    };
    const mq = typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null;
    const onWide = (e: MediaQueryListEvent) => { if (e.matches) close(false); };
    window.addEventListener("keydown", onKey);
    mq?.addEventListener?.("change", onWide);
    return () => {
      html.classList.remove("ld-menu-open");
      html.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      mq?.removeEventListener?.("change", onWide);
    };
  }, [open, close]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    if (typeof IntersectionObserver === "undefined") return () => window.removeEventListener("scroll", onScroll);
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(`#${e.target.id}`); }),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    NAV_LINKS.forEach((l) => { const el = document.querySelector(l.href); if (el) io.observe(el); });
    return () => { io.disconnect(); window.removeEventListener("scroll", onScroll); };
  }, []);

  return (
    <header className="ld-head" data-scrolled={scrolled || undefined} data-open={open || undefined}>
      <a href="#conteudo" className="ld-skip">Pular para o conteúdo</a>
      <div className="ld-pill">
        <Link to="/" className="ld-brand" aria-label="CoinPag, página inicial">
          <BrandLogo size={34} withWordmark inverse={!scrolled && !open} />
        </Link>
        <nav className="ld-nav" aria-label="Seções da página">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} aria-current={active === l.href ? "true" : undefined}>{l.label}</a>
          ))}
        </nav>
        <div className="ld-pill-end">
          <Button variant="ghost" size="sm" className="ld-only-wide" onClick={onLogin}>Entrar</Button>
          <Button variant="primary" size="sm" onClick={onSignup}>Abrir conta</Button>
          <button ref={toggle} type="button" className="ld-toggle" aria-expanded={open} aria-controls="ld-menu" aria-label={open ? "Fechar menu" : "Abrir menu"} onClick={() => (open ? close() : setOpen(true))}>
            <span aria-hidden><i /><i /></span>
          </button>
        </div>
      </div>

      {open && (
        <>
          <div className="ld-veil" onClick={() => close()} />
          <div ref={sheet} id="ld-menu" className="ld-sheet" role="dialog" aria-modal="true" aria-label="Menu">
            <nav aria-label="Menu">
              {NAV_LINKS.map((l) => (
                <a key={l.href} href={l.href} aria-current={active === l.href ? "true" : undefined} onClick={() => close(false)}>
                  <span>{l.label}</span><Icon name="arrow-right" size={18} />
                </a>
              ))}
            </nav>
            <div className="ld-sheet-cta">
              <Button variant="soft" size="lg" block onClick={() => { close(false); onLogin(); }}>Entrar na conta</Button>
              <Button variant="ink" size="lg" block onClick={() => { close(false); onSignup(); }}>Abrir conta grátis</Button>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
