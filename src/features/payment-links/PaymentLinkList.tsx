import { Archive, Check, Copy, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { Button, EmptyState, Icon, Menu, MenuItem, MenuSeparator, Money, Notice, SkeletonRows, StatusTag, Switch, toneOf, type Tone } from "@/components/kit";
import type { PaymentLink } from "./types";

interface PaymentLinkListProps {
  links: PaymentLink[];
  loading: boolean;
  /** O vendedor já criou algum link? Define se o vazio é "comece aqui" ou "nada nesse filtro". */
  hasAny: boolean;
  copiedId: string | null;
  onCopy: (link: PaymentLink) => void;
  onEdit: (link: PaymentLink) => void;
  onToggle: (link: PaymentLink) => void;
  onRemove: (link: PaymentLink) => void;
  onCreate: () => void;
  onClearFilters: () => void;
}

/** Tons antigos da situação (mantidos para quem ainda lê `linkStatus`). */
export type LinkTone = "ok" | "wait" | "alert" | "idle";

export function linkStatus(link: PaymentLink, now = Date.now()): { label: string; tone: LinkTone } {
  if (link.archived_at) return { label: "Arquivado", tone: "idle" };
  if (link.admin_status === "blocked") return { label: "Bloqueado", tone: "alert" };
  if (link.admin_status === "review") return { label: "Em revisão", tone: "wait" };
  if (link.expires_at && new Date(link.expires_at).getTime() <= now) return { label: "Expirado", tone: "wait" };
  if (link.max_uses && link.current_uses >= link.max_uses) return { label: "Esgotado", tone: "wait" };
  if (!link.is_active) return { label: "Pausado", tone: "idle" };
  return { label: "Ativo", tone: "ok" };
}

const KIT_TONE: Record<LinkTone, Tone> = { ok: "ok", wait: "warn", alert: "bad", idle: "neutral" };

/** De cada 100 cliques, quantos pagaram. Sem clique não há conta; nunca passa de 100 (pagamento sem clique contado). */
export function linkConversion(link: Pick<PaymentLink, "clicks" | "current_uses">): number | null {
  if (!link.clicks || link.clicks <= 0) return null;
  return Math.min(100, (link.current_uses / link.clicks) * 100);
}

/** "Expira em 9 dias", "Expira amanhã", "Expira hoje"; nada para link sem validade ou já vencido. */
export function expiryNote(link: Pick<PaymentLink, "expires_at">, now = Date.now()): string | null {
  if (!link.expires_at) return null;
  const left = new Date(link.expires_at).getTime() - now;
  if (!(left > 0)) return null;
  const days = Math.floor(left / 864e5);
  return days === 0 ? "Expira hoje" : days === 1 ? "Expira amanhã" : `Expira em ${days} dias`;
}

const pctText = (v: number) => `${v.toFixed(1).replace(".", ",").replace(",0", "")}%`;
const n = (v: number) => v.toLocaleString("pt-BR");

/** Capa do link: a foto enviada ou um ladrilho com a cor que sai do título (cada link com a sua cara). */
function Cover({ link }: { link: PaymentLink }) {
  if (link.cover_url) return <img src={link.cover_url} alt="" className="pl-cover" />;
  return <span className="pl-cover pl-cover--tile" data-tone={toneOf(link.title)} aria-hidden><Icon name="pix" size={22} /></span>;
}

export function PaymentLinkList({ links, loading, hasAny, copiedId, onCopy, onEdit, onToggle, onRemove, onCreate, onClearFilters }: PaymentLinkListProps) {
  if (loading && links.length === 0) return <SkeletonRows rows={4} className="pl-skel" />;

  if (links.length === 0) {
    return hasAny ? (
      <EmptyState title="Nenhum link encontrado" text="Troque o filtro ou o termo da busca para ver outros links." actions={<Button variant="soft" onClick={onClearFilters}>Limpar filtros</Button>} />
    ) : (
      <EmptyState title="Cobre sem precisar de loja" text="Crie um link com valor e descrição, envie por WhatsApp ou redes sociais e receba por Pix ou cartão."
        actions={<Button variant="soft" icon={<Icon name="arrow-up-right" />} onClick={onCreate}>Criar o primeiro link</Button>} />
    );
  }

  return (
    <ul className="pl-list" aria-busy={loading || undefined} data-loading={loading || undefined}>
      {links.map((link) => {
        const status = linkStatus(link);
        const archived = Boolean(link.archived_at);
        const locked = link.admin_status === "blocked" || archived;
        const conv = linkConversion(link);
        const expiry = status.label === "Ativo" ? expiryNote(link) : null;
        const copied = copiedId === link.id;
        const archive = link.current_uses > 0;
        const revenue = Number(link.total_revenue);
        return (
          <li key={link.id} className="pl-row" data-off={!link.is_active || locked || undefined}>
            <div className="pl-id">
              <Cover link={link} />
              <div className="pl-id-text">
                <div className="pl-title">
                  <h3>{link.title}</h3>
                  <StatusTag size="sm" tone={KIT_TONE[status.tone]}>{status.label}</StatusTag>
                </div>
                <p className="pl-meta">
                  <Money value={Number(link.amount)} />
                  <span className="pl-slug">/pl/{link.slug}</span>
                </p>
                {expiry && <p className="pl-expiry"><Icon name="calendar" size={13} />{expiry}</p>}
              </div>
            </div>

            <div className="pl-funnel" aria-label={`${n(link.clicks)} ${link.clicks === 1 ? "clique" : "cliques"}, ${n(link.current_uses)} ${link.current_uses === 1 ? "pagamento" : "pagamentos"}`}>
              <div className="pl-funnel-nums" aria-hidden>
                <span><b>{n(link.clicks)}</b> {link.clicks === 1 ? "clique" : "cliques"}</span>
                <Icon name="arrow-right" size={14} />
                <span><b>{n(link.current_uses)}</b>{link.max_uses ? ` de ${n(link.max_uses)}` : ""} {link.current_uses === 1 && !link.max_uses ? "pagamento" : "pagamentos"}</span>
                <em>{conv === null ? "Sem clique ainda" : pctText(conv)}</em>
              </div>
              <span className="pl-funnel-bar" aria-hidden><i style={{ width: conv === null ? 0 : `${Math.max(conv > 0 ? 3 : 0, conv)}%` }} /></span>
            </div>

            <div className="pl-revenue">
              <span className="pl-revenue-l">Receita</span>
              <Money size="md" value={revenue} tone={revenue > 0 ? "default" : "muted"} />
            </div>

            <div className="pl-actions">
              <Button size="sm" variant={copied ? "soft" : "secondary"} icon={copied ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={() => onCopy(link)}
                aria-label={copied ? `Link de ${link.title} copiado` : `Copiar o link de ${link.title}`} className="pl-copy">
                {copied ? "Copiado" : "Copiar link"}
              </Button>
              <Switch checked={link.is_active} disabled={locked} onCheckedChange={() => onToggle(link)} aria-label={link.is_active ? `Pausar ${link.title}` : `Ativar ${link.title}`} />
              <Menu label={`Mais ações de ${link.title}`}>
                <MenuItem icon={<ExternalLink aria-hidden />} onSelect={() => window.open(`/pl/${link.slug}`, "_blank", "noopener,noreferrer")}>Abrir a página</MenuItem>
                <MenuItem icon={<Pencil aria-hidden />} disabled={archived} onSelect={() => onEdit(link)}>Editar</MenuItem>
                {!archived && (
                  <>
                    <MenuSeparator />
                    <MenuItem tone="danger" icon={archive ? <Archive aria-hidden /> : <Trash2 aria-hidden />} onSelect={() => onRemove(link)}>{archive ? "Arquivar" : "Remover"}</MenuItem>
                  </>
                )}
              </Menu>
            </div>

            {link.admin_status === "blocked" && link.admin_block_reason && (
              <Notice tone="bad" className="pl-blocked">Bloqueado pela equipe. Motivo: {link.admin_block_reason}</Notice>
            )}
          </li>
        );
      })}
    </ul>
  );
}
