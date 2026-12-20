import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Paperclip, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Dialog, Notice, ProgressTrack } from "@/components/kit";
import { Cover, Figs, Tag, Timeline, Who, XSection, XState, int, plural, useLast } from "@/features/admin-content/parts";
import { dateLabel } from "@/features/admin-disputes/disputesModel";
import { courseContentPathFromUrl, signCourseFile } from "@/lib/courseFiles";
import { friendlyError } from "@/lib/friendlyError";
import { openExternal } from "@/lib/safeUrl";
import { HoldDialog, type HoldTarget } from "./HoldDialog";
import { courseAttention, courseState, durationLabel, historyLabel, parseCourseDetail, productStateLabel, videoKind, type CourseDetail, type CourseItem } from "./coursesModel";

/** Abre o vídeo da aula: link externo direto; arquivo enviado com link assinado e temporário. */
async function openLesson(url: string) {
  if (!courseContentPathFromUrl(url)) {
    if (!openExternal(url)) toast.error("Esse link de vídeo não é válido.");
    return;
  }
  // a janela abre já no clique, senão o navegador bloqueia o pop-up depois de esperar o link assinado
  const w = window.open("", "_blank");
  try {
    const signed = await signCourseFile(url, { expiresIn: 600 });
    if (w) { w.opener = null; w.location.href = signed; } else openExternal(signed);
  } catch {
    w?.close();
    toast.error("Não foi possível abrir o vídeo. Tente de novo.");
  }
}

/** Raio-X do curso: o que o admin precisa ver para decidir, e a ação de tirar do ar ou liberar. */
export function CourseSheet({ id, seed, onClose }: { id: string | null; seed: CourseItem | null; onClose: () => void }) {
  const cur = useLast(id ? { id, seed } : null);
  if (!cur) return null;
  return <SheetBody key={cur.id} id={cur.id} seed={cur.seed} open={!!id} onClose={onClose} />;
}

function SheetBody({ id, seed, open, onClose }: { id: string; seed: CourseItem | null; open: boolean; onClose: () => void }) {
  const [hold, setHold] = useState<HoldTarget | null>(null);
  const q = useQuery({
    queryKey: ["admin-course-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_course_detail" as never, { _id: id } as never);
      if (error) throw error;
      return parseCourseDetail(data);
    },
  });
  const d = q.data;
  const head = d?.course ?? seed;
  const sellerName = d?.seller.name ?? seed?.seller_name ?? "Seller";
  const held = !!d?.course.hold_at;
  const start = (h: boolean) => { if (d) setHold({ course: { id: d.course.id, title: d.course.title, seller_name: sellerName, is_published: d.course.is_published }, hold: h }); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="xl" title={head?.title ?? "Curso"}
      description={`${sellerName}${head?.created_at ? `, criado em ${dateLabel(head.created_at)}` : ""}`}
      footer={
        <div className="ac-x-foot">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          {d && !held && <Button variant="danger" onClick={() => start(true)}>Tirar do ar</Button>}
          {d && held && <Button variant="primary" onClick={() => start(false)}>Liberar curso</Button>}
        </div>
      }>
      {q.isPending || q.isError || !d
        ? <XState loading={q.isPending} error={q.isError || !d ? friendlyError(q.error, "Não foi possível carregar o curso.") : null} what="o curso" onRetry={() => void q.refetch()} retrying={q.isFetching} />
        : <Detail d={d} />}
      <HoldDialog target={hold} onClose={() => setHold(null)} />
    </Dialog>
  );
}

