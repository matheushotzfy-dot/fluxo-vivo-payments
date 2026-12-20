import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button, Icon, StatusTag } from "@/components/kit";
import { cn } from "@/lib/utils";
import { DARK_LOGO_APPS, type AppDef } from "./appCatalog";
import "./integrations.css";

/** Ladrilho do logo: logos claros ficam num fundo escuro, os outros num ladrilho branco (nos dois temas). */
export function AppLogo({ app, className, size = "md" }: { app: AppDef; className?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={cn("ig-logo", className)} data-dark={DARK_LOGO_APPS.has(app.id) || undefined} data-size={size}>
      <img src={app.logo} alt="" width={96} height={56} loading="lazy" decoding="async" />
    </span>
  );
}

/** Cartão do catálogo: conectar um app novo ou acrescentar outra conexão. */
export function AppCard({ app, connected, active, onConnect, onManage }: { app: AppDef; connected: number; active: boolean; onConnect: (a: AppDef) => void; onManage: (a: AppDef) => void }) {
  const isWebhooks = app.id === "webhooks";
  return (
    <article className="ig-app" aria-label={app.name} data-on={connected > 0 || undefined}>
      <div className="ig-app-top">
        <AppLogo app={app} size="lg" />
        {connected > 0 ? (
          <button type="button" className="ig-app-state" onClick={() => onManage(app)} aria-label={`Ver ${connected} ${connected === 1 ? "conexão" : "conexões"} de ${app.name}`}>
            <StatusTag tone={active ? "ok" : "neutral"} size="sm">{connected === 1 ? (active ? "Conectado" : "Pausado") : `${connected} conexões`}</StatusTag>
          </button>
        ) : <span className="ig-app-cat">{app.category}</span>}
      </div>
      <div className="ig-app-text">
        <h3>{app.name}</h3>
        <p>{app.desc}</p>
      </div>
      <div className="ig-app-foot">
        {isWebhooks ? (
          <Button asChild size="sm" variant="soft" iconEnd={<Icon name="arrow-right" size={15} />}><Link to="/integracoes?tab=webhooks">Abrir webhooks</Link></Button>
        ) : connected > 0 ? (
          <Button size="sm" icon={<Plus aria-hidden />} onClick={() => onConnect(app)}>Nova conexão</Button>
        ) : (
          <Button size="sm" variant="soft" icon={<Icon name="plug" size={15} />} onClick={() => onConnect(app)}>Conectar</Button>
        )}
      </div>
    </article>
  );
}

/** Linha da prateleira "Em breve": logo, nome e o que vai fazer, claramente marcada. */
export function SoonApp({ app }: { app: AppDef }) {
  return (
    <li className="ig-soon-item" aria-label={`${app.name}, em breve`}>
      <AppLogo app={app} size="sm" />
      <span className="ig-soon-text">
        <b>{app.name}</b>
        <small>{app.desc}</small>
      </span>
      <StatusTag tone="warn" size="sm">Em breve</StatusTag>
    </li>
  );
}
