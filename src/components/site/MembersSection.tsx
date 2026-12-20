import { Icon, ProgressTrack } from "@/components/kit";
import { CHAPTERS } from "./siteData";
import { ExampleTag, Facts, SectionHead } from "./Facts";
import { INERT } from "./HeroScene";

const MODULES = [
  { name: "Começo", lessons: [["Boas-vindas", "done"], ["Como o método funciona", "done"]] },
  { name: "Tráfego", lessons: [["Estrutura de campanha", "done"], ["Criativos que vendem", "now"], ["Escala sem quebrar a conta", "todo"]] },
  { name: "Fechamento", lessons: [["Quiz do módulo", "quiz"], ["Certificado", "cert"]] },
] as const;

/** A área do aluno desenhada: o player da aula aberta, o progresso e a lista de módulos. */
export function MembersSection() {
  return (
    <section id="membros" className="ld-sec ld-mem" aria-labelledby="ld-mem-title">
      <div className="ld-mem-copy">
        <SectionHead id="ld-mem-title" title={CHAPTERS.members.title} lead={CHAPTERS.members.lead} />
        <Facts items={CHAPTERS.members.facts} label="Regras da área de membros" />
      </div>

      <div className="ld-course" aria-hidden {...INERT}>
        <div className="ld-course-main">
          <div className="ld-player">
            <svg className="ld-player-mark" viewBox="0 0 200 200"><g transform="rotate(45 100 100)"><rect x="34" y="34" width="62" height="62" rx="19" fill="#fff" fillOpacity=".14" /><rect x="104" y="34" width="62" height="62" rx="31" fill="none" stroke="#8BDBFF" strokeOpacity=".45" /><rect x="34" y="104" width="62" height="62" rx="19" fill="#3478FF" fillOpacity=".5" /><rect x="104" y="104" width="62" height="62" rx="19" fill="none" stroke="#fff" strokeOpacity=".18" /></g></svg>
            <span className="ld-player-play"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg></span>
            <div className="ld-player-bar"><i /><span>08:14</span><span>21:40</span></div>
          </div>
          <div className="ld-course-meta">
            <div>
              <small>Módulo 2, aula 2</small>
              <b>Criativos que vendem</b>
            </div>
            <span className="ld-course-file"><Icon name="box" size={16} />roteiro-criativos.pdf</span>
          </div>
          <div className="ld-course-progress">
            <span>Seu progresso</span><b>43%</b>
            <ProgressTrack value={43} label="Progresso do curso" thin />
          </div>
        </div>
        <div className="ld-course-side">
          <div className="ld-course-side-h"><b>Método Escala 10x</b><ExampleTag /></div>
          {MODULES.map((m) => (
            <div key={m.name} className="ld-mod">
              <small>{m.name}</small>
              <ul>
                {m.lessons.map(([t, st]) => (
                  <li key={t} data-st={st}>
                    <i>{st === "done" ? <Icon name="check" size={13} /> : st === "quiz" ? <Icon name="bulb" size={13} /> : st === "cert" ? <Icon name="trophy" size={13} /> : null}</i>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
