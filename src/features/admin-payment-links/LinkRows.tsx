import { Ban, ExternalLink, History, ShieldAlert, ShieldCheck } from "lucide-react";
import { Avatar, Button, Cell, Icon, IconButton, IconChip, Menu, MenuItem, Money, StatusTag, type Column, type Tone } from "@/components/kit";
import { openExternal } from "@/lib/safeUrl";
import { ACTION_LABEL, linkSituation, moderationActions, publicLinkUrl, type LinkRow, type ModerationAction, type Situation } from "./linksModel";

export interface LinkContext {
  busy: boolean;
  onEvents: (l: LinkRow) => void;
  onAction: (l: LinkRow, a: ModerationAction) => void;
}

const TONE: Record<Situation["tone"], Tone> = { success: "ok", warning: "warn", destructive: "bad", muted: "neutral" };
const ACTION_ICON: Record<ModerationAction, JSX.Element> = {
  block: <Ban aria-hidden />, unblock: <ShieldCheck aria-hidden />, review: <ShieldAlert aria-hidden />, clear: <ShieldCheck aria-hidden />,
};

export const sellerOf = (l: LinkRow) => l.seller_name || l.seller_email || `Conta ${l.user_id.slice(0, 8)}`;

export function SituationBadges({ l }: { l: LinkRow }) {
  const s = linkSituation(l);
  return (
    <span className="afn-row" style={{ gap: 6 }}>
      <StatusTag tone={TONE[s.tone]}>{s.label}</StatusTag>
      {l.admin_status === "review" && <StatusTag tone="warn" live>Em revisão</StatusTag>}
    </span>
  );
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** A ação que a linha pede agora fica à mostra; as outras e "Abrir página" vão no menu. */
function Actions({ l, ctx }: { l: LinkRow; ctx: LinkContext }) {
  // Link normal: o que a equipe faz é bloquear (revisão vai no menu). Em revisão: liberar. Bloqueado: desbloquear.
  const all = moderationActions(l);
  const main = l.admin_status === "review" ? "clear" : all.includes("block") ? "block" : all[0];
  const rest = all.filter((a) => a !== main);
  const danger = main === "block";
  return (
    <span className="afn-acts" onClick={stop} onKeyDown={stop}>
      <IconButton label={`Ver histórico do link ${l.title}`} size="sm" variant="outline" onClick={() => ctx.onEvents(l)}><History aria-hidden /></IconButton>
      <Button size="sm" variant={danger ? "danger-quiet" : "soft"} icon={ACTION_ICON[main]} disabled={ctx.busy} aria-label={`${ACTION_LABEL[main]}: ${l.title}`} onClick={() => ctx.onAction(l, main)}>
        {ACTION_LABEL[main]}
      </Button>
      <Menu label={`Mais ações do link ${l.title}`}>
        <MenuItem icon={<ExternalLink aria-hidden />} onSelect={() => openExternal(publicLinkUrl(l.slug))}>Abrir a página do link</MenuItem>
        {rest.map((a) => (
          <MenuItem key={a} icon={ACTION_ICON[a]} disabled={ctx.busy} onSelect={() => ctx.onAction(l, a)}>{ACTION_LABEL[a]}</MenuItem>
        ))}
      </Menu>
    </span>
  );
}

/** Colunas da lista de links (DataTable do kit: tabela no computador, ficha no celular). */
export function linkColumns(ctx: LinkContext): Column<LinkRow>[] {
  return [
    {
      key: "link", header: "Link", primary: true,
      cell: (l) => (
        <div className="min-w-0">
          <Cell lead={<IconChip tone={l.admin_status === "blocked" ? "coral" : l.admin_status === "review" ? "amber" : "blue"}><Icon name="tag" /></IconChip>}
            main={l.title} sub={<span className="afn-mono">/pl/{l.slug}</span>} />
          {l.admin_status === "blocked" && l.admin_block_reason && <p className="afn-pl-why">Motivo: {l.admin_block_reason}</p>}
        </div>
      ),
    },
    { key: "seller", header: "Vendedor", hideOnMobile: true, cell: (l) => <Cell lead={<Avatar shape="soft" name={sellerOf(l)} size="sm" />} main={sellerOf(l)} sub={l.seller_name ? l.seller_email ?? undefined : undefined} /> },
    { key: "status", header: "Situação", cell: (l) => <SituationBadges l={l} /> },
    {
      key: "use", header: "Uso", hideOnMobile: true,
      cell: (l) => (
        <span className="afn-when">
          {(Number(l.clicks) || 0).toLocaleString("pt-BR")} {Number(l.clicks) === 1 ? "visita" : "visitas"}
          <small>{l.max_uses ? `${l.current_uses} de ${l.max_uses} pagamentos` : `${l.current_uses} ${l.current_uses === 1 ? "pagamento" : "pagamentos"}`}</small>
        </span>
      ),
    },
    {
      key: "revenue", header: "Receita líquida", align: "end", mobileEnd: true,
      cell: (l) => (
        <span className="afn-amt">
          <Money size="md" value={l.net_revenue} />
          <small>{l.pending_count > 0 ? `${l.pending_count} ${l.pending_count === 1 ? "pagamento pendente" : "pagamentos pendentes"}` : "Nada pendente"}</small>
        </span>
      ),
    },
    { key: "act", header: <span className="cn-sr">Ações</span>, label: "Ações", actions: true, align: "end", cell: (l) => <Actions l={l} ctx={ctx} /> },
  ];
}
