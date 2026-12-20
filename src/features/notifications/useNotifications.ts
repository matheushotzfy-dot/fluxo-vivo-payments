import { useCallback } from "react";
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { NOTICE_PAGE, SALE_TYPES, isPinned, type NoticeFilter, type NoticeRow } from "./noticeModel";

export const NOTICES_KEY = "seller-notices";
const COLS = "id,user_id,title,message,type,is_read,created_at,read_at,requires_ack,link_path,meta,batch_id";

const toRow = (r: Record<string, unknown>): NoticeRow => ({
  id: String(r.id), user_id: (r.user_id as string | null) ?? null, title: String(r.title ?? ""), message: String(r.message ?? ""),
  type: String(r.type ?? "info"), is_read: r.is_read === true, created_at: String(r.created_at ?? ""), read_at: (r.read_at as string | null) ?? null,
  requires_ack: r.requires_ack === true, link_path: (r.link_path as string | null) ?? null,
  meta: r.meta && typeof r.meta === "object" && !Array.isArray(r.meta) ? (r.meta as Record<string, unknown>) : null,
  batch_id: (r.batch_id as string | null) ?? null,
});

type Page = { items: NoticeRow[]; next: { at: string; id: string } | null };

/** Quantas não lidas (inclui os avisos fixados). Atualiza pelo realtime de `useNotificationsLive`. */
export function useUnreadCount() {
  const { user } = useAuth();
  const uid = user?.id;
  const q = useQuery({
    queryKey: [NOTICES_KEY, uid, "count"],
    enabled: !!uid,
    staleTime: 20_000,
    refetchOnWindowFocus: true,
    refetchInterval: 120_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", uid!).eq("is_read", false);
      if (error) throw error;
      return count ?? 0;
    },
  });
  return q.data ?? 0;
}

/** Avisos da equipe ainda não confirmados, do mais antigo para o mais novo. */
export function usePinnedNotices() {
  const { user } = useAuth();
  const uid = user?.id;
  return useQuery({
    queryKey: [NOTICES_KEY, uid, "pinned"],
    enabled: !!uid,
    staleTime: 20_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("notifications").select(COLS)
        .eq("user_id", uid!).eq("requires_ack", true).eq("is_read", false)
        .order("created_at", { ascending: true }).limit(20);
      if (error) throw error;
      return (data ?? []).map((r) => toRow(r as Record<string, unknown>));
    },
  });
}

/** Lista do sino, 20 por vez, sem os avisos fixados (eles têm o lugar próprio no topo). */
export function useNoticeList(filter: NoticeFilter, enabled: boolean) {
  const { user } = useAuth();
  const uid = user?.id;
  return useInfiniteQuery({
    queryKey: [NOTICES_KEY, uid, "list", filter],
    enabled: !!uid && enabled,
    staleTime: 20_000,
    initialPageParam: null as Page["next"],
    getNextPageParam: (last: Page) => last.next,
    queryFn: async ({ pageParam }): Promise<Page> => {
      let q = supabase.from("notifications").select(COLS).eq("user_id", uid!)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(NOTICE_PAGE);
      if (filter === "sales") q = q.in("type", [...SALE_TYPES]);
      if (filter === "other") q = q.not("type", "in", `(${SALE_TYPES.join(",")})`);
      if (pageParam) q = q.or(`created_at.lt."${pageParam.at}",and(created_at.eq."${pageParam.at}",id.lt.${pageParam.id})`);
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data ?? []).map((r) => toRow(r as Record<string, unknown>));
      const last = rows[rows.length - 1];
      return { items: rows.filter((r) => !isPinned(r)), next: rows.length === NOTICE_PAGE && last ? { at: last.created_at, id: last.id } : null };
    },
  });
}

/** Ler, marcar todas e confirmar aviso fixado. As telas atualizam na hora e o realtime confirma depois. */
export function useNoticeActions() {
  const { user } = useAuth();
  const uid = user?.id;
  const qc = useQueryClient();

  const patchLists = useCallback((fn: (n: NoticeRow) => NoticeRow) => {
    qc.setQueriesData<InfiniteData<Page>>({ queryKey: [NOTICES_KEY, uid, "list"] }, (old) =>
      old ? { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map(fn) })) } : old);
  }, [qc, uid]);
  const refresh = useCallback(() => { void qc.invalidateQueries({ queryKey: [NOTICES_KEY, uid] }); }, [qc, uid]);

  const markRead = useCallback(async (n: NoticeRow) => {
    if (!uid || n.is_read || n.requires_ack) return;
    patchLists((x) => (x.id === n.id ? { ...x, is_read: true } : x));
    qc.setQueryData<number>([NOTICES_KEY, uid, "count"], (c) => Math.max(0, (c ?? 1) - 1));
    const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", n.id).eq("user_id", uid);
    if (error) refresh();
  }, [uid, qc, patchLists, refresh]);

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    patchLists((x) => (x.requires_ack ? x : { ...x, is_read: true }));
    const { error } = await supabase.rpc("mark_notifications_read");
    refresh();
    if (error) throw error;
  }, [uid, patchLists, refresh]);

  const acknowledge = useCallback(async (n: NoticeRow) => {
    if (!uid) return;
    const before = qc.getQueryData<NoticeRow[]>([NOTICES_KEY, uid, "pinned"]);
    qc.setQueryData<NoticeRow[]>([NOTICES_KEY, uid, "pinned"], (old) => (old ?? []).filter((x) => x.id !== n.id));
    qc.setQueryData<number>([NOTICES_KEY, uid, "count"], (c) => Math.max(0, (c ?? 1) - 1));
    const { error } = await supabase.rpc("acknowledge_notification", { _id: n.id });
    if (error) {
      qc.setQueryData([NOTICES_KEY, uid, "pinned"], before);
      refresh();
      throw error;
    }
    refresh();
  }, [uid, qc, refresh]);

  return { markRead, markAllRead, acknowledge, refresh };
}
