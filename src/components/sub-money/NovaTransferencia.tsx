import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CircleCheck, KeyRound, Landmark, QrCode, ShieldCheck } from "lucide-react";
import { Amount, Button, Dialog, Field, FormSteps, Initials, Input, KvList, Note, Segmented, Select, Textarea, TileIcon } from "@/components/kit";
import "./novaTransferencia.css";
import { maskBRL, parseBRL } from "@/components/seller-ui/money";
import { useSubShowcase } from "@/features/sub/useSubShowcase";
import { useSubcontas } from "@/features/sub/useSubMoney";
import {
  CHAVE_LABEL, PASSOS, RASCUNHO_VAZIO, aprovacoesNecessarias, detectarChave, erroDoPasso, mascararChave, passoAnterior, proximoPasso,
  valorDoCopiaECola, type Passo, type Rascunho,
} from "@/features/sub/transferModel";
import type { Envio } from "@/features/sub/moneyTypes";
import { brl } from "./parts";

const BANCOS = [
  { value: "18236120", label: "260 · Nu Pagamentos" }, { value: "00360305", label: "104 · Caixa Econômica" }, { value: "60701190", label: "341 · Itaú Unibanco" },
  { value: "00000000", label: "001 · Banco do Brasil" }, { value: "60746948", label: "237 · Bradesco" }, { value: "00416968", label: "077 · Banco Inter" },
  { value: "90400888", label: "033 · Santander" }, { value: "10573521", label: "323 · Mercado Pago" },
];
const NOMES = ["Loja Aurora Ltda", "Mercado Ipê Ltda", "Marina Couto", "Studio Vento Comércio Ltda", "Eduardo Prates", "Distribuidora Ouro Fino Ltda"];
const BANCO_FAKE = ["Nu Pagamentos", "Itaú Unibanco", "Banco Inter", "Bradesco", "Caixa Econômica"];
const TARIFA = 0.89;
/** Alçada de aprovação do vitrine (a tela Para aprovar mostra a mesma regra). */
export const ALCADA = { a1: 50_000, a2: 200_000 };

/** Nome do dono da chave como a consulta ao DICT devolveria (no vitrine, sorteado pela própria chave). */
function donoFicticio(chave: string) {
  const h = [...chave].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return { nome: NOMES[h % NOMES.length]!, banco: BANCO_FAKE[h % BANCO_FAKE.length]! };
}

/** Site real: quem cria de verdade é a função `sub-pix` (a tela só monta o pedido). */
export interface NovaTransferenciaReal {
  /** Alçada da empresa em reais (null = sem aprovação configurada). */
  alcada: { a1: number | null; a2: number | null } | null;
  disponivel: number | null;
  submit: (r: Rascunho, exigirDocumento: string | null) => Promise<{ envio?: Envio; erro?: string }>;
}

/**
 * Nova transferência em passos: para quem (chave, QR Code ou, no vitrine, dados bancários) → valor e descrição →
 * revisão → confirmação com a senha (`useSensitiveConfirm`). Regras em `transferModel.ts`. Com `real`, o envio é
 * criado no servidor: sem consulta do dono da chave (a instituição não oferece), com a opção de exigir o documento.
 */
