/**
 * CookieConsent — LGPD (Lei nº 13.709/2018) + Marco Civil da Internet compliant
 *
 * Requisitos legais aplicados:
 * - Consentimento livre, informado, específico e granular (LGPD art. 5º, XII e art. 8º)
 * - Opção de recusar tão fácil quanto aceitar (ANPD Guia de Cookies, 2023)
 * - Categorias granulares (necessários, analíticos, marketing)
 * - Cookies não-essenciais bloqueados até consentimento explícito
 * - Registro do consentimento com timestamp (LGPD art. 8º §6º — comprovação)
 * - Link para Política de Privacidade
 * - Possibilidade de revogar/reconfigurar a qualquer momento
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Cookie, Shield, Target } from "lucide-react";
import { Button, CnRoot, Icon } from "@/components/kit";
import "./CookieConsent.css";

const STORAGE_KEY = "coinpag-cookie-consent-v1";

export type CookiePreferences = {
  necessary: true; // sempre true (base legal: legítimo interesse / execução de contrato)
  analytics: boolean;
  marketing: boolean;
  timestamp: string;
  version: 1;
};

function loadConsent(): CookiePreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookiePreferences;
    if (parsed?.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveConsent(prefs: Omit<CookiePreferences, "timestamp" | "version" | "necessary">) {
  const value: CookiePreferences = {
    necessary: true,
    analytics: prefs.analytics,
    marketing: prefs.marketing,
    timestamp: new Date().toISOString(),
    version: 1,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  window.dispatchEvent(new CustomEvent("coinpag:cookie-consent", { detail: value }));
}

export function openCookieSettings() {
  window.dispatchEvent(new Event("coinpag:open-cookie-settings"));
}

type Category = { key: "necessary" | "analytics" | "marketing"; icon: typeof Shield; title: string; desc: string; locked?: boolean; tone: "teal" | "blue" | "amber" };

const CATEGORIES: Category[] = [
  {
    key: "necessary",
    icon: Shield,
    title: "Estritamente necessários",
    desc: "Essenciais para autenticação, segurança e funcionamento da plataforma. Não podem ser desativados.",
    locked: true,
    tone: "teal",
  },
  {
    key: "analytics",
    icon: BarChart3,
    title: "Análise e desempenho",
    desc: "Ajudam a entender como você usa a plataforma para melhorarmos a experiência (métricas agregadas e anônimas).",
    tone: "blue",
  },
  {
    key: "marketing",
    icon: Target,
    title: "Marketing e personalização",
    desc: "Usados para exibir conteúdo relevante, medir campanhas e evitar publicidade repetitiva.",
    tone: "amber",
  },
];

export function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [managing, setManaging] = useState(false);
  const [prefs, setPrefs] = useState({ analytics: false, marketing: false });
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const existing = loadConsent();
    if (!existing) {
      // Delay a beat so the page can paint first (não bloqueia LCP)
      const t = window.setTimeout(() => setVisible(true), 600);
      return () => window.clearTimeout(t);
    } else {
      setPrefs({ analytics: existing.analytics, marketing: existing.marketing });
    }
  }, []);

  useEffect(() => {
    const handler = () => {
      const existing = loadConsent();
      if (existing) setPrefs({ analytics: existing.analytics, marketing: existing.marketing });
      setManaging(true);
      setVisible(true);
    };
    window.addEventListener("coinpag:open-cookie-settings", handler);
    return () => window.removeEventListener("coinpag:open-cookie-settings", handler);
  }, []);

  // Ao abrir as preferências o foco vai para o painel; Esc volta para o aviso compacto.
  useEffect(() => {
    if (!visible || !managing) return undefined;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setManaging(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, managing]);

  const acceptAll = () => {
    saveConsent({ analytics: true, marketing: true });
    setVisible(false);
    setManaging(false);
  };

  const rejectAll = () => {
    saveConsent({ analytics: false, marketing: false });
    setVisible(false);
    setManaging(false);
  };

  const savePartial = () => {
    saveConsent(prefs);
    setVisible(false);
    setManaging(false);
  };

  // No painel do vendedor no celular, a barra de baixo ocupa o pé da tela: o aviso sobe acima dela.
  const raised = typeof document !== "undefined" && document.documentElement.classList.contains("vp-seller");

  if (!visible) return null;
  return (
    <CnRoot area="site" className="cc" data-managing={managing || undefined} data-raised={raised || undefined}>
      {managing && <div className="cc-veil" onClick={() => setManaging(false)} />}
      <div
        ref={panelRef}
        role={managing ? "dialog" : "region"}
        aria-modal={managing ? true : undefined}
        aria-labelledby="cookie-consent-title"
        tabIndex={-1}
        className="cc-panel"
      >
        {!managing ? (
          <div className="cc-compact">
            <div className="cc-head">
              <span className="cc-bubble" aria-hidden><Cookie /></span>
              <div>
                <p id="cookie-consent-title" className="cc-title">Sua privacidade importa</p>
                <p className="cc-text">
                  Usamos cookies para operar a plataforma com segurança, medir desempenho e melhorar sua experiência, conforme a{" "}
                  <Link to="/politica-de-privacidade" className="cn-link">Política de Privacidade</Link>
                  {" "}e a LGPD (Lei nº 13.709/2018). Você pode aceitar, recusar ou personalizar suas preferências.
                </p>
              </div>
            </div>
            <div className="cc-actions">
              <Button variant="ghost" size="sm" onClick={() => setManaging(true)}>Gerenciar</Button>
              <Button size="sm" onClick={rejectAll}>Recusar todos</Button>
              <Button variant="ink" size="sm" onClick={acceptAll}>Aceitar todos</Button>
            </div>
          </div>
        ) : (
          <div className="cc-manage">
            <span className="cc-grab" aria-hidden />
            <div className="cc-manage-head">
              <div>
                <p id="cookie-consent-title" className="cc-title cc-title--lg">Preferências de cookies</p>
                <p className="cc-text">Escolha cada categoria. Seu consentimento é registrado com data e hora, como pede o art. 8º da LGPD.</p>
              </div>
              <button type="button" onClick={() => setManaging(false)} className="cc-x" aria-label="Fechar"><Icon name="close" size={18} /></button>
            </div>

            <ul className="cc-cats">
              {CATEGORIES.map((cat) => {
                const active = cat.locked ? true : prefs[cat.key as "analytics" | "marketing"];
                const CatIcon = cat.icon;
                return (
                  <li key={cat.key} data-on={active || undefined}>
                    <span className="cn-ic" data-tone={cat.tone} aria-hidden><CatIcon /></span>
                    <div className="cc-cat-text">
                      <p className="cc-cat-title">{cat.title}{cat.locked && <span className="cc-always">Sempre ativo</span>}</p>
                      <p className="cc-cat-desc">{cat.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={cat.locked}
                      onClick={() => setPrefs((p) => ({ ...p, [cat.key]: !p[cat.key as "analytics" | "marketing"] }))}
                      aria-pressed={active}
                      aria-label={`${cat.title}: ${active ? "ativado" : "desativado"}`}
                      className="cn-switch"
                      data-state={active ? "checked" : "unchecked"}
                    >
                      <span className="cn-switch-thumb" />
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="cc-foot">
              <p>Você pode mudar estas escolhas quando quiser, no rodapé do site.</p>
              <div className="cc-actions">
                <Button onClick={rejectAll}>Recusar todos</Button>
                <Button variant="primary" icon={<Icon name="check" />} onClick={savePartial}>Salvar preferências</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </CnRoot>
  );
}

export default CookieConsent;
