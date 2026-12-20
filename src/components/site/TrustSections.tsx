import { Link } from "react-router-dom";
import { FeatureCard, Icon, IconChip, ProgressTrack, type ChipTone, type IconName } from "@/components/kit";
import plaque100k from "@/assets/awards/coinpag-plaque-100k.webp";
import { AWARD_MARKS, PROOFS, SECURITY_POINTS } from "./siteData";
import { SectionHead } from "./Facts";

/** Premiações: a peça de 100 mil no cartão marinho e os sete marcos de faturamento. */
export function AwardsSection() {
  return (
    <section id="premiacoes" className="ld-sec ld-awards" aria-labelledby="ld-aw-title">
      <FeatureCard
        className="ld-aw-card"
        title="Placa 100 MIL"
        description="A segunda peça da jornada, em vidro grafite com moldura em bronze."
        art={<img src={plaque100k} alt="" width={260} height={237} loading="lazy" decoding="async" />}
        figure="57"
        unit="%"
        figureNote={<><b>do caminho até ela</b>exemplo de uma conta</>}
      >
        <ProgressTrack value={57} label="Exemplo de progresso até a Placa 100 MIL" steps={[{ label: "R$ 10 mil", state: "done" }, { label: "R$ 100 mil", state: "next" }]} />
      </FeatureCard>

      <div className="ld-aw-copy">
        <SectionHead
          id="ld-aw-title"
          title="Peças de verdade em cada marco de faturamento"
          lead="Quando o faturamento líquido da conta passa de um marco, a peça é liberada e você pede o envio pelo painel, em Premiações. São sete, da pulseira à placa de 10 milhões."
        />
        <ol className="ld-marks" aria-label="Marcos das premiações">
          {AWARD_MARKS.map((m, i) => (<li key={m} data-on={i < 2 || undefined}><i aria-hidden />{m}</li>))}
        </ol>
      </div>
    </section>
  );
}

/** Segurança: cada controle com o lugar do painel em que o vendedor confere. Ao lado, as provas públicas. */
export function SecuritySection() {
  return (
    <section id="seguranca" className="ld-sec ld-sec-trust" aria-labelledby="ld-sec-title">
      <div className="ld-trust-copy">
        <SectionHead id="ld-sec-title" title="O que protege o seu dinheiro, e onde você confere" lead="Nada aqui depende de acreditar na página: cada controle aparece no seu painel, no lugar indicado." />
        <ul className="ld-proofs" aria-label="Confira sem criar conta">
          {PROOFS.map((p) => (
            <li key={p.to}>
              <Link to={p.to}>
                <span><b>{p.t}</b><small>{p.d}</small></span>
                <em>{p.cta}<Icon name="arrow-up-right" size={16} /></em>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <ul className="ld-controls">
        {SECURITY_POINTS.map((p) => (
          <li key={p.t}>
            <IconChip tone={p.tone as ChipTone}><Icon name={p.icon as IconName} /></IconChip>
            <div>
              <h3>{p.t}</h3>
              <p>{p.d}</p>
            </div>
            <span className="ld-where">Confira em {p.where}, {p.tab}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
