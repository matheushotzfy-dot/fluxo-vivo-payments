/**
 * Estatísticas da área de membros (vendedor): engajamento dos alunos de um curso.
 * Fica fora do DashboardLayout, por isso aplica a identidade do vendedor por conta própria.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { CSSProperties } from "react";
import { ArrowLeft, Award, Layers, MessageCircle, Users } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSellerSkin } from "@/hooks/useSellerSkin";
import { Button, Card, CardHead, CnRoot, EmptyState, ErrorState, FeatureCard, GaugeArc, Icon, IconButton, MetricStrip, Notice, ProgressTrack, Skeleton, SkeletonRows } from "@/components/kit";
import "@/components/course/builder/courseBuilder.css";
import "./courseAnalytics.css";

type Analytics = {
  total_lessons: number;
  total_students: number;
  active_7d: number;
  completions: number;
  total_comments: number;
  avg_quiz_score: number;
};

type StudentRow = { user_id: string; lessons_completed: number; last_activity: string };
type ScreenState = "loading" | "ready" | "denied" | "error";

const nf = new Intl.NumberFormat("pt-BR");
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const formatDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/** Medalha do certificado, no mesmo degradê da marca (cena marinho: cor fixa permitida). */
function MedalArt() {
  return (
    <svg viewBox="0 0 160 160" className="ca-medal" aria-hidden>
      <defs>
        <linearGradient id="ca-medal-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8BDBFF" /><stop offset=".55" stopColor="#3478FF" /><stop offset="1" stopColor="#1550EE" /></linearGradient>
        <linearGradient id="ca-medal-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#57C7FF" /><stop offset="1" stopColor="#1B5BFF" /></linearGradient>
      </defs>
      <path d="M52 88 L36 148 L58 136 L70 156 L82 100 Z" fill="url(#ca-medal-r)" opacity=".85" />
      <path d="M108 88 L124 148 L102 136 L90 156 L78 100 Z" fill="url(#ca-medal-r)" />
      <circle cx="80" cy="66" r="50" fill="url(#ca-medal-g)" />
      <circle cx="80" cy="66" r="38" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeDasharray="3 5" />
      <path d="M62 67 L75 80 L99 54" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function CourseAnalytics() {
  useSellerSkin();
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [state, setState] = useState<ScreenState>("loading");
  const [course, setCourse] = useState<{ title: string } | null>(null);
  const [data, setData] = useState<Analytics | null>(null);
  const [enrolled, setEnrolled] = useState<number | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [studentsFailed, setStudentsFailed] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!courseId || !user?.id) return;
    const request = ++requestRef.current;
    setState("loading");
    setStudentsFailed(false);

    const [courseRes, analyticsRes, accessRes] = await Promise.all([
      // Só o dono: a RLS de courses também deixa o aluno e o admin lerem o título.
      supabase.from("courses").select("title").eq("id", courseId).eq("user_id", user.id).maybeSingle(),
      supabase.rpc("get_course_analytics", { _course_id: courseId }),
      supabase.from("user_access").select("id", { count: "exact", head: true }).eq("course_id", courseId).eq("status", "active"),
    ]);
    if (request !== requestRef.current) return;

    if (analyticsRes.error) {
      setState(/access denied/i.test(analyticsRes.error.message ?? "") ? "denied" : "error");
      return;
    }
    if (!courseRes.error && !courseRes.data) { setState("denied"); return; }
    setCourse((courseRes.data as { title: string } | null) ?? null);
    setData(analyticsRes.data as unknown as Analytics);
    setEnrolled(accessRes.error ? null : accessRes.count ?? 0);

    // Alunos mais avançados: aulas concluídas por aluno, limitado às 5000 primeiras linhas como antes.
    const { data: lessonRows, error: lessonsError } = await supabase
      .from("lessons")
      .select("id, modules!inner(course_id)")
      .eq("modules.course_id", courseId)
      .limit(5000);
    if (request !== requestRef.current) return;
    const ids = (lessonRows ?? []).map((l) => l.id);
    if (lessonsError) { setStudentsFailed(true); setStudents([]); setState("ready"); return; }

    if (ids.length === 0) { setStudents([]); setState("ready"); return; }
    const { data: progress, error: progressError } = await supabase
      .from("user_progress")
      .select("user_id, completed, updated_at")
      .in("lesson_id", ids)
      .eq("completed", true)
      .limit(5000);
    if (request !== requestRef.current) return;
    if (progressError) { setStudentsFailed(true); setStudents([]); setState("ready"); return; }

    const byStudent = new Map<string, StudentRow>();
    (progress ?? []).forEach((p) => {
      const row = byStudent.get(p.user_id) ?? { user_id: p.user_id, lessons_completed: 0, last_activity: p.updated_at };
      row.lessons_completed += 1;
      if (p.updated_at > row.last_activity) row.last_activity = p.updated_at;
      byStudent.set(p.user_id, row);
    });
    setStudents(Array.from(byStudent.values()).sort((a, b) => b.lessons_completed - a.lessons_completed).slice(0, 10));
    setState("ready");
  }, [courseId, user?.id]);

  useEffect(() => { void load(); }, [load]);

  const backToBuilder = () => navigate(`/vendas/conteudo/${courseId}/builder`);
  const backToList = () => navigate("/vendas/conteudo");

  const head = (title: string | null, actions?: boolean) => (
    <header className="cb-head ca-head">
      <IconButton label="Voltar para o construtor" variant="float" onClick={actions ? backToBuilder : backToList}><ArrowLeft aria-hidden /></IconButton>
      <div className="cb-head-main">
        <p className="cb-head-eyebrow">Estatísticas da área</p>
        <div className="cb-head-line"><h1 className="cb-head-title">{title ?? "Área de membros"}</h1></div>
      </div>
      {actions && <div className="cb-head-actions"><Button icon={<Layers aria-hidden />} onClick={backToBuilder}>Abrir construtor</Button></div>}
    </header>
  );

  if (state === "loading") {
    return (
      <CnRoot area="seller" canvas className="ca" aria-busy="true">
        {head(null)}
        <main className="cn-page ca-page">
          <div className="ca-top">
            <Card pad><Skeleton height={22} width="40%" /><SkeletonRows rows={4} className="mt-5" /></Card>
            <Card pad><Skeleton height={160} /></Card>
          </div>
          <Card pad><SkeletonRows rows={5} /></Card>
        </main>
        <span className="cn-sr" role="status">Carregando estatísticas</span>
      </CnRoot>
    );
  }

  if (state === "denied" || state === "error" || !data) {
    const denied = state === "denied";
    return (
      <CnRoot area="seller" canvas className="ca cb-center">
        <div className="cn-card cn-card--pad cb-lost">
          {denied
            ? <EmptyState center title="Você não tem acesso a esta área" text="Só quem criou a área pode ver estes números." />
            : <ErrorState title="Não foi possível carregar as estatísticas" text="Confira a conexão e tente de novo." onRetry={() => void load()} />}
          <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={backToList} className="mx-auto mt-2 flex">Voltar para a lista</Button>
        </div>
      </CnRoot>
    );
  }

  const started = data.total_students;
  const hasActivity = started > 0;
  // "Começaram" conta todo mundo que tem progresso, inclusive quem já perdeu o acesso: a barra nunca passa de 100%.
  const steps = [
    { key: "access", label: "Com acesso", text: "acesso ativo agora", value: enrolled, tone: "navy" },
    { key: "started", label: "Começaram", text: "assistiram ao menos uma aula", value: started, tone: "blue" },
    { key: "active", label: "Ativos em 7 dias", text: "voltaram na última semana", value: data.active_7d, tone: "sky" },
    { key: "done", label: "Certificados", text: "concluíram a área", value: data.completions, tone: "teal" },
  ] as const;
  const top = Math.max(1, ...steps.map((st) => st.value ?? 0));
  const completion = percent(data.completions, started);
  const startedOfAccess = enrolled ? percent(started, enrolled) : null;

  return (
    <CnRoot area="seller" canvas className="ca">
      {head(course?.title ?? null, true)}

      <main className="cn-page ca-page">
        {!hasActivity && (
          <Notice tone="info" title="Ainda não há atividade" className="cn-rise">
            Os números aparecem quando os alunos começarem a assistir às aulas.
          </Notice>
        )}

        <div className="ca-top">
          <Card className="ca-funnel cn-rise" style={{ "--d": 1 } as CSSProperties}>
            <CardHead title="Do acesso ao certificado" description="Quantos alunos passam por cada etapa da área." />
            <ol className="ca-steps">
              {steps.map((st, i) => {
                const v = st.value ?? 0;
                const prev = i === 0 ? null : steps[i - 1].value ?? 0;
                const rate = prev && prev > 0 ? percent(v, prev) : null;
                return (
                  <li key={st.key} className="ca-step" data-tone={st.tone}>
                    <div className="ca-step-label">
                      <b>{st.label}</b>
                      <small>{st.text}</small>
                    </div>
                    <div className="ca-step-bar" aria-hidden>
                      <span style={{ width: `${Math.max(v > 0 ? 4 : 0, Math.min(100, (v / top) * 100))}%` }} />
                    </div>
                    <div className="ca-step-value">
                      <b className="cn-num">{st.value === null ? "—" : nf.format(v)}</b>
                      {rate !== null && <small>{Math.min(rate, 100)}% da etapa anterior</small>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {startedOfAccess !== null && startedOfAccess > 100 && (
              <p className="cn-hint ca-funnel-note">Começaram inclui quem já teve o acesso encerrado.</p>
            )}
          </Card>

          <FeatureCard
            className="ca-feature cn-rise"
            title="Conclusão"
            description="Parte de quem começou e já recebeu o certificado."
            art={<MedalArt />}
            figure={hasActivity ? Math.min(completion, 100) : "0"}
            unit="%"
            figureNote={<><b>{nf.format(data.completions)} {data.completions === 1 ? "certificado" : "certificados"}</b>de {nf.format(started)} {started === 1 ? "aluno" : "alunos"}</>}
          >
            <ProgressTrack value={hasActivity ? Math.min(completion, 100) : 0} label="Alunos que concluíram a área" thin />
          </FeatureCard>
        </div>

        <MetricStrip
          label="Conteúdo da área"
          columns={3}
          className="cn-rise"
          items={[
            { label: "Aulas na área", icon: <Icon name="box" />, tone: "blue", value: nf.format(data.total_lessons), foot: "somando todos os módulos" },
            { label: "Comentários nas aulas", icon: <MessageCircle aria-hidden />, tone: "sky", value: nf.format(data.total_comments), foot: data.total_comments === 0 ? "nenhum comentário ainda" : "feitos pelos alunos" },
            {
              label: "Média nos quizzes", icon: <Award aria-hidden />, tone: "amber",
              value: data.avg_quiz_score > 0 ? <>{nf.format(data.avg_quiz_score)}<sub>%</sub></> : "—",
              corner: data.avg_quiz_score > 0 ? <GaugeArc value={data.avg_quiz_score} label="Média nos quizzes" /> : undefined,
              foot: data.avg_quiz_score > 0 ? "média das tentativas" : "nenhuma tentativa ainda",
            },
          ]}
        />

        <Card className="cn-rise ca-ranking">
          <CardHead title="Alunos mais avançados" description="Os 10 que concluíram mais aulas. Os alunos aparecem sem identificação." />
          <div className="ca-ranking-body">
            {studentsFailed ? (
              <Notice tone="warn" title="Não foi possível carregar o progresso dos alunos" actions={<Button size="sm" variant="soft" onClick={() => void load()}>Tentar de novo</Button>}>
                Os números acima continuam valendo.
              </Notice>
            ) : students.length === 0 ? (
              <div className="ca-empty">
                <span aria-hidden><Users /></span>
                <p>Nenhuma aula concluída ainda. A lista aparece quando o primeiro aluno terminar uma aula.</p>
              </div>
            ) : (
              <ol className="ca-list">
                {students.map((st, i) => {
                  const pct = Math.min(percent(st.lessons_completed, data.total_lessons), 100);
                  return (
                    <li key={st.user_id} data-podium={i < 3 || undefined}>
                      <span className="ca-rank">{i + 1}</span>
                      <div className="ca-row">
                        <div className="ca-row-top">
                          <b>Aluno {i + 1}</b>
                          <span className="cn-num">{st.lessons_completed} <small>de {data.total_lessons} {data.total_lessons === 1 ? "aula" : "aulas"}</small></span>
                        </div>
                        <ProgressTrack value={pct} label={`Aluno ${i + 1} concluiu ${pct}% das aulas`} thin />
                        <small className="ca-row-foot">Última atividade em {formatDate(st.last_activity)}</small>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </Card>
      </main>
    </CnRoot>
  );
}
