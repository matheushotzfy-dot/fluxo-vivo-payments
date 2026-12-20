import { Button, Cell, DataTable, type Column } from "@/components/kit";
import { Cover, Tag, plural } from "@/features/admin-content/parts";
import { courseAttention, courseState, durationLabel, productStateLabel, type CourseItem } from "./coursesModel";

export function CoursesTable({ rows, onOpen }: { rows: CourseItem[]; onOpen: (c: CourseItem) => void }) {
  const columns: Column<CourseItem>[] = [
    {
      key: "course", header: "Curso", primary: true,
      cell: (c) => (
        <span className="ac-cell-cover">
          <Cell lead={<Cover url={c.thumbnail_url} name={c.title} dim={!!c.hold_at} />} main={c.title} sub={c.category || "Sem categoria"} />
        </span>
      ),
    },
    {
      key: "owner", header: "Seller e produto",
      cell: (c) => {
        const off = productStateLabel(c.product_id ? { status: c.product_status, deleted: c.product_deleted } : null);
        return <Cell main={c.seller_name} sub={c.product_id ? `${c.product_name ?? "Produto"}${off ? ` (${off})` : ""}` : "Sem produto ligado"} />;
      },
    },
    {
      key: "state", header: "Situação",
      cell: (c) => {
        const st = courseState(c);
        const att = courseAttention(c);
        return (
          <>
            <Tag tone={st.tone}>{st.label}</Tag>
            {att && <span className="ac-note ac-warn">{att}</span>}
            {c.hold_reason && <span className="ac-note">Motivo: {c.hold_reason}</span>}
          </>
        );
      },
    },
    { key: "content", header: "Conteúdo", cell: (c) => <><span className="ac-num">{plural(c.lessons, "aula", "aulas")}</span><span className="ac-sub">{plural(c.modules, "módulo", "módulos")}{c.minutes > 0 ? `, ${durationLabel(c.minutes)}` : ""}</span></> },
    {
      key: "students", header: "Alunos", align: "end", mobileEnd: true,
      cell: (c) => <><span className="ac-num">{plural(c.students, "aluno", "alunos")}</span><span className="ac-sub">{c.certificates > 0 ? plural(c.certificates, "certificado", "certificados") : "sem certificados"}</span></>,
    },
    {
      key: "go", header: <span className="cn-sr">Ações</span>, label: "Ações", align: "end", actions: true, hideOnMobile: true, width: "124px",
      cell: (c) => <Button size="sm" variant="ghost" onClick={() => onOpen(c)} aria-label={`Ver ${c.title}`}>Ver detalhes</Button>,
    },
  ];
  return <DataTable caption="Cursos" columns={columns} rows={rows} rowKey={(c) => c.id} onRowClick={onOpen} empty={{ title: "Nada por aqui" }} />;
}

