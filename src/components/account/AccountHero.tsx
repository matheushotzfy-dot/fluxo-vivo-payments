import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, ChevronRight, Copy, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useBankAccounts, usePixKeys } from "@/hooks/useQueryData";
import { Button, Icon } from "@/components/kit";
import { friendlyError } from "@/lib/friendlyError";
import {
  AVATAR_TYPES, KYC_DOT, MAX_AVATAR_RAW, accountReadiness, avatarPath, documentLabel, formatDay, hasAddress, kycInfo, memberFor,
  payoutChecklist, sellerTypeLabel, validateAvatarFile, versionedUrl,
} from "./accountMeta";
import { squareAvatarBlob } from "./avatarImage";
import { useSalesCounts } from "./useAccountData";

const AVATAR_BUCKET = "product-images";
const AVATAR_FILES = ["jpg", "png", "webp"];
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

/** Anel de progresso em volta da foto: quanto da conta já está pronto para sacar. */
function Ring({ pct }: { pct: number }) {
  const r = 64, c = 2 * Math.PI * r;
  return (
    <svg className="pf-ring" viewBox="0 0 140 140" aria-hidden>
      <defs>
        <linearGradient id="pf-ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8BDBFF" /><stop offset="1" stopColor="#2F86FF" /></linearGradient>
      </defs>
      <circle cx="70" cy="70" r={r} fill="none" stroke="rgb(255 255 255 / .14)" strokeWidth="5" />
      {pct > 0 && <circle cx="70" cy="70" r={r} fill="none" stroke="url(#pf-ring-g)" strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 70 70)" className="pf-ring-on" />}
    </svg>
  );
}

/**
 * Topo de Minha conta: a peça de assinatura da página. Foto com o anel de quanto falta para sacar, nome, apelido, e-mail,
 * o selo do status real da verificação e, ao lado, o checklist para sacar (cada linha leva à tela onde se resolve).
 */
