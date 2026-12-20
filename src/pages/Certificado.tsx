/**
 * Verificação pública de certificado — /certificado/:code (sem login).
 * Mostra o certificado pronto para imprimir (A4 deitado) com o código e o endereço de verificação.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Award, Printer, RefreshCw, SearchX, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Seo } from "@/components/Seo";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, CnRoot } from "@/components/kit";
import "./Certificado.css";

type Cert = {
  id: string;
  code: string;
  course_title: string;
  student_name: string;
  total_lessons: number;
  issued_at: string;
};

type State = { kind: "loading" } | { kind: "error" } | { kind: "missing" } | { kind: "found"; cert: Cert };

/** O app trava o scroll do documento; esta página libera enquanto está na tela. */
function usePageScroll() {
  useEffect(() => {
    document.documentElement.classList.add("ct-scroll");
    return () => document.documentElement.classList.remove("ct-scroll");
  }, []);
}

export default function Certificado() {
  usePageScroll();
  const { code } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!code) { setState({ kind: "missing" }); return; }
    let off = false;
    setState({ kind: "loading" });
    (async () => {
      const { data, error } = await supabase.rpc("verify_certificate", { _code: code });
      if (off) return;
      if (error) { setState({ kind: "error" }); return; }
      const row = (Array.isArray(data) ? data[0] : data) as Cert | null | undefined;
      setState(row ? { kind: "found", cert: row } : { kind: "missing" });
    })();
    return () => { off = true; };
  }, [code, attempt]);

  if (state.kind !== "found") {
    return (
      <CnRoot area="site" theme="light" canvas className="ct">
        <main className="ct-page ct-page--center">
          {state.kind === "loading" ? (
            <div className="ct-state" role="status" aria-label="Conferindo o certificado"><span className="ct-spin" /></div>
          ) : (
            <div className="ct-state" role={state.kind === "error" ? "alert" : undefined}>
              <span className="ct-state-ic" data-tone={state.kind === "error" ? "warn" : undefined}>{state.kind === "error" ? <RefreshCw size={28} aria-hidden /> : <SearchX size={28} aria-hidden />}</span>
              <h1 className="ct-state-title">{state.kind === "error" ? "Não foi possível conferir agora" : "Certificado não encontrado"}</h1>
              <p className="ct-state-text">
                {state.kind === "error"
                  ? "Confira sua conexão e tente de novo."
                  : <>O código <code>{code}</code> não corresponde a nenhum certificado emitido.</>}
              </p>
              {state.kind === "error" ? <Button variant="primary" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</Button> : <Button asChild><Link to="/">Voltar ao início</Link></Button>}
            </div>
          )}
        </main>
      </CnRoot>
    );
  }

  const cert = state.cert;
  const date = new Date(cert.issued_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
  const host = typeof window !== "undefined" ? window.location.host : "";
  const verifyUrl = `${host}/certificado/${cert.code}`;

  return (
    <CnRoot area="site" theme="light" canvas className="ct">
      <Seo title={`Certificado — ${cert.course_title}`} description={`Certificado de conclusão do curso ${cert.course_title}.`} path={`/certificado/${cert.code || ""}`} noindex />
      <main className="ct-page">
        <div className="ct-bar">
          <span className="ct-ok"><ShieldCheck size={17} aria-hidden /> Certificado autenticado</span>
          <Button variant="primary" icon={<Printer aria-hidden />} onClick={() => window.print()}>Imprimir ou salvar PDF</Button>
        </div>

        <article className="ct-paper" aria-label={`Certificado de ${cert.student_name}`}>
          <div className="ct-band" aria-hidden>
            <span className="ct-band-seal"><Award size={34} /></span>
            <span className="ct-band-word">Certificado</span>
          </div>
          <div className="ct-body">
            <header className="ct-head">
              <p className="ct-eyebrow">Certificado de conclusão</p>
              <span className="ct-code">Nº {cert.code}</span>
            </header>
            <p className="ct-lead">Certificamos que</p>
            <h1 className="ct-name">{cert.student_name}</h1>
            <p className="ct-text">concluiu todas as <b className="cn-num">{cert.total_lessons}</b> {cert.total_lessons === 1 ? "aula" : "aulas"} do curso</p>
            <h2 className="ct-course">{cert.course_title}</h2>
            <footer className="ct-foot">
              <div className="ct-foot-item"><small>Emitido em</small><b>{date}</b></div>
              <div className="ct-foot-item"><small>Verificação</small><b className="ct-mono">{verifyUrl}</b></div>
              <div className="ct-foot-brand"><small>Emitido pela plataforma</small><BrandLogo size={22} withWordmark /></div>
            </footer>
          </div>
        </article>

        <p className="ct-note"><ShieldCheck size={14} aria-hidden /> Validado e emitido automaticamente pela plataforma. Qualquer pessoa pode conferir no endereço acima.</p>
      </main>
    </CnRoot>
  );
}
