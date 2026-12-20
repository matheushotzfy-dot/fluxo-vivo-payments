/**
 * Popup de verificação de conta (KYC): um documento por vez, com as mesmas regras da aba Identidade
 * (`features/kyc/kycFiles.ts`): prepara a foto, sobe com nome versionado, apaga a anterior e só envia para análise
 * com tudo enviado. Fechar ou "Fazer depois" adia por 3 dias, gravado na conta (nunca no navegador).
 * Não abre em Minha conta (a aba Identidade já é a tela completa disso).
 *
 * Desenho: tamanho de aplicativo, dois lados. À esquerda a cena marinho com o andamento (anel, documentos);
 * à direita o documento da vez (o espaço ilustrado e como a foto deve ficar). No celular vira folha que sobe de baixo
 * e o andamento encolhe para uma fileira de pílulas.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Clock, Lock, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useKycStatus } from "@/hooks/useKycStatus";
import { Button, CnRoot, Icon, IconButton, Notice, useCnAttrs } from "@/components/kit";
import { KycGuide } from "./kyc/KycGuide";
import { BASE_STEPS, CNPJ_STEP, type KycDocType } from "./kyc/kycSteps";
import { DocSlot } from "./account/DocSlot";
import { useKycDocs } from "./account/useAccountData";
import { prepareKycFile, submitKyc, uploadKycDoc } from "@/features/kyc/kycFiles";
import "./kyc/kyc.css";

/** Anel do andamento na cena marinho. */
function Meter({ done, total }: { done: number; total: number }) {
  const r = 34, c = 2 * Math.PI * r, pct = total ? done / total : 0;
  return (
    <svg className="kp-meter-ring" viewBox="0 0 84 84" aria-hidden>
      <defs><linearGradient id="kp-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8BDBFF" /><stop offset="1" stopColor="#2F86FF" /></linearGradient></defs>
      <circle cx="42" cy="42" r={r} fill="none" stroke="rgb(255 255 255 / .14)" strokeWidth="7" />
      {pct > 0 && <circle cx="42" cy="42" r={r} fill="none" stroke="url(#kp-ring)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 42 42)" className="kp-meter-on" />}
      <text x="42" y="47" textAnchor="middle" className="kp-meter-n">{done}<tspan className="kp-meter-of">/{total}</tspan></text>
    </svg>
  );
}

