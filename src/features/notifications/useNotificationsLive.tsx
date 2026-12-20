import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { uniqueChannelName } from "@/lib/realtime";
import { useAuth } from "@/hooks/useAuth";
import { notifyState } from "@/hooks/useSupportUnread";
import { readAlertPrefs } from "./alertPrefs";
import { SaleToast } from "./SaleToast";
import { playSaleSound } from "./saleSound";
import { NOTICES_KEY } from "./useNotifications";
import { brl, burstText, firstName, isSaleType, mergeBurst, methodLabel, saleFacts, type Burst, type LiveItem, type LiveKind } from "./noticeModel";

type Row = Record<string, unknown>;
const nameCache = new Map<string, string | null>();

/** Nome do produto (ou do link de pagamento) para o aviso de Pix; guarda o que já buscou. */
async function chargeName(tx: Row): Promise<string | null> {
  const key = tx.product_id ? `p:${tx.product_id}` : tx.payment_link_id ? `l:${tx.payment_link_id}` : null;
  if (!key) return null;
  if (nameCache.has(key)) return nameCache.get(key) ?? null;
  const res = tx.product_id
    ? await supabase.from("products").select("name").eq("id", String(tx.product_id)).maybeSingle()
    : await supabase.from("payment_links").select("title").eq("id", String(tx.payment_link_id)).maybeSingle();
  const d = res.data as { name?: string; title?: string } | null;
  const name = (d?.name ?? d?.title ?? "").trim() || null;
  nameCache.set(key, name);
  return name;
}

function systemNotice(b: Burst, open: (href: string) => void) {
  if (typeof document === "undefined" || !document.hidden || notifyState() !== "granted") return;
  const t = burstText(b);
  let privacy = false;
  try { privacy = localStorage.getItem("privacy_mode") === "true"; } catch { /* modo privado */ }
  const body = [privacy ? null : `${t.caption}: ${brl(b.total)}`, t.line].filter(Boolean).join("\n");
  try {
    const n = new Notification(t.title, { body, icon: "/favicon.png", tag: `vp-${b.kind}-${b.startedAt}` });
    n.onclick = () => { window.focus(); open(t.href); n.close(); };
  } catch { /* navegador sem suporte */ }
}

/**
 * Montado uma vez no painel do seller. Escuta as notificações da conta (o sino e os avisos fixados
 * atualizam sozinhos) e as cobranças novas, e mostra na tela "Venda aprovada" e "Pix gerado"
 * conforme as preferências do sino.
 */
export function useNotificationsLive(): void {
  const { user } = useAuth();
  const uid = user?.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const go = useRef(navigate);
  go.current = navigate;
  const bursts = useRef<Record<LiveKind, Burst | null>>({ sale: null, pix: null });

  useEffect(() => {
    if (!uid) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => void qc.invalidateQueries({ queryKey: [NOTICES_KEY, uid] }), 300); };

    const show = (item: LiveItem) => {
      const prefs = readAlertPrefs(uid);
      if (item.kind === "sale" ? !prefs.sale : !prefs.pix) return;
      const prev = bursts.current[item.kind];
      const b = mergeBurst(prev, item, Date.now());
      if (b === prev) return;
      bursts.current[item.kind] = b;
      const id = `vp-live-${b.kind}-${b.startedAt}`;
      toast.custom((t) => (
        <SaleToast burst={b} onOpen={(href) => { toast.dismiss(t); go.current(href); }} onClose={() => toast.dismiss(t)} />
      ), { id, duration: b.kind === "sale" ? 9000 : 6500, style: { padding: 0, background: "transparent", border: "none", boxShadow: "none" } });
      if (b.kind === "sale" && prefs.sound) playSaleSound();
      systemNotice(b, (href) => go.current(href));
    };

    const channel = supabase
      .channel(uniqueChannelName(`notices-live-${uid}`))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, (payload) => {
        refresh();
        const n = payload.new as Row;
        if (!isSaleType(String(n.type ?? ""))) return;
        const f = saleFacts((n.meta as Record<string, unknown>) ?? null);
        show({ kind: "sale", id: String(n.id), txId: f.txId, amount: f.net ?? 0, gross: f.gross, product: f.product, method: f.method, buyer: f.buyer });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "transactions", filter: `user_id=eq.${uid}` }, (payload) => {
        const tx = payload.new as Row;
        if (String(tx.status ?? "") !== "pending" || String(tx.payment_method ?? "").toLowerCase() !== "pix") return;
        const amount = Number(tx.amount);
        void chargeName(tx).catch(() => null).then((product) => show({
          kind: "pix", id: String(tx.id), txId: String(tx.id), amount: Number.isFinite(amount) ? amount : 0, gross: null,
          product, method: methodLabel(tx.payment_method), buyer: firstName(tx.customer_name),
        }));
      })
      .subscribe((status) => { if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") refresh(); });

    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [uid, qc]);
}
