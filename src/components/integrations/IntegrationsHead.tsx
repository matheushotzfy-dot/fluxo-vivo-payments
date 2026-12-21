import type { ReactNode } from "react";
import { PageHeader } from "@/components/kit";
import "./integrations.css";

/**
 * Topo das telas de Integrações (Chaves de API, Webhooks, Documentação). Desde o desenho v2 cada uma é um item do
 * menu (Desenvolvedores), então não há mais pílulas entre elas: só o título, o subtítulo e as ações.
 */
export function IntegrationsHead({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return <PageHeader className="cn-rise" title={title} subtitle={subtitle} actions={actions} />;
}