export function NovaTransferencia({ open, onOpenChange, confirm, onCreated, hidden, initial, real }: {
  open: boolean; onOpenChange: (v: boolean) => void; hidden: boolean;
  confirm: (desc: string, action: () => Promise<void>) => void;
  onCreated: (e: Envio) => void;
  initial?: Partial<Rascunho> & { passo?: Passo };
  real?: NovaTransferenciaReal;
}) {
  const showcase = useSubShowcase();
  const subcontas = useSubcontas();
  const [passo, setPasso] = useState<Passo>("destino");
  const [r, setR] = useState<Rascunho>(RASCUNHO_VAZIO);
  const [valorTxt, setValorTxt] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [criado, setCriado] = useState<Envio | null>(null);
  const [exigirDoc, setExigirDoc] = useState("");
  const disponivel = real ? real.disponivel : showcase?.balance.available ?? null;
  const alcada = real ? { a1: real.alcada?.a1 ?? Infinity, a2: real.alcada?.a2 ?? Infinity } : ALCADA;

  useEffect(() => {
    if (!open) return;
    const start = { ...RASCUNHO_VAZIO, ...initial, dados: { ...RASCUNHO_VAZIO.dados, ...initial?.dados } };
    setR(start); setValorTxt(start.valor ? maskBRL(String(Math.round(start.valor * 100))) : ""); setPasso(initial?.passo ?? "destino"); setErr(null); setCriado(null); setExigirDoc("");
  }, [open, initial]);

  const set = (patch: Partial<Rascunho>) => { setR((x) => ({ ...x, ...patch })); setErr(null); };
  const tipoChave = detectarChave(r.chave);
  const favorecido = useMemo(() => {
    // Site real: ninguém sabe o nome antes do envio (a instituição só informa depois); mostra a chave.
    if (real && r.modo === "chave") return { nome: tipoChave ? `${CHAVE_LABEL[tipoChave]} ${mascararChave(r.chave, tipoChave)}` : "Chave Pix", banco: "", doc: exigirDoc ? `documento exigido` : "", destino: tipoChave ? `${CHAVE_LABEL[tipoChave]} ${mascararChave(r.chave, tipoChave)}` : "" };
    if (real && r.modo === "qrcode") return { nome: "Recebedor do QR Code", banco: "", doc: "", destino: "QR Code / copia e cola" };
    if (r.modo === "chave") { const d = donoFicticio(r.chave); return { ...d, doc: tipoChave === "cnpj" || d.nome.endsWith("Ltda") ? "**.271.604/0001-**" : "***.482.117-**", destino: tipoChave ? `${CHAVE_LABEL[tipoChave]} ${mascararChave(r.chave, tipoChave)}` : "" }; }
    if (r.modo === "qrcode") { const d = donoFicticio(r.copiaECola); return { ...d, doc: "**.904.335/0001-**", destino: "QR Code / copia e cola" }; }
    const b = BANCOS.find((x) => x.value === r.dados.banco);
    return { nome: r.dados.nome.trim(), banco: b?.label.split(" · ")[1] ?? "", doc: r.dados.documento.replace(/\D/g, "").length === 14 ? "**.***.***/****-**" : "***.***.***-**", destino: `Ag ${r.dados.agencia} · Cc ***${r.dados.conta.slice(-4)}` };
  }, [r, tipoChave, real, exigirDoc]);
  const precisa = aprovacoesNecessarias(r.valor, alcada);
  const sub = subcontas.find((s) => s.id === r.subconta) ?? null;

  const avancar = () => {
    const problem = erroDoPasso(passo, r, disponivel);
    if (problem) { setErr(problem); return; }
    if (passo === "revisao" && real) {
      confirm(`Enviar ${brl(r.valor, false)} para ${favorecido.nome}.`, async () => {
        const res = await real.submit(r, exigirDoc.replace(/\D/g, "") || null);
        if (res.erro || !res.envio) { setErr(res.erro ?? "Não foi possível criar o envio."); return; }
        onCreated(res.envio); setCriado(res.envio); setPasso("feito");
      });
      return;
    }
    if (passo === "revisao") {
      confirm(`Enviar ${brl(r.valor, false)} para ${favorecido.nome}.`, async () => {
        const e: Envio = {
          id: `env_${Math.random().toString(36).slice(2, 12)}`, criadoEm: new Date().toISOString(), subconta: sub,
          favorecido: { nome: favorecido.nome, doc: favorecido.doc, banco: favorecido.banco }, destinoTipo: r.modo === "chave" ? "chave" : r.modo === "qrcode" ? "qrcode" : "dados_bancarios",
          destino: favorecido.destino, valor: r.valor, tarifa: TARIFA, status: precisa > 0 ? "aguardando_aprovacao" : "processando",
          e2e: null, descricao: r.descricao || null, criadoPor: "Você", aprovadoPor: [], aprovacoesPrecisa: precisa,
        };
        onCreated(e); setCriado(e); setPasso("feito");
      });
      return;
    }
    setPasso(proximoPasso(passo));
  };

  const idx = passo === "feito" ? PASSOS.length : PASSOS.findIndex((p) => p.id === passo);
  const STEPS = [...PASSOS.map((p) => p.label), "Confirmação"];
  const footer = passo === "feito"
    ? <Button variant="primary" onClick={() => onOpenChange(false)}>Concluir</Button>
    : (
      <>
        {passo !== "destino" ? <Button type="button" variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={() => { setErr(null); setPasso(passoAnterior(passo)); }}>Voltar</Button> : <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>}
        {passo === "revisao"
          ? <Button type="submit" variant="primary" icon={<ShieldCheck aria-hidden />}>Confirmar com senha</Button>
          : <Button type="submit" variant="primary" iconEnd={<ArrowRight aria-hidden />}>Continuar</Button>}
      </>
    );
  const saiDe = sub ? sub.nome : "Conta principal";

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg"
      title={passo === "feito" ? "Transferência criada" : passo === "revisao" ? "Confira antes de enviar" : "Nova transferência"}
      description={passo === "feito" ? undefined : passo === "revisao" ? "Depois de confirmado, um Pix não pode ser desfeito." : "Pix para qualquer chave, QR Code ou conta."}
      onSubmit={(e) => { e.preventDefault(); avancar(); }} error={err} footer={footer}
      footerLead={passo !== "feito" ? `Passo ${idx + 1} de ${STEPS.length}` : undefined}>
      <FormSteps steps={STEPS} current={idx} />

      {passo === "destino" && (
        <>
          <div>
            <p className="cn-label">Como você quer enviar</p>
            <Segmented label="Como enviar" value={r.modo} onChange={(modo) => set({ modo })} items={[
              { value: "chave", label: <><KeyRound aria-hidden className="nt-ic" />Chave Pix</> },
              { value: "qrcode", label: <><QrCode aria-hidden className="nt-ic" />QR ou código</> },
              ...(real ? [] : [{ value: "dados" as const, label: <><Landmark aria-hidden className="nt-ic" />Dados bancários</> }]),
            ]} />
          </div>
          {r.modo === "chave" && (
            <Field label="Chave Pix de quem recebe" hint={tipoChave ? undefined : "CPF, CNPJ, e-mail, celular ou chave aleatória. O tipo é reconhecido sozinho."}>
              {(c) => <Input {...c} autoComplete="off" value={r.chave} onChange={(e) => set({ chave: e.target.value })} placeholder="Digite ou cole a chave"
                suffix={tipoChave ? <span className="nt-kind">{CHAVE_LABEL[tipoChave]}</span> : undefined} />}
            </Field>
          )}
          {real && r.modo === "chave" && tipoChave && (
            <>
              <Note icon={KeyRound}>A instituição parceira não mostra o dono da chave antes do envio: o nome aparece no comprovante. Para não errar de pessoa, exija o documento: o envio é recusado se a chave não for dele.</Note>
              <Field label="Exigir CPF ou CNPJ do dono da chave" optional>{(c) => <Input {...c} inputMode="numeric" value={exigirDoc} onChange={(e) => setExigirDoc(e.target.value.replace(/[^\d./-]/g, "").slice(0, 18))} placeholder="Somente se quiser conferir" />}</Field>
            </>
          )}
          {!real && r.modo === "chave" && tipoChave && favorecido.nome && (
            <div className="nt-found">
              <Initials name={favorecido.nome} />
              <div className="min-w-0 flex-1"><div className="nt-found-n">{hidden ? "••••" : favorecido.nome}</div><div className="nt-found-s">{favorecido.doc}, {favorecido.banco}</div></div>
              <span className="nt-found-ok"><CircleCheck aria-hidden />Chave encontrada</span>
            </div>
          )}
          <Field label="De qual subconta sai o dinheiro">{(c) => <Select {...c} value={r.subconta} onValueChange={(subconta) => set({ subconta })} options={[{ value: "principal", label: "Conta principal" }, ...subcontas.map((s) => ({ value: s.id, label: `${s.nome} (${s.id})` }))]} />}</Field>
          {r.modo === "qrcode" && (
            <Field label="Pix copia e cola" hint="Cole o código inteiro. Valor e recebedor são lidos do próprio código.">
              {(c) => <Textarea {...c} rows={4} value={r.copiaECola} onChange={(e) => { const t = e.target.value; const v = valorDoCopiaECola(t); set({ copiaECola: t, ...(v ? { valor: v } : {}) }); if (v) setValorTxt(maskBRL(String(Math.round(v * 100)))); }} placeholder="00020126…" />}
            </Field>
          )}
          {r.modo === "dados" && (
            <div className="nt-grid">
              <Field label="Instituição" className="nt-span">{(c) => <Select {...c} value={r.dados.banco} onValueChange={(banco) => set({ dados: { ...r.dados, banco } })} placeholder="Busque pelo nome ou código" options={BANCOS} />}</Field>
              <Field label="Agência">{(c) => <Input {...c} inputMode="numeric" value={r.dados.agencia} onChange={(e) => set({ dados: { ...r.dados, agencia: e.target.value.replace(/\D/g, "").slice(0, 5) } })} />}</Field>
              <Field label="Conta com dígito">{(c) => <Input {...c} value={r.dados.conta} onChange={(e) => set({ dados: { ...r.dados, conta: e.target.value.slice(0, 14) } })} placeholder="12345-6" />}</Field>
              <Field label="Tipo de conta">{(c) => <Select {...c} value={r.dados.tipoConta} onValueChange={(v) => set({ dados: { ...r.dados, tipoConta: v as Rascunho["dados"]["tipoConta"] } })} options={[{ value: "corrente", label: "Corrente" }, { value: "poupanca", label: "Poupança" }, { value: "pagamento", label: "Pagamento" }]} />}</Field>
              <Field label="CPF ou CNPJ do titular">{(c) => <Input {...c} inputMode="numeric" value={r.dados.documento} onChange={(e) => set({ dados: { ...r.dados, documento: e.target.value.replace(/[^\d./-]/g, "").slice(0, 18) } })} />}</Field>
              <Field label="Nome do titular" className="nt-span">{(c) => <Input {...c} value={r.dados.nome} onChange={(e) => set({ dados: { ...r.dados, nome: e.target.value } })} />}</Field>
            </div>
          )}
        </>
      )}

      {passo === "valor" && (
        <>
          <Field label="Valor" hint={disponivel != null ? <>Disponível: <b className="cn-v">{brl(disponivel, hidden)}</b></> : undefined}>
            {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" value={valorTxt} onChange={(e) => { const m = maskBRL(e.target.value); setValorTxt(m); set({ valor: parseBRL(m) }); }} placeholder="0,00" />}
          </Field>
          <Field label="Descrição ao favorecido" optional hint="Aparece no extrato de quem recebe, até 140 caracteres.">{(c) => <Input {...c} maxLength={140} value={r.descricao} onChange={(e) => set({ descricao: e.target.value })} />}</Field>
          <Field label="ID externo" optional hint="O seu código para conciliar (único por conta).">{(c) => <Input {...c} maxLength={64} value={r.externo} onChange={(e) => set({ externo: e.target.value })} />}</Field>
          {precisa > 0 && <Note icon={ShieldCheck} tone="or">Acima de {brl(precisa === 2 ? alcada.a2 : alcada.a1, false)} o envio precisa de {precisa === 2 ? "duas aprovações" : "uma aprovação"} de outra pessoa da equipe antes de sair.</Note>}
        </>
      )}

      {passo === "revisao" && (
        <>
          <div className="nt-review">
            <p className="nt-review-k">Você vai enviar</p>
            <p className="nt-review-v">{hidden ? <span className="cn-amt"><i>R$</i>••••</span> : <Amount value={r.valor} />}</p>
          </div>
          <div className="nt-pair">
            <div className="nt-side"><Initials name={saiDe} shape="sq" /><div className="min-w-0"><small>Sai de</small><b>{saiDe}</b><span>{sub ? sub.id : "Saldo da conta"}</span></div></div>
            <span className="nt-arrow" aria-hidden><ArrowRight /></span>
            <div className="nt-side"><Initials name={favorecido.nome || "?"} /><div className="min-w-0"><small>Vai para</small><b className="cn-v">{hidden ? "••••" : favorecido.nome}</b><span>{[favorecido.doc, favorecido.banco].filter(Boolean).join(", ")}</span></div></div>
          </div>
          <KvList box items={[
            { label: r.modo === "chave" && tipoChave ? `Chave Pix (${CHAVE_LABEL[tipoChave]})` : "Destino", value: r.modo === "chave" ? r.chave.trim() : favorecido.destino },
            ...(r.descricao ? [{ label: "Descrição para quem recebe", value: r.descricao }] : []),
            { label: "Tarifa", value: real ? "Calculada na hora pelo servidor" : <span className="cn-v">{brl(TARIFA, hidden)}</span> },
            { label: "Quando", value: precisa > 0 ? "Agora, depois da aprovação" : "Agora" },
            ...(disponivel != null ? [{ label: "Saldo depois", value: <b className="cn-v">{brl(Math.round((disponivel - r.valor - (real ? 0 : TARIFA)) * 100) / 100, hidden)}</b> }] : []),
          ]} />
          {precisa > 0
            ? <Note icon={ShieldCheck} tone="or"><b>Este envio precisa de {precisa === 1 ? "1 aprovação" : "2 aprovações"}.</b> Ele passa de {brl(precisa === 2 ? alcada.a2 : alcada.a1, false)}, então fica na fila Para aprovar. O saldo fica reservado até lá.</Note>
            : <Note icon={ShieldCheck}>{real ? "Confira a chave antes de confirmar: Pix enviado não volta sozinho." : "O nome vem da consulta da chave na instituição. Confira antes de confirmar: Pix enviado não volta sozinho."}</Note>}
        </>
      )}

      {passo === "feito" && criado && (
        <div className="nt-done">
          <TileIcon icon={CircleCheck} size="xl" tone={criado.status === "aguardando_aprovacao" ? "warn" : "ok"} />
          <p className="nt-done-t">{criado.status === "aguardando_aprovacao" ? "Esperando aprovação" : "Enviando agora"}</p>
          <p className="cn-muted">{brl(criado.valor, hidden)} para {criado.favorecido.nome}. {criado.status === "aguardando_aprovacao" ? "Quem aprova recebe o aviso; o valor já está reservado." : "Você acompanha na lista de envios."}{real ? "" : " Modo vitrine: nada sai de verdade."}</p>
        </div>
      )}
    </Dialog>
  );
}