function Detail({ d }: { d: CourseDetail }) {
  const { course: c, seller: s, stats: x, product: p } = d;
  const st = courseState(c);
  const productOff = productStateLabel(p ? { status: p.status, deleted: p.deleted } : null);
  const attention = courseAttention({ is_published: c.is_published, lessons: x.lessons, product_id: p?.id ?? null, product_status: p?.status ?? null, product_deleted: p?.deleted ?? false, hold_at: c.hold_at });
  const watched = x.students > 0 ? Math.round((x.with_progress / x.students) * 100) : 0;

  return (
    <div className="ac-x">
      {c.hold_at && (
        <Notice tone="bad" title={`Tirado do ar em ${dateLabel(c.hold_at)}. O seller não consegue publicar de novo.`}>
          {c.hold_reason && <span>Motivo: {c.hold_reason}</span>}
        </Notice>
      )}
      {attention && <Notice tone="warn">{attention}: {x.lessons === 0 ? "o aluno entra e não encontra nada para assistir." : "o aluno que comprou pode ficar sem acesso ao que pagou."}</Notice>}

      <div className="ac-x-hero">
        <Cover url={c.thumbnail_url} name={c.title} dim={!!c.hold_at} />
        <div className="ac-x-hero-main">
          <span className="ac-tags">
            <Tag tone={st.tone}>{st.label}</Tag>
            <span className="cn-tag">{c.category || "Sem categoria"}</span>
            {c.updated_at && <span className="cn-tag">Atualizado em {dateLabel(c.updated_at)}</span>}
          </span>
          <div className="ac-x-figure">
            <span className="cn-h1" style={{ fontSize: 34 }}>{int(x.students)}</span>
            <small>{x.students === 1 ? "aluno com acesso" : "alunos com acesso"}, {plural(x.modules, "módulo", "módulos")}, {plural(x.lessons, "aula", "aulas")}, {durationLabel(x.minutes)}</small>
          </div>
          <Who avatar={<Avatar name={s.name} shape="soft" />} name={s.name} sub={s.email ?? "sem e-mail"}
            plain endLabel="Produto ligado" endValue={p ? `${p.name}${productOff ? ` (${productOff})` : ""}` : "Nenhum"} />
        </div>
      </div>

      <div className="ac-x-cols">
        <div className="ac-x-col">
          <XSection title="Conteúdo" aside={`${plural(x.modules, "módulo", "módulos")}, ${plural(x.lessons, "aula", "aulas")}`}>
            {d.modules.length === 0 ? <div className="ac-well"><p className="ac-empty-line">O seller ainda não criou nenhum módulo.</p></div> : (
              <div className="ac-stack" style={{ gap: 10 }}>
                {d.modules.map((m, mi) => (
                  <div key={m.id} className="ac-well ac-well--tight">
                    <p className="ac-x-sec-h" style={{ margin: "10px 0 2px" }}><b className="cn-h3"><span className="ac-muted">{mi + 1}.</span> <span>{m.title}</span></b><span>{plural(m.lessons.length, "aula", "aulas")}</span></p>
                    {m.lessons.length === 0 ? <p className="ac-empty-line" style={{ padding: "8px 0 12px" }}>Módulo sem aulas.</p> : (
                      <ul className="ac-rows">
                        {m.lessons.map((l) => {
                          const v = videoKind(l.video_url);
                          return (
                            <li key={l.id}>
                              <div className="ac-rows-main">
                                <span className="cn-ic" data-size="sm" data-tone={v.kind === "none" ? "amber" : "blue"} aria-hidden>{v.kind === "none" ? <FileText /> : <PlayCircle />}</span>
                                <div><b title={l.title}>{l.title}</b><small>
                                  <span className={v.kind === "none" ? "ac-warn" : undefined}>{v.label}</span>
                                  {l.minutes > 0 ? `, ${durationLabel(l.minutes)}` : ""}
                                  {l.attachments > 0 && <>, <Paperclip size={11} aria-hidden style={{ display: "inline", verticalAlign: "-1px" }} /> {l.attachments} {l.attachments === 1 ? "material" : "materiais"}</>}
                                </small></div>
                              </div>
                              <div className="ac-rows-end">
                                {l.is_free && <Tag tone="info">Aula grátis</Tag>}
                                {l.video_url && v.label !== "Link inválido" && (
                                  <Button size="sm" variant="soft" icon={<PlayCircle size={15} />} onClick={() => void openLesson(l.video_url!)} aria-label={`Abrir o vídeo de ${l.title}`}>Abrir</Button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
            {x.without_video > 0 && <p className="ac-hint">{x.without_video} {x.without_video === 1 ? "aula sem vídeo" : "aulas sem vídeo"}; podem ser só texto ou material.</p>}
          </XSection>

          <XSection title="Descrição">
            <div className="ac-well">{c.description.trim() ? <p className="ac-text ac-text--scroll">{c.description}</p> : <p className="ac-empty-line">O seller não escreveu descrição.</p>}</div>
          </XSection>
        </div>

        <div className="ac-x-col">
          <XSection title="Alunos" aside="quem comprou e já abriu o curso">
            <Figs cols={2} items={[
              { label: "Com acesso", value: int(x.students), sub: x.revoked > 0 ? `${x.revoked} com acesso retirado` : "nenhum retirado", tone: "ok" },
              { label: "Já assistiram", value: int(x.with_progress), sub: `${int(x.active_7d)} nos últimos 7 dias` },
              { label: "Certificados", value: int(x.certificates), sub: "emitidos" },
              { label: "Comentários", value: int(x.comments), sub: "nas aulas" },
            ]} />
            {x.students > 0 && <div className="ac-well" style={{ marginTop: 10 }}><ProgressTrack value={watched} label="Alunos que já assistiram alguma aula" thin /><p className="ac-hint">{watched}% dos alunos com acesso já assistiram alguma aula.</p></div>}
          </XSection>

          <XSection title="Histórico">
            <Timeline empty="Nenhuma ação da equipe registrada."
              items={d.history.map((h) => ({ id: h.id, title: historyLabel(h.action), when: `${dateLabel(h.created_at)}${h.admin_name ? `, ${h.admin_name}` : ""}`, text: h.reason }))} />
          </XSection>
        </div>
      </div>
    </div>
  );
}
