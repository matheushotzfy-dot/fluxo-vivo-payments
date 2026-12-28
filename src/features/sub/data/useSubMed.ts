/**
 * MED da Sub no site real (`deploy/banco/sub-2026-12-28-06-med.sql`): infrações ligadas ao Pix recebido e à cobrança,
 * com valor bloqueado, prazos, linha do tempo e defesa com anexos no bucket privado `sub-med`.
 * As disputas antigas (`disputes_seller`) continuam aparecendo na tela, ao lado destas.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MedCase } from "@/features/sub/ops/opsTypes";
import { SUB_REAL, centsToBrl, subRpc } from "./subRpc";

interface ServerMed {
  id: string; public_id: string; e2e: string; txid: string | null; charge_ref: string | null; subconta: { id: string; name: string } | null; payer: string | null;
  amount_cents: number; blocked_cents: number; reason: string | null; status: MedCase["status"]; opened_at: string; sub_deadline: string | null; partner_deadline: string | null;
  paid_at: string | null; finalized_at: string | null; refunded_cents: number;
  timeline: Array<{ at: string; label: string; tone: "ok" | "warn" | "bad" | "run" | "neutral" }>;
  defense: { text: string; files: Array<{ path: string; name: string; size: number }>; at: string; by: string } | null;
}

export function toMedCase(m: ServerMed): MedCase {
  return {
    id: m.id, e2e: m.e2e, txid: m.txid, chargeId: m.charge_ref, subconta: m.subconta, payer: m.payer,
    amount: centsToBrl(m.amount_cents), blocked: centsToBrl(m.blocked_cents), reason: m.reason, status: m.status, openedAt: m.opened_at,
    subDeadline: m.sub_deadline, partnerDeadline: m.partner_deadline, paidAt: m.paid_at, timeline: m.timeline ?? [],
    defense: m.defense ? { text: m.defense.text, files: (m.defense.files ?? []).map((f) => ({ name: f.name, size: f.size })), at: m.defense.at, by: m.defense.by } : null,
    decision: m.finalized_at ? { at: m.finalized_at, label: m.status === "aceita" ? "Devolvido ao pagador" : m.status === "rejeitada" ? "A seu favor" : "Cancelada", refunded: centsToBrl(m.refunded_cents) } : null,
  };
}

export function useSubMed() {
  return useQuery({
    queryKey: ["sub", "med"],
    enabled: SUB_REAL,
    queryFn: async () => {
      const r = await subRpc<{ items: ServerMed[]; rate30d: number }>("sub_list_med", { _env: "producao", _limit: 300 });
      return { cases: r.items.map(toMedCase), rate30d: Number(r.rate30d ?? 0), companyId: null as string | null };
    },
    // Conta sem empresa da Sub (conta antiga): só as disputas antigas aparecem.
    retry: (n, e) => !/ligada a uma empresa/i.test(String((e as Error)?.message)) && n < 2,
  });
}

/** Sobe os anexos para `sub-med/<empresa>/<infração>/` e manda a defesa (o servidor confere pasta, tamanho e prazo). */
export async function sendSubMedDefense(companyId: string, infractionId: string, text: string, files: Array<{ name: string; file?: File }>) {
  const uploaded: Array<{ path: string; name: string }> = [];
  for (const f of files) {
    if (!f.file) continue;
    const ext = (f.name.split(".").pop() ?? "pdf").toLowerCase();
    const base = f.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 80) || "anexo";
    const token = (crypto.randomUUID?.() ?? `${Date.now()}`).replace(/[^a-z0-9]/gi, "").slice(0, 12);
    const path = `${companyId}/${infractionId}/${token}_${base}.${ext === "jpeg" ? "jpeg" : ext}`;
    const up = await supabase.storage.from("sub-med").upload(path, f.file, { contentType: f.file.type, upsert: false });
    if (up.error) throw new Error(`Não conseguimos enviar o anexo ${f.name}. Confira o formato (PDF, JPG ou PNG, até 10 MB) e tente de novo.`);
    uploaded.push({ path, name: f.name.slice(0, 120) });
  }
  return subRpc("sub_submit_med_defense", { _id: infractionId, _text: text, _files: uploaded });
}
