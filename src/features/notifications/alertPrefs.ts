import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_PREFS, parsePrefs, type AlertPrefs } from "./noticeModel";

/** O que aparece na tela quando entra venda ou Pix: guardado por conta, neste aparelho. */
const EVENT = "vp:live-alerts";
const keyFor = (uid: string) => `vp-live-alerts:${uid}`;

const cache = new Map<string, { raw: string | null; value: AlertPrefs }>();

export function readAlertPrefs(uid: string | null | undefined): AlertPrefs {
  if (!uid) return DEFAULT_PREFS;
  let raw: string | null = null;
  try { raw = localStorage.getItem(keyFor(uid)); } catch { /* modo privado */ }
  const hit = cache.get(uid);
  if (hit && hit.raw === raw) return hit.value;
  const value = parsePrefs(raw);
  cache.set(uid, { raw, value });
  return value;
}

const subscribe = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  window.addEventListener("storage", notify);
  return () => { window.removeEventListener(EVENT, notify); window.removeEventListener("storage", notify); };
};

export function useAlertPrefs(uid: string | null | undefined) {
  const prefs = useSyncExternalStore(subscribe, () => readAlertPrefs(uid), () => DEFAULT_PREFS);
  const set = useCallback((patch: Partial<AlertPrefs>) => {
    if (!uid) return;
    const next = { ...readAlertPrefs(uid), ...patch };
    try { localStorage.setItem(keyFor(uid), JSON.stringify(next)); } catch { /* modo privado */ }
    window.dispatchEvent(new Event(EVENT));
  }, [uid]);
  return { prefs, set };
}
