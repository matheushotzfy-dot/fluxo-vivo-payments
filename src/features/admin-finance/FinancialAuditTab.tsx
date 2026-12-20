import { useState } from "react";
import type { Tables } from "@/integrations/supabase/types";
import { Tabs } from "@/components/kit";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { FinancialHistoryPanel } from "./FinancialHistoryPanel";
import { SellerRiskAnalysis } from "./SellerRiskAnalysis";
import { FinancialPermissionsCard } from "./FinancialPermissionsCard";
import { FinRoot } from "./finKit";

type Section = "history" | "ai" | "perms";

/** Área do dono: histórico auditável do dinheiro, análise de risco por IA e permissões financeiras por cargo. */
export default function FinancialAuditTab({ profiles }: { profiles: Tables<"profiles">[] }) {
  const [section, setSection] = useState<Section>("history");
  return (
    <FinRoot label="Auditoria financeira">
      <AdminPageHeader
        title="Auditoria financeira"
        subtitle="Quem mexeu no dinheiro, quando e por quê. Também reúne a análise de risco por IA e o que cada cargo pode fazer."
        status={{ tone: "info", label: "Só o dono vê esta área" }}
      />
      <div className="afn-tabs-row">
        <Tabs<Section> label="Partes da auditoria" idPrefix="auditoria" value={section} onChange={setSection} items={[
          { value: "history", label: "Histórico" }, { value: "ai", label: "Análise de risco por IA" }, { value: "perms", label: "Permissões por cargo" },
        ]} />
      </div>
      <div role="tabpanel" aria-labelledby={`auditoria-${section}`} className="afn-stack">
        {section === "history" && <FinancialHistoryPanel profiles={profiles} />}
        {section === "ai" && <SellerRiskAnalysis profiles={profiles} />}
        {section === "perms" && <FinancialPermissionsCard />}
      </div>
    </FinRoot>
  );
}
