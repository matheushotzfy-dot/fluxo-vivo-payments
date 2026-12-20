import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader, PillNav } from "@/components/kit";
import { parseIntegrationTab } from "./intMeta";
import "./integrations.css";

const SCREENS = [
  { value: "apps", label: "Apps", to: "/integracoes?tab=apps" },
  { value: "webhooks", label: "Webhooks", to: "/integracoes?tab=webhooks" },
  { value: "keys", label: "Credenciais de API", to: "/integracoes?tab=keys" },
  { value: "api", label: "Documentação", to: "/integracoes?tab=api" },
];

/**
 * Topo das quatro telas de Integrações: o título da tela (é o primeiro `.cn-head`, então divide a linha com as
 * pílulas da casca) e, logo abaixo, as telas da seção em pílulas. A tela ligada sai do `?tab=` (a URL pode
 * trazer mais parâmetros, como `?view=` dos apps ou `?e=` de um endpoint).
 */
export function IntegrationsHead({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  const [params] = useSearchParams();
  return (
    <>
      <PageHeader className="cn-rise" title={title} subtitle={subtitle} actions={actions} stack />
      <PillNav label="Telas de Integrações" value={parseIntegrationTab(params.get("tab"))} items={SCREENS} className="ig-tabs cn-rise" />
    </>
  );
}
