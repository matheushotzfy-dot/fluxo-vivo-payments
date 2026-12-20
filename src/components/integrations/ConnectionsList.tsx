import { FlaskConical, ListChecks, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { Button, Cell, DataTable, Menu, MenuItem, MenuSeparator, StatusTag, type Column } from "@/components/kit";
import { StatusPill } from "@/components/seller-ui/tx";
import { AppLogo } from "./AppCard";
import { appById, connectionEvents, type AppConnection } from "./appCatalog";
import { ago } from "./intMeta";
import { DELIVERY_META, deliveryKind, type DeliveryRow } from "./webhookMeta";

export interface ConnectionHealth { last: DeliveryRow | null; failed: number }

export interface ConnectionsListProps {
  rows: AppConnection[];
  productName: (id: string | null) => string;
  health: Map<string, ConnectionHealth>;
  busyId: string | null;
  onTest: (c: AppConnection) => void;
  onEdit: (c: AppConnection) => void;
  onToggle: (c: AppConnection) => void;
  onActivity: (c: AppConnection) => void;
  onDelete: (c: AppConnection) => void;
}

/** Minhas conexões: uma linha por conexão (app, produto, eventos, última entrega) com Testar e o menu. */
export function ConnectionsList(p: ConnectionsListProps) {
  const columns: Column<AppConnection>[] = [
    {
      key: "app", header: "App", primary: true,
      cell: (c) => {
        const app = appById(c.app_name)!;
        return (
          <Cell lead={<AppLogo app={app} size="sm" />}
            main={<span className="ig-conn-name">{app.name}{!c.is_active && <StatusTag size="sm">Pausada</StatusTag>}</span>}
            sub={<span className="cn-code">{c.api_key_masked ? `Chave ${c.api_key_masked}` : app.category}</span>} />
        );
      },
    },
    { key: "product", header: "Produto", cell: (c) => <span className="ig-strong">{p.productName(c.product_id)}</span> },
    { key: "events", header: "Eventos", hideOnMobile: true, cell: (c) => connectionEvents(c, appById(c.app_name)) },
    {
      key: "last", header: "Última entrega",
      cell: (c) => {
        const h = p.health.get(c.id);
        const last = h?.last ?? null;
        if (!last) return <span className="cn-muted">Nada enviado ainda</span>;
        const kind = deliveryKind(last);
        return (
          <span className="ig-last">
            <StatusPill label={DELIVERY_META[kind].label} tone={DELIVERY_META[kind].tone} />
            <span className="cn-muted">{ago(last.created_at)}</span>
            {(h?.failed ?? 0) > 0 && <span className="ig-bad">{h!.failed === 1 ? "1 falha nas últimas 24 h" : `${h!.failed} falhas nas últimas 24 h`}</span>}
          </span>
        );
      },
    },
    {
      key: "actions", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end",
      cell: (c) => {
        const name = appById(c.app_name)?.name ?? c.app_name;
        return (
          <span className="ig-row-actions">
            <Button size="sm" icon={<FlaskConical aria-hidden />} disabled={p.busyId === c.id} onClick={() => p.onTest(c)}>Testar</Button>
            <Menu label={`Ações da conexão ${name}`}>
              <MenuItem icon={<ListChecks />} onSelect={() => p.onActivity(c)}>Ver atividade</MenuItem>
              <MenuItem icon={<Pencil />} onSelect={() => p.onEdit(c)}>Editar conexão</MenuItem>
              <MenuItem icon={c.is_active ? <Pause /> : <Play />} disabled={p.busyId === c.id} onSelect={() => p.onToggle(c)}>{c.is_active ? "Pausar conexão" : "Reativar conexão"}</MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => p.onDelete(c)}>Remover conexão</MenuItem>
            </Menu>
          </span>
        );
      },
    },
  ];
  return (
    <DataTable caption="Conexões com apps" columns={columns} rows={p.rows.filter((c) => !!appById(c.app_name))} rowKey={(c) => c.id}
      empty={{ title: "Nenhuma conexão" }} className="ig-table" />
  );
}
