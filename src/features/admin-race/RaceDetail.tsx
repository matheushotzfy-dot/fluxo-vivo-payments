import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Flag, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, ErrorState, Notice, SkeletonRows, StatusTag } from "@/components/kit";
import { useConfirm } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import { TAG } from "@/features/admin-support/TicketThread";
import { friendlyError } from "@/lib/friendlyError";
import { PremiumSegmented } from "@/pages/admin/tabs/AdminPremium";
import { AssetThumb } from "./AssetField";
import { HistoryPanel } from "./HistoryPanel";
import { PrizesPanel } from "./PrizesPanel";
import { RaceDialog } from "./RaceDialog";
import { RankingPanel } from "./RankingPanel";
import { WinnersPanel } from "./WinnersPanel";
import { DETAIL_KEY, callRpc, removeRaceFiles, useRefreshRace } from "./raceApi";
import { parseRaceDetail, phaseLine, phaseOf, plural, raceTag, shortDate, brl2, type RaceDetail as Detail } from "./raceModel";

type View = "ranking" | "premios" | "premiados" | "historico";

/** Uma corrida por inteiro: situação, avisos, ações e as quatro abas. */
export function RaceDetail({ id, onDeleted, onSaved }: { id: string; onDeleted: () => void; onSaved: (id: string) => void }) {
  const refresh = useRefreshRace();
  const [view, setView] = useState<View>("ranking");

  const q = useQuery({
    queryKey: [...DETAIL_KEY, id],
    queryFn: async () => parseRaceDetail(await callRpc("get_admin_race_detail", { _id: id })),
    refetchInterval: 60_000,
  });

  if (q.isError && !q.data) return <Card pad><ErrorState title="Não foi possível carregar a corrida." text={friendlyError(q.error, "Confira sua conexão e tente de novo.")} onRetry={() => void q.refetch()} /></Card>;
  if (!q.data) return <Card pad aria-busy="true"><SkeletonRows rows={6} /><span className="cn-sr">Carregando a corrida…</span></Card>;

  return <Loaded detail={q.data} view={view} setView={setView} stale={q.isError} onRetry={() => void q.refetch()} refresh={refresh} onDeleted={onDeleted} onSaved={onSaved} />;
}

