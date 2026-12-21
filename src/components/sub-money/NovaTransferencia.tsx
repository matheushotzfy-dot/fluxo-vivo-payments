import { useEffect, useMemo, useState } from "react";
import { Check, CircleCheck, KeyRound, Landmark, QrCode } from "lucide-react";
import { Button, Dialog, Field, Input, Notice, Segmented, Select, Textarea } from "@/components/kit";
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
const ALCADA = { a1: 50_000, a2: 200_000 };

/** Nome do dono da chave como a consulta ao DICT devolveria (no vitrine, sorteado pela própria chave). */
function donoFicticio(chave: string) {
  const h = [...chave].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return { nome: NOMES[h % NOMES.length]!, banco: BANCO_FAKE[h % BANCO_FAKE.length]! };
}

/**
 * Nova transferência em passos (só no vitrine): para quem (chave, QR Code ou dados bancários) → valor e descrição →
 * revisão com o nome do recebedor → confirmação com a senha (`useSensitiveConfirm`). Regras em `transferModel.ts`.
 */
export function NovaTransferencia({ open, onOpenChange, confirm, onCreated, hidden, initial }: {
  open: boolean; onOpenChange: (v: boolean) => void; hidden: boolean;
  confirm: (desc: string, action: () => Promise<void>) => void;
  onCreated: (e: Envio) => void;
  initial?: Partial<Rascunho> & { passo?: Passo };
}) {
  const showcase = useSubShowcase();
  const subcontas = useSubcontas();
  const [passo, setPasso] = useState<Passo>("destino");
  const [r, setR] = useState<Rascunho>(RASCUNHO_VAZIO);
  const [valorTxt, setValorTxt] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [criado, setCriado] = useState<Envio | null>(null);
  const disponivel = showcase?.balance.available ?? null;

  useEffect(() => {
    if (!open) return;
    const start = { ...RASCUNHO_VAZIO, ...initial, dados: { ...RASCUNHO_VAZIO.dados, ...initial?.dados } };
    setR(start); setValorTxt(start.valor ? maskBRL(String(Math.round(start.valor * 100))) : ""); setPasso(initial?.passo ?? "destino"); setErr(null); setCriado(null);
  }, [open, initial]);

  const set = (patch: Partial<Rascunho>) => { setR((x) => ({ ...x, ...patch })); setErr(null); };
  const tipoChave = detectarChave(r.chave);
  const favorecido = useMemo(() => {
    if (r.modo === "chave") { const d = donoFicticio(r.chave); return { ...d, doc: tipoChave === "cnpj" || d.nome.endsWith("Ltda") ? "**.271.604/0001-**" : "***.482.117-**", destino: tipoChave ? `${CHAVE_LABEL[tipoChave]} ${mascararChave(r.chave, tipoChave)}` : "" }; }
    if (r.modo === "qrcode") { const d = donoFicticio(r.copiaECola); return { ...d, doc: "**.904.335/0001-**", destino: "QR Code / copia e cola" }; }
    const b = BANCOS.find((x) => x.value === r.dados.banco);
    return { nome: r.dados.nome.trim(), banco: b?.label.split(" · ")[1] ?? "", doc: r.dados.documento.replace(/\D/g, "").length === 14 ? "**.***.***/****-**" : "***.***.***-**", destino: `Ag ${r.dados.agencia} · Cc ***${r.dados.conta.slice(-4)}` };
  }, [r, tipoChave]);
  const precisa = aprovacoesNecessarias(r.valor, ALCADA);
  const sub = subcontas.find((s) => s.id === r.subconta) ?? null;

  const avancar = () => {
    const problem = erroDoPasso(passo, r, disponivel);
    if (problem) { setErr(problem); return; }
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

  const idx = PASSOS.findIndex((p) => p.id === passo);
  const footer = passo === "feito"
    ? <Button variant="primary" onClick={() => onOpenChange(false)}>Concluir</Button>
    : (
      <>
        {passo !== "destino" ? <Button type="button" variant="ghost" onClick={() => { setErr(null); setPasso(passoAnterior(passo)); }}>Voltar</Button> : <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>}
        <Button type="submit" variant="primary">{passo === "revisao" ? "Confirmar com senha" : "Continuar"}</Button>
      </>
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title={passo === "feito" ? "Transferência criada" : "Nova transferência"}
      description={passo === "feito" ? undefined : "Pix por chave, QR Code ou dados bancários."}
      onSubmit={(e) => { e.preventDefault(); avancar(); }} error={err} footer={footer}
      footerLead={passo !== "feito" && r.valor > 0 && passo !== "destino" ? <span className="cn-v">{hidden ? "R$ ••••" : brl(r.valor, false)}</span> : undefined}>
      {passo !== "feito" && (
        <ol className="nt-steps" aria-label="Passos">
          {PASSOS.map((p, i) => (
            <li key={p.id} data-state={i < idx ? "done" : i === idx ? "now" : undefined} aria-current={i === idx ? "step" : undefined}>
              <i aria-hidden>{i < idx ? <Check /> : i + 1}</i><span>{p.label}</span>
            </li>
          ))}
        </ol>
      )}

      {passo === "destino" && (
        <>
          <Segmented label="Como enviar" value={r.modo} onChange={(modo) => set({ modo })} items={[
            { value: "chave", label: <><KeyRound aria-hidden className="nt-ic" />Chave Pix</> },
            { value: "qrcode", label: <><QrCode aria-hidden className="nt-ic" />QR Code</> },
            { value: "dados", label: <><Landmark aria-hidden className="nt-ic" />Dados bancários</> },
          ]} />
          {r.modo === "chave" && (
            <Field label="Chave Pix" hint={tipoChave ? `Reconhecida como ${CHAVE_LABEL[tipoChave]}.` : "CPF, CNPJ, e-mail, celular ou chave aleatória. O tipo é reconhecido sozinho."}>
              {(c) => <Input {...c} size="lg" autoComplete="off" value={r.chave} onChange={(e) => set({ chave: e.target.value })} placeholder="Digite ou cole a chave" />}
            </Field>
          )}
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
          <Field label="Sai de">{(c) => <Select {...c} value={r.subconta} onValueChange={(subconta) => set({ subconta })} options={[{ value: "principal", label: "Conta principal" }, ...subcontas.map((s) => ({ value: s.id, label: `${s.nome} (${s.id})` }))]} />}</Field>
          <Field label="Valor" hint={disponivel != null ? <>Disponível: <b className="cn-v">{brl(disponivel, hidden)}</b></> : undefined}>
            {(c) => <Input {...c} size="lg" money prefix="R$" inputMode="numeric" value={valorTxt} onChange={(e) => { const m = maskBRL(e.target.value); setValorTxt(m); set({ valor: parseBRL(m) }); }} placeholder="0,00" />}
          </Field>
          <Field label="Descrição ao favorecido" optional hint="Aparece no extrato de quem recebe, até 140 caracteres.">{(c) => <Input {...c} maxLength={140} value={r.descricao} onChange={(e) => set({ descricao: e.target.value })} />}</Field>
          <Field label="ID externo" optional hint="O seu código para conciliar (único por conta).">{(c) => <Input {...c} maxLength={64} value={r.externo} onChange={(e) => set({ externo: e.target.value })} />}</Field>
          {precisa > 0 && <Notice tone="warn">Acima de {brl(precisa === 2 ? ALCADA.a2 : ALCADA.a1, false)} o envio precisa de {precisa === 2 ? "duas aprovações" : "uma aprovação"} de outra pessoa da equipe antes de sair.</Notice>}
        </>
      )}

      {passo === "revisao" && (
        <>
          <div className="nt-review">
            <p className="nt-review-k">Você vai enviar</p>
            <p className="nt-review-v cn-v">{brl(r.valor, hidden)}</p>
            <p className="nt-review-k">para</p>
            <p className="nt-review-who">{favorecido.nome} <span>({favorecido.doc})</span></p>
            <p className="nt-review-bank">{favorecido.banco}{favorecido.destino ? `, ${favorecido.destino}` : ""}</p>
          </div>
          <dl className="mo-facts">
            <div><dt>Sai de</dt><dd>{sub ? `${sub.nome} (${sub.id})` : "Conta principal"}</dd></div>
            <div><dt>Tarifa</dt><dd className="cn-v">{brl(TARIFA, hidden)}</dd></div>
            {disponivel != null && <div><dt>Saldo depois do envio</dt><dd className="cn-v">{brl(Math.round((disponivel - r.valor - TARIFA) * 100) / 100, hidden)}</dd></div>}
            {r.descricao && <div><dt>Descrição</dt><dd>{r.descricao}</dd></div>}
            <div><dt>Aprovação</dt><dd>{precisa === 0 ? "Sai direto, dentro da sua alçada" : precisa === 1 ? "Precisa de 1 aprovador" : "Precisa de 2 aprovadores"}</dd></div>
          </dl>
          <p className="cn-small cn-muted">O nome vem da consulta da chave na instituição. Confira antes de confirmar: Pix enviado não volta sozinho.</p>
        </>
      )}

      {passo === "feito" && criado && (
        <div className="nt-done">
          <span className="cn-chipic" data-size="lg" data-tone={criado.status === "aguardando_aprovacao" ? "warn" : "ok"} aria-hidden><CircleCheck /></span>
          <p className="nt-done-t">{criado.status === "aguardando_aprovacao" ? "Esperando aprovação" : "Enviando agora"}</p>
          <p className="cn-muted">{brl(criado.valor, hidden)} para {criado.favorecido.nome}. {criado.status === "aguardando_aprovacao" ? "Quem aprova recebe o aviso; o valor já está reservado." : "Você acompanha na lista de envios."} Modo vitrine: nada sai de verdade.</p>
        </div>
      )}
    </Dialog>
  );
}
