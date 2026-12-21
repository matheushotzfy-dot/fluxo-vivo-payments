import { FileSpreadsheet, FileText } from "lucide-react";
import { Button, Dialog, Field, Input, Select } from "@/components/kit";
import { EXPORT_STATUS_OPTIONS, exportStatusId } from "./exportMeta";
import type { SalesExportFilters } from "@/lib/sales-export";
import "./transactions.css";

export function SalesExportDialog({ open, onOpenChange, rangeLabel, products, filters, onFilters, exporting, progress, error, onCsv, onXlsx }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Período já escolhido na tela, por extenso. */
  rangeLabel: string;
  products: { id: string; name: string }[];
  filters: SalesExportFilters;
  onFilters: (next: SalesExportFilters) => void;
  exporting: boolean;
  /** Quantas transações já foram lidas do servidor. */
  progress: number;
  error: string | null;
  onCsv: () => void;
  onXlsx: () => void;
}) {
  const set = (patch: Partial<SalesExportFilters>) => onFilters({ ...filters, ...patch });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      busy={exporting}
      title="Exportar transações Pix"
      description={`Período: ${rangeLabel}. Filtre só se quiser menos linhas.`}
      error={error}
      onSubmit={(e) => { e.preventDefault(); onXlsx(); }}
      footerLead={exporting ? (
        <p role="status" className="tx-export-progress">
          <span className="cn-spinner" aria-hidden />
          {progress > 0 ? `Lendo ${progress.toLocaleString("pt-BR")} transações…` : "Buscando as transações…"}
        </p>
      ) : "A planilha traz o valor bruto, a taxa, o líquido e o que já foi reembolsado."}
      footer={(
        <>
          <Button variant="ghost" className="tx-export-cancel" onClick={() => onOpenChange(false)} disabled={exporting}>Cancelar</Button>
          <Button onClick={onCsv} disabled={exporting} icon={<FileText aria-hidden />}>Baixar CSV</Button>
          <Button type="submit" variant="primary" disabled={exporting} icon={<FileSpreadsheet aria-hidden />}>Baixar Excel</Button>
        </>
      )}
    >
      <div className="tx-export-grid">
        <Field label="Busca geral" hint="Procura no código, no nome, no e-mail e no documento." className="tx-span-2">
          {(c) => <Input {...c} value={filters.search ?? ""} onChange={(e) => set({ search: e.target.value })} placeholder="ID, pagador, e-mail ou documento" autoComplete="off" disabled={exporting} />}
        </Field>
        <Field label="Status">
          {(c) => (
            <Select {...c} value={exportStatusId(filters.statuses)} disabled={exporting}
              onValueChange={(id) => set({ statuses: [...(EXPORT_STATUS_OPTIONS.find((o) => o.id === id)?.statuses ?? [])] })}
              options={EXPORT_STATUS_OPTIONS.map((o) => ({ value: o.id, label: o.label }))} />
          )}
        </Field>
        {products.length > 0 && <Field label="Produto">
          {(c) => (
            <Select {...c} value={filters.productId || "all"} disabled={exporting} onValueChange={(v) => set({ productId: v === "all" ? "" : v })}
              options={[{ value: "all", label: "Todos os produtos" }, ...products.map((p) => ({ value: p.id, label: p.name }))]} />
          )}
        </Field>}
        <Field label="Nome do pagador">
          {(c) => <Input {...c} value={filters.customerName ?? ""} onChange={(e) => set({ customerName: e.target.value })} placeholder="Nome ou parte do nome" autoComplete="off" disabled={exporting} />}
        </Field>
        <Field label="E-mail do pagador">
          {(c) => <Input {...c} type="text" inputMode="email" value={filters.customerEmail ?? ""} onChange={(e) => set({ customerEmail: e.target.value })} placeholder="pagador@email.com" autoComplete="off" disabled={exporting} />}
        </Field>
      </div>
    </Dialog>
  );
}