function Loaded({ detail, view, setView, stale, onRetry, refresh, onDeleted, onSaved }: {
  detail: Detail; view: View; setView: (v: View) => void; stale: boolean; onRetry: () => void; refresh: () => void; onDeleted: () => void; onSaved: (id: string) => void;
}) {
  const { race, prizes, entries, history } = detail;
  const { ask, dialog: confirmDialog } = useConfirm();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [editOpen, setEditOpen] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const tag = raceTag(race);
  const phase = phaseOf(race);
  const fictional = entries.filter((e) => !e.seller_id).length;
  const otherLive = detail.live_title && !race.is_live ? detail.live_title : null;
  const hasSales = detail.totals.sales > 0;

  const setActive = useMutation({
    mutationFn: (a: { active: boolean; replace: boolean }) => callRpc("admin_set_race_active", { _id: race.id, _active: a.active, _replace: a.replace }),
    onSuccess: (_d, a) => { toast.success(a.active ? "Corrida no ar. Os sellers já veem." : "Corrida tirada do ar."); refresh(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível mudar a situação da corrida. Nada mudou.")),
  });

  const remove = useMutation({
    mutationFn: () => callRpc("admin_delete_race", { _id: race.id }),
    onSuccess: () => { toast.success(`“${race.title}” foi apagada.`); void removeRaceFiles(race.id); refresh(); onDeleted(); },
    onError: (e) => setServerError(friendlyError(e, "Não foi possível apagar a corrida. Nada mudou.")),
  });

  const putLive = async () => {
    setServerError(null);
    const warnings = [
      otherLive ? `Já existe uma corrida no ar: “${otherLive}”. Ela sai do ar para esta entrar, porque os sellers só veem uma por vez.` : "Os sellers passam a ver esta corrida, com ranking e prêmios.",
      phase === "ended" ? ` Atenção: esta corrida já terminou em ${shortDate(race.ends_at)}.` : phase === "upcoming" ? ` Ela começa em ${shortDate(race.starts_at)}; até lá o ranking fica zerado.` : "",
      prizes.length === 0 ? " Ela ainda não tem prêmios." : "",
      fictional > 0 ? ` O ranking tem ${plural(fictional, "participante sem conta", "participantes sem conta")} que os sellers verão como pessoas reais.` : "",
    ].join("");
    const ok = await ask({ title: otherLive ? `Trocar a corrida no ar por “${race.title}”?` : `Colocar “${race.title}” no ar?`, tone: "warning", confirmLabel: otherLive ? "Trocar corrida" : "Colocar no ar", icon: <Eye className="h-5 w-5" />, description: warnings });
    if (ok) setActive.mutate({ active: true, replace: otherLive !== null });
  };

  const takeDown = async () => {
    setServerError(null);
    const ok = await ask({ title: `Tirar “${race.title}” do ar?`, tone: "warning", confirmLabel: "Tirar do ar", icon: <EyeOff className="h-5 w-5" />,
      description: "Os sellers deixam de ver esta corrida. Ranking, prêmios e valores fixos ficam guardados; dá para colocar no ar de novo." });
    if (ok) setActive.mutate({ active: false, replace: false });
  };

  const onDelete = () => {
    setServerError(null);
    sensitive.confirm(`Apagar “${race.title}” de vez, com ${plural(prizes.length, "prêmio", "prêmios")} e ${plural(entries.length, "valor fixo", "valores fixos")}. Isso não pode ser desfeito.`, async () => { await remove.mutateAsync().catch(() => undefined); });
  };

  const deleteBlock = race.is_active ? "Tire a corrida do ar antes de apagar." : hasSales ? `Tem ${plural(detail.totals.sales, "venda real", "vendas reais")} no período: oculte em vez de apagar.` : null;
  const busy = setActive.isPending || remove.isPending;

  return (
    <div className="rc-detail">
      <section className="rc-hero" aria-label="A corrida">
        <AssetThumb url={race.banner_url} alt={`Banner de ${race.title}`} className="rc-hero-art" icon={<Flag aria-hidden />} />
        <div className="rc-hero-main">
          <div className="rc-hero-top">
            <h2>{race.title}</h2>
            <StatusTag tone={TAG[tag.tone]} size="sm" live={race.is_live && phase === "running"}>{tag.label}</StatusTag>
          </div>
          <p className="rc-hero-when">{shortDate(race.starts_at)} a {shortDate(race.ends_at)}, horário de Brasília</p>
          <p className="rc-hero-phase">{phaseLine(race)}</p>
          {race.description && <p className="rc-hero-desc">{race.description}</p>}
        </div>
        <dl className="rc-hero-figs">
          <div><dt>Participantes reais</dt><dd>{detail.totals.participants.toLocaleString("pt-BR")}</dd></div>
          <div><dt>Faturamento</dt><dd>{brl2(detail.totals.revenue_cents)}</dd></div>
          <div><dt>Vendas</dt><dd>{detail.totals.sales.toLocaleString("pt-BR")}</dd></div>
        </dl>
        <p className="cn-sr">{plural(detail.totals.participants, "participante real", "participantes reais")}, {brl2(detail.totals.revenue_cents)} em {plural(detail.totals.sales, "venda", "vendas")}</p>
        <div className="rc-hero-act">
          {race.is_active
            ? <Button variant="glass" icon={<EyeOff />} disabled={busy} onClick={() => void takeDown()}>Tirar do ar</Button>
            : <Button variant="white" bubble icon={<Eye />} busy={setActive.isPending} disabled={busy} onClick={() => void putLive()}>Colocar no ar</Button>}
          <Button variant="glass" icon={<Pencil />} disabled={busy} onClick={() => setEditOpen(true)}>Editar</Button>
          <Button variant="glass" icon={<Trash2 />} disabled={busy || deleteBlock !== null} title={deleteBlock ?? undefined} onClick={onDelete} aria-label={`Apagar ${race.title}`} className="rc-del">Apagar</Button>
          {deleteBlock && <span className="rc-hero-block">{deleteBlock}</span>}
        </div>
      </section>

      {serverError && <Notice tone="bad">{serverError}</Notice>}
      {stale && <Notice tone="warn" actions={<button type="button" className="cn-link" onClick={onRetry}>Tentar de novo</button>}>Não conseguimos atualizar agora; o que está na tela pode estar desatualizado.</Notice>}

      <Notices detail={detail} fictional={fictional} />

      <Card className="rc-board">
        <div className="rc-board-tabs">
          <PremiumSegmented<View> value={view} onChange={setView} options={[
            { value: "ranking", label: "Ranking" }, { value: "premios", label: `Prêmios${prizes.length ? ` · ${prizes.length}` : ""}` },
            { value: "premiados", label: "Quem leva" }, { value: "historico", label: "Histórico" },
          ]} />
        </div>
        <div className="rc-board-body">
          {view === "ranking" && <RankingPanel detail={detail} onChanged={refresh} />}
          {view === "premios" && <PrizesPanel detail={detail} onChanged={refresh} />}
          {view === "premiados" && <WinnersPanel detail={detail} />}
          {view === "historico" && <HistoryPanel history={history} />}
        </div>
      </Card>

      <RaceDialog race={race} open={editOpen} onClose={() => setEditOpen(false)} onDone={onSaved} />
      {confirmDialog}
      {sensitive.dialog}
    </div>
  );
}

/** Avisos do que está errado agora, só quando a corrida está visível para os sellers. */
function Notices({ detail, fictional }: { detail: Detail; fictional: number }) {
  const { race, prizes } = detail;
  const items: string[] = [];
  if (race.is_live) {
    if (phaseOf(race) === "ended") items.push(`Esta corrida terminou em ${shortDate(race.ends_at)} e continua visível para os sellers. Tire do ar ou coloque a próxima.`);
    if (fictional > 0) items.push(`${plural(fictional, "participante sem conta aparece", "participantes sem conta aparecem")} no ranking como pessoas reais. Sellers de verdade estão disputando contra quem não existe.`);
    if (prizes.length === 0) items.push("A corrida está no ar sem nenhum prêmio cadastrado.");
  } else if (fictional > 0 && race.is_active === false) {
    items.push(`${plural(fictional, "participante sem conta", "participantes sem conta")} no ranking. Se a corrida for ao ar assim, os sellers verão como pessoas reais.`);
  }
  if (items.length === 0) return null;
  return (
    <Notice tone="warn" title={race.is_live ? "Os sellers estão vendo isto agora" : "Antes de colocar no ar"}>
      <ul className="rc-notices">{items.map((t) => <li key={t}>{t}</li>)}</ul>
    </Notice>
  );
}