function PopupBody() {
  const { user } = useAuth();
  const { profile, refresh } = useProfile();
  const kyc = useKycStatus();
  const attrs = useCnAttrs();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isCnpj = profile?.document_type === "cnpj";
  const steps = useMemo(() => (isCnpj ? [...BASE_STEPS, CNPJ_STEP] : [...BASE_STEPS]), [isCnpj]);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(0);
  const [busy, setBusy] = useState<KycDocType | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const snoozedUntil = profile?.kyc_popup_snoozed_until ?? null;
  const docs = useKycDocs(user?.id, open);
  const sent = (t: KycDocType) => !!docs.data?.docs[t];
  const doneCount = steps.filter((s) => sent(s.type)).length;
  const allDone = doneCount === steps.length;
  const step = steps[Math.min(current, steps.length - 1)];
  const rejected = kyc.state === "rejected";

  useEffect(() => {
    if (!user?.id || !profile || !kyc.resolved) return undefined;
    // Só pede documentos de quem ainda precisa enviar (nova ou reprovada).
    if (kyc.state !== "pending" && kyc.state !== "rejected") { if (!finished) setOpen(false); return undefined; }
    if (pathname.startsWith("/perfil")) return undefined;
    if (snoozedUntil && new Date(snoozedUntil).getTime() > Date.now()) return undefined;
    const t = window.setTimeout(() => setOpen(true), 800);
    return () => window.clearTimeout(t);
  }, [user?.id, profile, kyc.state, kyc.resolved, snoozedUntil, pathname, finished]);

  // Ao abrir, começa pelo primeiro documento que falta.
  useEffect(() => {
    if (!open || !docs.data) return;
    const first = steps.findIndex((s) => !docs.data.docs[s.type]);
    if (first >= 0) setCurrent(first);
    // só na primeira leitura de cada abertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, docs.isSuccess]);

  const later = useCallback(async () => {
    setOpen(false);
    if (finished) return;
    const { error } = await supabase.rpc("snooze_my_kyc_popup");
    if (error) console.warn("[kyc] snooze failed", error.message);
    else void refresh();
  }, [finished, refresh]);

  const upload = useCallback(async (raw: File) => {
    if (!user?.id || busy) return;
    const type = step.type;
    setBusy(type); setProblem(null);
    try {
      const prepared = await prepareKycFile(raw, type);
      if (!prepared.file) { setProblem(prepared.error); return; }
      const res = await uploadKycDoc(user.id, type, prepared.file);
      if (!res.ok) { setProblem(res.error); return; }
      const fresh = (await docs.refetch()).data;
      const nextMissing = steps.findIndex((s) => s.type !== type && !fresh?.docs[s.type]);
      if (nextMissing >= 0) window.setTimeout(() => setCurrent(nextMissing), 350);
    } catch {
      setProblem("Não foi possível enviar. Confira a conexão e tente de novo.");
    } finally {
      setBusy(null);
    }
  }, [user?.id, busy, step, steps, docs]);

  const submit = useCallback(async () => {
    if (sending) return;
    setSending(true); setSendError(null);
    const res = await submitKyc();
    setSending(false);
    if (!res.ok) { setSendError(res.error); return; }
    setFinished(true);
    void refresh();
  }, [sending, refresh]);

  if (!step) return null;
  const locked = !!busy || sending;
  const go = (i: number) => { setProblem(null); setCurrent(i); };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(v) => { if (!v && !locked) void later(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay {...attrs} className="cn-overlay kp-overlay" />
        <DialogPrimitive.Content {...attrs} className="kp-dialog" aria-describedby={undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus(); }}
          onEscapeKeyDown={(e) => { if (locked) e.preventDefault(); }} onInteractOutside={(e) => { if (locked) e.preventDefault(); }}>
          {/* ── Lado do andamento: cena marinho ── */}
          <aside className="kp-rail">
            <div className="kp-rail-head">
              <span className="kp-badge" aria-hidden><Icon name={finished ? "check" : "shield"} size={22} /></span>
              <div className="min-w-0">
                <DialogPrimitive.Title className="kp-title">{finished ? "Documentos enviados" : rejected ? "Envie os documentos de novo" : "Verifique sua conta"}</DialogPrimitive.Title>
                <p className="kp-sub">{finished ? "Agora é com a nossa equipe." : "A verificação libera os saques. Leva uns 2 minutos."}</p>
              </div>
            </div>

            <div className="kp-meter">
              <Meter done={doneCount} total={steps.length} />
              <div className="min-w-0">
                <p className="kp-meter-txt">{doneCount} de {steps.length} enviados</p>
                <p className="kp-meter-sub">{finished ? "Em análise pela equipe" : allDone ? "Pronto para enviar à análise" : `Documento ${current + 1} de ${steps.length}`}</p>
              </div>
            </div>

            <ol className="kp-steps" aria-label="Documentos">
              {steps.map((s, i) => (
                <li key={s.type}>
                  <button type="button" disabled={finished || locked} onClick={() => go(i)} aria-current={!finished && i === current ? "step" : undefined} data-done={sent(s.type) || undefined} className="kp-step">
                    <span className="kp-step-mark" aria-hidden>{sent(s.type) ? <Icon name="check" size={14} /> : i + 1}</span>
                    <span className="kp-step-txt">
                      <b>{s.short}</b>
                      <small>{sent(s.type) ? "Enviado" : "Falta enviar"}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>

            <p className="kp-private"><Lock aria-hidden />Seus documentos ficam numa área privada. Só a equipe que faz a análise consegue abrir.</p>
          </aside>

          {/* ── Lado do documento da vez ── */}
          <div className="kp-main">
            <DialogPrimitive.Close asChild disabled={locked}>
              <button type="button" className="kp-close" aria-label="Fechar" title="Fechar"><X aria-hidden /></button>
            </DialogPrimitive.Close>

            {finished ? (
              <div className="kp-body kp-done">
                <span className="kp-done-badge" aria-hidden><Icon name="check" size={34} /></span>
                <p className="kp-done-txt">
                  A equipe vai conferir os {steps.length} documentos. Quando a análise terminar, você recebe um aviso no painel e a situação aparece em Minha conta, na aba Identidade.
                </p>
                <ul className="kp-done-list" aria-label="Documentos enviados">
                  {steps.map((s) => <li key={s.type}><Icon name="check" size={14} />{s.short}</li>)}
                </ul>
              </div>
            ) : (
              <div className="kp-body">
                <header className="kp-doc-head">
                  <p className="kp-eyebrow">Documento {current + 1} de {steps.length}</p>
                  <h3 className="kp-doc-title">{step.label}</h3>
                  <p className="kp-doc-desc">{step.desc}</p>
                </header>
                {rejected && profile?.kyc_rejection_reason && (
                  <Notice tone="warn" title="Motivo da reprovação">{profile.kyc_rejection_reason}</Notice>
                )}
                {docs.isError ? (
                  <Notice tone="bad" title="Não conseguimos conferir o que já foi enviado" actions={<Button size="sm" onClick={() => void docs.refetch()}>Tentar de novo</Button>} />
                ) : (
                  <div className="kp-stage" key={step.type}>
                    <DocSlot step={step} doc={docs.data?.docs[step.type]} editable={!docs.isLoading} busy={busy === step.type} problem={problem} showTip={false} compact onFile={(f) => void upload(f)} />
                    <div className="kp-aside">
                      <KycGuide step={step} />
                      {!step.rules.some((r) => r.toLowerCase().startsWith(step.tip.toLowerCase().slice(0, 14))) && <p className="kp-tip"><Icon name="bulb" size={16} />{step.tip}</p>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {sendError && <div className="kp-error"><Notice tone="bad">{sendError}</Notice></div>}

            <footer className="kp-foot">
              {!finished && (
                <Button variant="ghost" icon={<Clock />} onClick={() => void later()} disabled={locked} className="kp-later">Fazer depois</Button>
              )}
              {finished ? (
                <>
                  <Button onClick={() => { setOpen(false); navigate("/perfil?tab=identidade"); }}>Ver a verificação</Button>
                  <Button variant="primary" onClick={() => setOpen(false)}>Fechar</Button>
                </>
              ) : allDone ? (
                <Button variant="primary" icon={<Send />} onClick={() => void submit()} busy={sending} disabled={!!busy}>{sending ? "Enviando…" : "Enviar para análise"}</Button>
              ) : (
                <>
                  <IconButton label="Documento anterior" variant="secondary" onClick={() => go(Math.max(0, current - 1))} disabled={current === 0 || !!busy}><ArrowLeft aria-hidden /></IconButton>
                  {current >= steps.length - 1
                    ? <Button variant="primary" icon={<Send />} disabled title="Envie todos os documentos primeiro">Enviar para análise</Button>
                    : <Button variant="primary" iconEnd={<Icon name="arrow-right" size={16} />} onClick={() => go(current + 1)} disabled={!!busy}>Próximo documento</Button>}
                </>
              )}
            </footer>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function KycOnboardingPopup() {
  // A casca monta o popup fora do escopo do kit: o CnRoot dá os tokens ao portal (sem pintar nada na página).
  return <CnRoot area="seller" className="contents"><PopupBody /></CnRoot>;
}
