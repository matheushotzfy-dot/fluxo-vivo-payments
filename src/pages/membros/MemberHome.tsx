/**
 * Início do aluno: continuar de onde parou, meus cursos (com busca) e certificados.
 * Quem acabou de comprar e ainda não vê o curso pode pedir "Atualizar acesso".
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Award, BookOpenCheck, GraduationCap, Play, RefreshCw } from "lucide-react";
import { Button, SearchInput } from "@/components/kit";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { supabase } from "@/integrations/supabase/client";
import { pickContinueIndex, summarizeCourse, type CourseSummary, type ModuleLite } from "@/components/member/courseModel";
import type { MemberOutletContext } from "@/pages/membros/MemberLayout";

type HomeCourse = { id: string; title: string; description: string | null; thumbnail_url: string | null; summary: CourseSummary };
type Cert = { id: string; code: string; course_title: string; issued_at: string };
type Home = { courses: HomeCourse[]; certs: Cert[] };

type CourseRow = {
  id: string; title: string; description: string | null; thumbnail_url: string | null;
  modules: { id: string; title: string; sort_order: number | null; lessons: { id: string; module_id?: string; title: string; sort_order: number | null }[] | null }[] | null;
};

async function fetchHome(userId: string): Promise<Home> {
  const [{ data: access, error: aErr }, { data: owned, error: oErr }] = await Promise.all([
    supabase.from("user_access").select("course_id").eq("user_id", userId).eq("status", "active"),
    supabase.from("courses").select("id").eq("user_id", userId),
  ]);
  if (aErr) throw aErr;
  if (oErr) throw oErr;
  const ids = [...new Set([...(access ?? []).map((a) => a.course_id), ...(owned ?? []).map((o) => o.id)])];

  const certQuery = supabase.from("certificates").select("id, code, course_title, issued_at").eq("user_id", userId).order("issued_at", { ascending: false }).limit(20);
  if (ids.length === 0) {
    const { data: certs } = await certQuery;
    return { courses: [], certs: (certs ?? []) as Cert[] };
  }

  const [{ data: rows, error: cErr }, { data: progress, error: pErr }, { data: certs }] = await Promise.all([
    supabase
      .from("courses")
      .select("id, title, description, thumbnail_url, modules ( id, title, sort_order, lessons ( id, title, sort_order ) )")
      .in("id", ids)
      .eq("is_published", true)
      .order("sort_order"),
    supabase.from("user_progress").select("lesson_id, completed, updated_at").eq("user_id", userId),
    certQuery,
  ]);
  if (cErr) throw cErr;
  if (pErr) throw pErr;

  const courses = ((rows ?? []) as unknown as CourseRow[]).map((c) => {
    const modules: ModuleLite[] = (c.modules ?? []).map((m) => ({
      id: m.id, title: m.title, sort_order: m.sort_order,
      lessons: (m.lessons ?? []).map((l) => ({ id: l.id, module_id: m.id, title: l.title, sort_order: l.sort_order })),
    }));
    return { id: c.id, title: c.title, description: c.description, thumbnail_url: c.thumbnail_url, summary: summarizeCourse(modules, progress ?? []) };
  });
  return { courses, certs: (certs ?? []) as Cert[] };
}

/** Capa sem imagem: degradê estável por curso, sempre na família azul da marca (nunca dois cursos iguais lado a lado por acaso). */
const COVER_TONES = [
  ["#0B2559", "#1B5BFF", "#57C7FF"],
  ["#071A3F", "#113278", "#2FB4FF"],
  ["#0B2559", "#2168FF", "#8BDBFF"],
  ["#051230", "#0B2559", "#3478FF"],
  ["#0A2254", "#1550EE", "#63CCFF"],
];
const toneFor = (id: string) => COVER_TONES[[...id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7) % COVER_TONES.length];

function Cover({ course, className }: { course: HomeCourse; className?: string }) {
  if (course.thumbnail_url) return <img src={course.thumbnail_url} alt="" loading="lazy" className={`mb-cover ${className ?? ""}`} />;
  const [a, b, c] = toneFor(course.id);
  return (
    <span aria-hidden className={`mb-cover mb-cover-empty ${className ?? ""}`} style={{ backgroundImage: `radial-gradient(70% 90% at 100% 0%, ${c}66, transparent 70%), linear-gradient(150deg, ${a}, ${b})` }}>
      <span className="mb-cover-initial">{(course.title.trim()[0] ?? "C").toUpperCase()}</span>
    </span>
  );
}