export function AccountHero() {
  const { user } = useAuth();
  const { profile, updateProfile } = useProfile();
  const sales = useSalesCounts(user?.id);
  const pix = usePixKeys();
  const banks = useBankAccounts();
  const input = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const name = profile?.full_name?.trim() || "Sem nome";
  const status = kycInfo(profile?.account_status);
  const photo = profile?.avatar_url || null;
  const { items, ready } = payoutChecklist({ approved: status.key === "approved", kyc: status.key, hasAddress: hasAddress(profile), pixCount: pix.data?.length ?? 0, bankCount: banks.data?.length ?? 0 });
  const required = items.filter((i) => !i.optional);
  const progress = accountReadiness(items);
  const checking = pix.isLoading || banks.isLoading;

  const pick = () => { if (busy) return; setProblem(null); input.current?.click(); };

  const change = async (file: File) => {
    if (!user?.id || busyRef.current) return;
    const bad = validateAvatarFile(file);
    if (bad) { setProblem(bad); return; }
    busyRef.current = true; setBusy("save"); setProblem(null);
    try {
      let body: Blob = file;
      let mime: string = file.type;
      const square = await squareAvatarBlob(file);
      if (square) { body = square; mime = "image/jpeg"; }
      else if (file.size > MAX_AVATAR_RAW) throw new Error("Não conseguimos reduzir essa foto. Escolha uma menor que 4 MB.");
      const path = avatarPath(user.id, mime);
      const up = await supabase.storage.from(AVATAR_BUCKET).upload(path, body, { upsert: true, contentType: mime });
      if (up.error) throw up.error;
      const url = versionedUrl(supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl, Date.now());
      const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("user_id", user.id);
      if (error) throw error;
      updateProfile({ avatar_url: url });
      toast.success("Foto atualizada");
      // Uma foto só por conta: apaga as de outro formato que sobraram (falha aqui não importa).
      const ext = path.split(".").pop();
      void supabase.storage.from(AVATAR_BUCKET).remove(AVATAR_FILES.filter((e) => e !== ext).map((e) => `${user.id}/avatar.${e}`));
    } catch (e) {
      setProblem(friendlyError(e, "Não foi possível enviar a foto. Tente de novo."));
    } finally {
      busyRef.current = false; setBusy(null);
    }
  };

  const remove = async () => {
    if (!user?.id || busyRef.current) return;
    busyRef.current = true; setBusy("remove"); setProblem(null);
    try {
      const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("user_id", user.id);
      if (error) throw error;
      updateProfile({ avatar_url: null });
      toast.success("Foto removida");
      void supabase.storage.from(AVATAR_BUCKET).remove(AVATAR_FILES.map((e) => `${user.id}/avatar.${e}`));
    } catch (e) {
      setProblem(friendlyError(e, "Não foi possível remover a foto agora."));
    } finally {
      busyRef.current = false; setBusy(null);
    }
  };

  const since = profile?.created_at ? `Desde ${formatDay(profile.created_at)}` : null;
  const total = sales.data?.total ?? 0;

  return (
    <section className="pf-hero cn-rise" style={{ "--d": 1 } as React.CSSProperties} aria-label="Sua conta">
      <svg className="pf-hero-deco" viewBox="0 0 600 400" preserveAspectRatio="xMaxYMid slice" aria-hidden>
        <g fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth="1.5">
          <rect x="360" y="-60" width="260" height="260" rx="64" transform="rotate(45 490 70)" />
          <rect x="420" y="180" width="200" height="200" rx="52" transform="rotate(45 520 280)" />
        </g>
        <circle cx="540" cy="40" r="140" fill="url(#pf-hero-glow)" />
        <defs><radialGradient id="pf-hero-glow"><stop offset="0" stopColor="#8BDBFF" stopOpacity=".38" /><stop offset="1" stopColor="#8BDBFF" stopOpacity="0" /></radialGradient></defs>
      </svg>

      <div className="pf-hero-id">
        <div className="pf-photo" data-busy={busy === "save" || undefined}>
          <Ring pct={progress.pct} />
          <span className="pf-photo-img">
            {photo ? <img src={photo} alt="Sua foto de perfil" /> : <span aria-hidden>{initials(name)}</span>}
          </span>
          {busy === "save" && <span className="pf-photo-veil" role="status"><span className="cn-spinner" aria-hidden /><span className="cn-sr">Enviando a foto</span></span>}
          {/* Atalho de mouse/toque; para o teclado vale o botão com texto ao lado. */}
          <button type="button" className="pf-photo-btn" onClick={pick} disabled={busy !== null} tabIndex={-1} aria-hidden title={photo ? "Trocar foto" : "Adicionar foto"}>
            <Camera aria-hidden />
          </button>
          <input ref={input} type="file" accept={AVATAR_TYPES.join(",")} className="cn-sr" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void change(f); }} />
        </div>

        <div className="pf-hero-who">
          <span className="cn-glasschip pf-kyc" data-dot={KYC_DOT[status.key]}><i aria-hidden />{status.label}</span>
          <h2 className="pf-hero-name">{name}</h2>
          <p className="pf-hero-mail">
            {profile?.nickname && <b>@{profile.nickname}</b>}
            <span>{profile?.email || user?.email || "—"}</span>
          </p>
          <ul className="pf-hero-chips" aria-label="Dados da conta">
            <li>{sellerTypeLabel(profile?.seller_type, profile?.document_type)}</li>
            <li><Lock aria-hidden />{documentLabel(profile)}</li>
            {since && <li title={since}>Na CoinPag há {memberFor(profile?.created_at)}</li>}
          </ul>
          <div className="pf-hero-actions">
            <Button variant="glass" size="sm" icon={<Camera />} onClick={pick} disabled={busy !== null}>{photo ? "Trocar foto" : "Adicionar foto"}</Button>
            {photo && <Button variant="glass" size="sm" icon={<Trash2 />} onClick={() => void remove()} busy={busy === "remove"} disabled={busy === "save"}>Remover</Button>}
          </div>
          {problem && <p role="alert" className="pf-hero-error">{problem}</p>}
        </div>
      </div>

      <dl className="pf-hero-facts">
        <div>
          <dt>Vendas aprovadas</dt>
          <dd>{sales.isLoading ? <span className="pf-skel" /> : sales.isError ? "—" : <span className="cn-num">{total.toLocaleString("pt-BR")}</span>}</dd>
          <small>{sales.isError ? "Não foi possível carregar" : sales.data ? `${sales.data.last30.toLocaleString("pt-BR")} nos últimos 30 dias` : "\u00a0"}</small>
        </div>
        <div>
          <dt>Conta criada</dt>
          <dd>{formatDay(profile?.created_at)}</dd>
          <small>{memberFor(profile?.created_at) === "hoje" ? "hoje mesmo" : `há ${memberFor(profile?.created_at)}`}</small>
        </div>
        <div>
          <dt>ID da conta</dt>
          <dd className="pf-hero-id-value">
            <span className="cn-code" title={user?.id}>{user?.id ? `${user.id.slice(0, 8)}…` : "—"}</span>
            {user?.id && (
              <button type="button" className="pf-copy" aria-label="Copiar o ID da conta" title="Copiar o ID da conta"
                onClick={() => { void navigator.clipboard?.writeText(user.id).then(() => toast.success("ID da conta copiado"), () => toast.error("Não deu para copiar")); }}>
                <Copy aria-hidden />
              </button>
            )}
          </dd>
          <small>use ao falar com o suporte</small>
        </div>
      </dl>

      <aside className="pf-check cn-glass" aria-labelledby="pf-check-title">
        <div className="pf-check-head">
          <h3 id="pf-check-title">Para sacar</h3>
          <span className="cn-num">{checking ? "…" : `${progress.done} de ${progress.total}`}</span>
        </div>
        <ul>
          {required.map((i) => {
            const unknown = (i.key === "pix" && pix.isError);
            const body = (
              <>
                <span className="pf-check-mark" data-done={i.done || undefined} aria-hidden>{i.done ? <Icon name="check" size={14} /> : null}</span>
                <span className="pf-check-text">
                  <b>{i.label}<span className="cn-sr">{i.done ? ", concluído" : ", pendente"}</span></b>
                  <small>{unknown ? "Não conseguimos conferir agora." : i.text}</small>
                </span>
                <ChevronRight className="pf-check-go" aria-hidden />
              </>
            );
            return <li key={i.key}><Link to={i.to} className="pf-check-row">{body}</Link></li>;
          })}
        </ul>
        {ready ? (
          <Button asChild variant="white" size="sm" block icon={<Icon name="withdraw" size={16} />} className="pf-check-cta"><Link to="/financeiro/saques">Pedir um saque</Link></Button>
        ) : (
          <p className="pf-check-foot">{progress.total - progress.done === 1 ? "Falta 1 passo para liberar os saques." : `Faltam ${progress.total - progress.done} passos para liberar os saques.`}</p>
        )}
      </aside>
    </section>
  );
}
