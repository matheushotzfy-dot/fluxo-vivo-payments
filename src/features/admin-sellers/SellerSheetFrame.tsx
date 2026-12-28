import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Snowflake, X } from "lucide-react";
import { Avatar, CopyField, IconButton, StatusTag, useCnAttrs } from "@/components/kit";

export interface SheetSection { value: string; label: string; icon: ReactNode; count?: number; hint?: string }
export interface SheetGroup { title: string; items: SheetSection[] }

export interface SellerIdentity {
  userId: string;
  name: string;
  email: string | null;
  avatarUrl?: string | null;
  status: { tone: "ok" | "warn" | "bad" | "info" | "neutral"; label: string };
  frozen: boolean;
  classification: string;
  facts: { label: string; value: ReactNode }[];
}

/**
 * Ficha do seller: popup grande em duas colunas. À esquerda, em cena marinho, quem é (foto, nome, situação, fatos,
 * ações) e as seções agrupadas; à direita, o título da seção e o conteúdo, que é a única parte que rola.
 * No celular vira folha de baixo: identidade em cima, seções numa fileira que rola de lado.
 */
export function SellerSheetFrame({ open, onClose, identity, groups, section, onSection, actions, banner, children }: {
  open: boolean;
  onClose: () => void;
  identity: SellerIdentity | null;
  groups: SheetGroup[];
  section: string;
  onSection: (value: string) => void;
  /** Ações da conta (Entrar como, Congelar, menu). */
  actions: ReactNode;
  /** Faixa acima do conteúdo (cadastro esperando decisão). */
  banner?: ReactNode;
  children: ReactNode;
}) {
  const attrs = useCnAttrs();
  const all = groups.flatMap((g) => g.items);
  const current = all.find((s) => s.value === section) ?? all[0];
  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) return;
    e.preventDefault();
    const i = all.findIndex((s) => s.value === section);
    const next = all[(i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1) + all.length) % all.length];
    onSection(next.value);
    (e.currentTarget.closest("[role=tablist]")?.querySelector(`#sx-tab-${next.value}`) as HTMLElement | null)?.focus();
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay" />
        <DialogPrimitive.Content {...attrs} className="cn-dialog sx-sheet" aria-describedby={undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
          <DialogPrimitive.Title className="cn-sr">Ficha do seller {identity?.name ?? ""}</DialogPrimitive.Title>
          <aside className="sx-side">
            <div className="sx-side-glow" aria-hidden />
            <DialogPrimitive.Close asChild>
              <IconButton label="Fechar a ficha" size="sm" className="sx-close-m"><X aria-hidden /></IconButton>
            </DialogPrimitive.Close>
            {identity && (
              <>
                <div className="sx-who">
                  <span className="sx-ava">
                    <Avatar name={identity.name} src={identity.avatarUrl} size="lg" />
                    {identity.frozen && <span className="sx-ava-flag" title="Saldo congelado" aria-hidden><Snowflake /></span>}
                  </span>
                  <div className="min-w-0">
                    <p className="sx-who-name" title={identity.name}>{identity.name}</p>
                    <p className="sx-who-mail" title={identity.email ?? undefined}>{identity.email ?? "Sem e-mail"}</p>
                  </div>
                </div>
                <div className="sx-tags">
                  <StatusTag tone={identity.status.tone} size="sm">{identity.status.label}</StatusTag>
                  <span className="sx-class sx-class--dark" data-type={identity.classification.toLowerCase()}>{identity.classification}</span>
                  {identity.frozen && <StatusTag tone="info" size="sm">Saldo congelado</StatusTag>}
                </div>
                <dl className="sx-facts">
                  {identity.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
                  <div><dt>ID</dt><dd><CopyField value={identity.userId} label="ID da gateway" display={`${identity.userId.slice(0, 8)}…`} className="sx-copy" /></dd></div>
                </dl>
                <div className="sx-actions">{actions}</div>
              </>
            )}
            <div role="tablist" aria-orientation="vertical" aria-label="Seções da ficha da gateway" className="sx-nav">
              {groups.map((g) => (
                <div key={g.title} className="sx-nav-group" role="presentation">
                  <p className="sx-nav-title" aria-hidden>{g.title}</p>
                  {g.items.map((item) => (
                    <button key={item.value} id={`sx-tab-${item.value}`} type="button" role="tab" className="sx-nav-item"
                      aria-selected={item.value === section} aria-controls="sx-panel" tabIndex={item.value === section ? 0 : -1}
                      onClick={() => onSection(item.value)} onKeyDown={onKey}>
                      <span className="sx-nav-ic" aria-hidden>{item.icon}</span>
                      <span className="sx-nav-label">{item.label}</span>
                      {item.count ? <><span className="cn-sr"> · {item.count}</span><span className="sx-nav-count" aria-hidden>{item.count}</span></> : null}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </aside>
          <div className="sx-main">
            <header className="sx-head">
              <div className="min-w-0">
                <h2 className="sx-head-title">{current?.label}</h2>
                {current?.hint && <p className="sx-head-hint">{current.hint}</p>}
              </div>
              <DialogPrimitive.Close asChild>
                <IconButton label="Fechar a ficha" variant="soft" size="sm"><X aria-hidden /></IconButton>
              </DialogPrimitive.Close>
            </header>
            {banner}
            <div id="sx-panel" role="tabpanel" aria-labelledby={`sx-tab-${section}`} className="sx-body" tabIndex={-1}>
              {children}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