function Bar({ pct, label = "Progresso" }: { pct: number; label?: string }) {
  return (
    <span className="mb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}

const courseLink = (c: HomeCourse) => `/membros-area/curso/${c.id}${c.summary.next && c.summary.status !== "completed" ? `?aula=${c.summary.next.id}` : ""}`;
const statusText = (s: CourseSummary) =>
  s.status === "completed" ? "Curso concluído" : s.status === "empty" ? "Sem aulas ainda" : `${s.done} de ${s.total} ${s.total === 1 ? "aula" : "aulas"}`;
const ctaText = (s: CourseSummary) => (s.status === "completed" ? "Rever" : s.status === "in_progress" ? "Continuar" : "Começar");
const badgeText = (s: CourseSummary) => (s.status === "completed" ? "Concluído" : s.status === "in_progress" ? `${s.pct}%` : s.status === "empty" ? "Em breve" : "Novo");

export default function MemberHome() {
  const { user, name } = useOutletContext<MemberOutletContext>();
  const qc = useQueryClient();
  const location = useLocation();
  const home = useQuery({ queryKey: ["member-home", user.id], queryFn: () => fetchHome(user.id), staleTime: 15_000, retry: 1 });
  const [q, setQ] = useState("");
  const [claiming, setClaiming] = useState(false);
  const autoClaimed = useRef(false);

  const claim = async (manual: boolean) => {
    setClaiming(true);
    const { data, error } = await supabase.rpc("claim_my_pending_deliveries");
    setClaiming(false);
    if (!error && typeof data === "number" && data > 0) {
      toast.success(data === 1 ? "Seu curso foi liberado." : `${data} cursos liberados.`);
      await qc.invalidateQueries({ queryKey: ["member-home", user.id] });
      return;
    }
    if (manual) {
      toast.info(error ? "Não foi possível conferir agora. Tente de novo em instantes." : "Ainda não encontramos uma compra paga com o e-mail desta conta.");
      void home.refetch();
    }
  };

  // Quem acabou de criar a conta depois de pagar: tenta liberar sozinho uma vez, em silêncio.
  const empty = home.isSuccess && home.data.courses.length === 0;
  useEffect(() => {
    if (empty && !autoClaimed.current) { autoClaimed.current = true; void claim(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty]);

  // "Certificados" no topo leva até a seção (o roteador não rola sozinho até o #).
  useEffect(() => {
    if (location.hash !== "#certificados" || !home.isSuccess) return;
    document.getElementById("certificados")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash, location.key, home.isSuccess]);

  const courses = useMemo(() => home.data?.courses ?? [], [home.data]);
  const featuredIdx = useMemo(() => pickContinueIndex(courses), [courses]);
  const featured = featuredIdx >= 0 ? courses[featuredIdx] : null;
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? courses.filter((c) => c.title.toLowerCase().includes(t)) : courses;
  }, [courses, q]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  if (home.isPending) {
    return (
      <div aria-busy="true" aria-label="Carregando seus cursos" className="mb-home">
        <div className="mb-skel" style={{ height: 44, width: 300 }} />
        <div className="mb-skel" style={{ height: 300, borderRadius: 32 }} />
        <div className="mb-grid">{[0, 1, 2].map((i) => <div key={i} className="mb-skel" style={{ height: 290, borderRadius: 26 }} />)}</div>
      </div>
    );
  }

  if (home.isError) {
    return (
      <div role="alert" className="mb-empty">
        <span className="mb-empty-ic" data-tone="bad"><RefreshCw size={26} aria-hidden /></span>
        <h1 className="mb-empty-title">Não foi possível carregar seus cursos</h1>
        <p className="mb-empty-text">Confira sua conexão e tente de novo.</p>
        <Button variant="primary" onClick={() => void home.refetch()}>Tentar de novo</Button>
      </div>
    );
  }

  const certs = home.data.certs;
  const lessonsDone = courses.reduce((sum, c) => sum + c.summary.done, 0);

  return (
    <div className="mb-home">
      <Seo title="Meus cursos — Área de membros" description="Seus cursos, progresso e certificados." path="/membros-area" noindex />

      <header className="mb-hello">
        <div className="mb-hello-text">
          <h1 className="mb-hello-title">{greeting}, {name}</h1>
          <p className="mb-hello-sub">
            {courses.length === 0 ? "Seus cursos aparecem aqui." : courses.length === 1 ? "Você tem 1 curso." : `Você tem ${courses.length} cursos.`}
          </p>
        </div>
        {courses.length > 0 && (
          <ul className="mb-stats" aria-label="Seu resumo">
            <li><span className="mb-stat-ic" data-tone="sky"><BookOpenCheck size={18} aria-hidden /></span><span><b className="cn-num">{lessonsDone}</b>{lessonsDone === 1 ? "aula concluída" : "aulas concluídas"}</span></li>
            <li><span className="mb-stat-ic" data-tone="amber"><Award size={18} aria-hidden /></span><span><b className="cn-num">{certs.length}</b>{certs.length === 1 ? "certificado" : "certificados"}</span></li>
          </ul>
        )}
      </header>

      {courses.length === 0 ? (
        <section className="mb-empty">
          <span className="mb-empty-ic"><GraduationCap size={28} aria-hidden /></span>
          <h2 className="mb-empty-title">Nenhum curso por aqui ainda</h2>
          <p className="mb-empty-text">
            Se você acabou de comprar, o acesso é liberado assim que o pagamento é confirmado. Entre com o <strong>mesmo e-mail da compra</strong>.
          </p>
          {user.email && <p className="mb-empty-mail">Conta atual: <b>{user.email}</b></p>}
          <Button variant="primary" size="lg" onClick={() => void claim(true)} busy={claiming} icon={<RefreshCw aria-hidden />}>Atualizar acesso</Button>
        </section>
      ) : (
        <>
          {featured && (
            <section aria-labelledby="continuar">
              <h2 id="continuar" className="cn-sr">Continuar</h2>
              <Link to={courseLink(featured)} className="mb-continue">
                <span className="mb-continue-text">
                  <span className="mb-chip-glass"><span className="mb-dot" aria-hidden />{featured.summary.status === "in_progress" ? "Continue de onde parou" : "Comece por aqui"}</span>
                  <span className="mb-continue-title">{featured.title}</span>
                  {featured.summary.next && (
                    <span className="mb-continue-next">
                      {featured.summary.status === "in_progress" ? "Próxima aula" : "Primeira aula"}: <b>{featured.summary.next.title}</b>
                    </span>
                  )}
                  <span className="mb-continue-progress">
                    <Bar pct={featured.summary.pct} label="Progresso no curso" />
                    <span className="mb-continue-pct"><b className="cn-num">{featured.summary.pct}%</b> {statusText(featured.summary)}</span>
                  </span>
                  <span className="mb-continue-cta"><span className="mb-continue-bubble"><Play size={16} aria-hidden /></span>{ctaText(featured.summary)}</span>
                </span>
                <span className="mb-continue-art">
                  <Cover course={featured} className="mb-continue-cover" />
                  <span className="mb-continue-play" aria-hidden><Play size={26} /></span>
                </span>
              </Link>
            </section>
          )}

          <section aria-labelledby="meus-cursos">
            <div className="mb-section-head">
              <div>
                <h2 id="meus-cursos" className="mb-section-title">Meus cursos</h2>
                <p className="mb-section-sub">Tudo que você comprou, com o seu progresso.</p>
              </div>
              {courses.length > 3 && <SearchInput label="Buscar curso" placeholder="Buscar curso" value={q} onChange={(event) => setQ(event.target.value)} className="mb-search" />}
            </div>
            {filtered.length === 0 ? (
              <p className="mb-none">Nenhum curso com “{q.trim()}”.</p>
            ) : (
              <ul className="mb-grid">
                {filtered.map((c) => (
                  <li key={c.id}>
                    <Link to={courseLink(c)} className="mb-course">
                      <span className="mb-course-art">
                        <Cover course={c} className="mb-course-cover" />
                        <span className="mb-course-badge" data-state={c.summary.status}>{badgeText(c.summary)}</span>
                        <span className="mb-course-play" aria-hidden><Play size={20} /></span>
                      </span>
                      <span className="mb-course-body">
                        <span className="mb-course-title">{c.title}</span>
                        <Bar pct={c.summary.pct} />
                        <span className="mb-course-meta">
                          <span data-done={c.summary.status === "completed" || undefined}>{statusText(c.summary)}</span>
                          <span className="mb-course-cta">{ctaText(c.summary)} <ArrowRight size={15} aria-hidden /></span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {certs.length > 0 && (
        <section id="certificados" aria-labelledby="certs" className="mb-certs">
          <div className="mb-section-head">
            <div>
              <h2 id="certs" className="mb-section-title">Certificados</h2>
              <p className="mb-section-sub">Abra para imprimir ou mandar o link de verificação.</p>
            </div>
          </div>
          <ul className="mb-cert-list">
            {certs.map((c) => (
              <li key={c.id}>
                <Link to={`/certificado/${c.code}`} className="mb-cert">
                  <span className="mb-cert-art" aria-hidden><Award size={24} /><small>Certificado</small></span>
                  <span className="mb-cert-text">
                    <b>{c.course_title}</b>
                    <small>Emitido em {new Date(c.issued_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small>
                  </span>
                  <span className="mb-cert-go">Ver <ArrowRight size={15} aria-hidden /></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
