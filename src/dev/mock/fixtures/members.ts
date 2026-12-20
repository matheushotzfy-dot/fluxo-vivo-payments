/** Área de membros: cursos, módulos, aulas, acessos, progresso e certificados. */
import { ago, sampleImage, uid, world } from "../core";
import type { Row } from "../db";
import { productId } from "./catalog";

const { ana, aluno, buyers, products } = world;

const COURSES: { key: string; title: string; product: string | null; published: boolean; desc: string; modules: [string, string[]][] }[] = [
  { key: "escala", title: "Escala Pro", product: "escala-pro", published: true, desc: "Do primeiro anúncio à escala com previsibilidade.", modules: [
    ["Comece por aqui", ["Boas-vindas e como usar a área", "O que você vai construir"]],
    ["Oferta irresistível", ["O mapa da oferta", "Promessa, prova e preço", "Montando a página de vendas"]],
    ["Tráfego direto", ["Primeira campanha no ar", "Lendo as métricas certas", "Criativos que convertem"]],
    ["Escala e retenção", ["Escala com orçamento controlado", "Recuperação de vendas"]],
  ] },
  { key: "workshop", title: "Workshop Tráfego Direto", product: "workshop-trafego", published: true, desc: "Quatro horas de campanha de conversão, do zero.", modules: [
    ["Fundamentos", ["Estrutura de conta", "Públicos e orçamento"]],
    ["Na prática", ["Subindo a campanha ao vivo", "Otimização na primeira semana"]],
  ] },
  { key: "bonus", title: "Bônus: Bastidores de um lançamento", product: null, published: false, desc: "Rascunho ainda não publicado.", modules: [["Em gravação", ["Planejamento do lançamento"]]] },
];

const courseId = (k: string) => uid(`course:${k}`);
const moduleId = (k: string, m: number) => uid(`module:${k}:${m}`);
const lessonId = (k: string, m: number, l: number) => uid(`lesson:${k}:${m}:${l}`);
const other = products.filter((p) => p.seller !== ana.id && p.delivery === "course").slice(0, 6);

function lessons(): Row[] {
  return COURSES.flatMap((c) => c.modules.flatMap(([, list], m) => list.map((title, l) => ({
    id: lessonId(c.key, m, l), module_id: moduleId(c.key, m), title, sort_order: l, duration_minutes: 8 + ((m * 7 + l * 5) % 22),
    description: "Nesta aula você vê o passo a passo e sai com a tarefa da semana definida.", video_url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", is_free: m === 0 && l === 0, drip_days: null, created_at: ago(150 - m * 10 - l),
  }))));
}

export const memberTables: Record<string, () => Row[]> = {
  courses: () => [
    ...COURSES.map((c, i) => ({ id: courseId(c.key), user_id: ana.id, title: c.title, description: c.desc, product_id: c.product ? productId(c.product) : null, is_published: c.published, thumbnail_url: sampleImage("banner", c.title), category: "Marketing", sort_order: i, created_at: ago(160 - i * 40), updated_at: ago(3 + i) })),
    ...other.map((p, i) => ({ id: uid(`course:o:${p.id}`), user_id: p.seller, title: p.name, description: p.desc, product_id: p.id, is_published: i % 4 !== 3, thumbnail_url: sampleImage("banner", p.name), category: "Geral", sort_order: 0, created_at: ago(50 + i * 8), updated_at: ago(5 + i) })),
  ],
  modules: () => COURSES.flatMap((c) => c.modules.map(([title], m) => ({ id: moduleId(c.key, m), course_id: courseId(c.key), title, description: null, banner_url: null, sort_order: m, created_at: ago(155 - m * 10) }))),
  lessons,
  lesson_attachments: () => [
    { id: uid("att:1"), lesson_id: lessonId("escala", 1, 0), user_id: ana.id, file_name: "mapa-da-oferta.pdf", file_size: 482_113, file_type: "application/pdf", file_url: "https://exemplo.invalid/storage/v1/object/public/course-content/mapa-da-oferta.pdf", created_at: ago(100) },
    { id: uid("att:2"), lesson_id: lessonId("escala", 2, 1), user_id: ana.id, file_name: "planilha-de-metricas.xlsx", file_size: 91_204, file_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", file_url: "https://exemplo.invalid/storage/v1/object/public/course-content/planilha.xlsx", created_at: ago(90) },
  ],
  user_access: () => [
    { id: uid("access:aluno:1"), user_id: aluno.id, course_id: courseId("escala"), status: "active", granted_at: ago(21), revoked_at: null, transaction_id: null },
    { id: uid("access:aluno:2"), user_id: aluno.id, course_id: courseId("workshop"), status: "active", granted_at: ago(9), revoked_at: null, transaction_id: null },
    ...buyers.slice(1, 28).map((b, i) => ({ id: uid(`access:${b.id}`), user_id: b.id, course_id: courseId(i % 3 === 2 ? "workshop" : "escala"), status: i % 13 === 7 ? "revoked" : "active", granted_at: ago(2 + i * 1.3), revoked_at: i % 13 === 7 ? ago(1) : null, transaction_id: null })),
  ],
  user_progress: () => {
    const all = lessons();
    const escala = all.filter((l) => COURSES[0].modules.some((_, m) => l.module_id === moduleId("escala", m)));
    const workshop = all.filter((l) => l.module_id === moduleId("workshop", 0) || l.module_id === moduleId("workshop", 1));
    return [
      ...escala.slice(0, 6).map((l, i) => ({ id: uid(`prog:aluno:${l.id}`), user_id: aluno.id, lesson_id: l.id, completed: i < 5, completed_at: i < 5 ? ago(18 - i * 3) : null, progress_seconds: i < 5 ? 600 : 240, updated_at: ago(18 - i * 3) })),
      ...workshop.map((l, i) => ({ id: uid(`prog:aluno:${l.id}`), user_id: aluno.id, lesson_id: l.id, completed: true, completed_at: ago(7 - i), progress_seconds: 900, updated_at: ago(7 - i) })),
      ...buyers.slice(1, 20).flatMap((b, bi) => escala.slice(0, 1 + (bi % 8)).map((l, i) => ({ id: uid(`prog:${b.id}:${l.id}`), user_id: b.id, lesson_id: l.id, completed: true, completed_at: ago(1 + bi + i), progress_seconds: 600, updated_at: ago(1 + bi + i) }))),
    ];
  },
  certificates: () => [
    { id: uid("cert:aluno:workshop"), user_id: aluno.id, course_id: courseId("workshop"), course_title: "Workshop Tráfego Direto", student_name: aluno.name, total_lessons: 4, code: "CP-7F3A91C2", issued_at: ago(4) },
  ],
  lesson_notes: () => [], quiz_attempts: () => [], quizzes: () => [],
  lesson_comments: () => [
    { id: uid("lc:1"), lesson_id: lessonId("escala", 0, 0), user_id: buyers[3].id, content: "Aula direta ao ponto. Já anotei a tarefa da semana.", parent_id: null, created_at: ago(5), updated_at: ago(5) },
    { id: uid("lc:2"), lesson_id: lessonId("escala", 0, 0), user_id: ana.id, content: "Boa! Qualquer dúvida, deixe aqui que eu respondo.", parent_id: uid("lc:1"), created_at: ago(4.8), updated_at: ago(4.8) },
  ],
};
