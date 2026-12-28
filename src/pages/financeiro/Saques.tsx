import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Download, Landmark, PauseCircle, Send, ShieldAlert, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlatformPauses } from "@/hooks/usePlatformPauses";
import { useProfile } from "@/hooks/useProfile";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import {
  FitLine,
  Amount, Button, Card, CnRoot, DataTable, Grid, IdMask, KvList, Notice, PageHeader, Pagination, SearchInput, Skeleton, StatusChip, TileIcon,
  formatBRL, type Column,
} from "@/components/kit";
import { spDayKey } from "@/components/financeiro/saquesModel";
import { useIdempotencyKey } from "@/lib/idempotency";
import { parseBRL } from "@/components/seller-ui/money";
import { baixarArquivo } from "@/features/sub/extratoModel";
import { Head, Pills, Trio } from "@/features/sub/opsv2/parts";
import { useSubAccount } from "@/components/seller-shell/subAccount";
import { callSubPix } from "@/features/sub/subPixApi";
import { PANEL_ENV } from "@/features/sub/useSubMoney";
import { aprovacoesPara, useSaques, type SaqueItem, type SaqueStatus } from "@/features/sub/useSaques";
import { SacarDialog, keyTitle } from "./SacarDialog";
import "@/components/financeiro/financeiro.css";
import "./sacar.css";

const PAGE_SIZE = 8;
type Filter = "all" | "aguardando" | "andamento" | "concluido" | "falhou";

const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const SP_YEAR = new Intl.DateTimeFormat("pt-BR", { year: "numeric", timeZone: "America/Sao_Paulo" });
const SP_HM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const SP_DATE = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const SP_DM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
/** "Hoje, 16:40", "19/12, 17:05" no ano corrente (de São Paulo) e "19/12/2025, 17:05" nos outros. */
const when = (iso: string) => {
  const d = new Date(iso);
  if (SP_DAY.format(d) === SP_DAY.format(new Date())) return `Hoje, ${SP_HM.format(d)}`;
  const sameYear = SP_YEAR.format(d) === SP_YEAR.format(new Date());
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(sameYear ? {} : { year: "numeric" }), timeZone: "America/Sao_Paulo" })}, ${SP_HM.format(d)}`;
};
const plain = (v: number) => formatBRL(v).replace("R$ ", "");
/** Célula de CSV que não vira fórmula na planilha. */
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

const STATUS: Record<SaqueStatus, { label: string; tone: "ok" | "warn" | "bad" | "run" | "neutral" }> = {
  aguardando: { label: "Esperando aprovação", tone: "warn" },
  andamento: { label: "Saindo", tone: "run" },
  concluido: { label: "Concluído", tone: "ok" },
  falhou: { label: "Não saiu", tone: "bad" },
  cancelado: { label: "Cancelado", tone: "neutral" },
};
const statusLabel = (s: SaqueItem) => (s.status === "aguardando" && s.aprovacoes.precisa > 1 ? `Aprovação ${s.aprovacoes.recebidas} de ${s.aprovacoes.precisa}` : STATUS[s.status].label);
const inFilter = (s: SaqueItem, f: Filter) => f === "all" || (f === "falhou" ? s.status === "falhou" || s.status === "cancelado" : s.status === f);

/** `tabs`: a troca entre Pix e cripto, que o `SaquesHub` só entrega para conta com saque em cripto liberado. */
export default function Saques({ tabs }: { tabs?: ReactNode } = {}) {
  const { user } = useAuth();
  const { profile } = useProfile();
  const { hidden } = usePrivacyMode();
  const pauses = usePlatformPauses();
  const account = useSubAccount();
  const qc = useQueryClient();
  const q = useSaques();
  const data = q.data;

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<0 | 1>(0);
  const [amount, setAmount] = useState("");
  const [pickedKey, setPickedKey] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ amount_cents: number; pix_key_id: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  /** Saques pedidos agora no vitrine (no site real a lista volta do servidor). */
  const [extra, setExtra] = useState<SaqueItem[]>([]);

  const saques = useMemo(() => [...extra, ...(data?.saques ?? [])], [extra, data]);
  const balance = data ? data.disponivel - extra.reduce((s, x) => s + x.valor + x.tarifa, 0) : null;
  const fee = data ? data.tarifa : null;
  const destinos = useMemo(() => data?.destinos ?? [], [data]);
  const usable = destinos.filter((d) => d.aceita);
  const firstKey = usable[0] ?? null;
  const shownKey = destinos.find((d) => d.id === pickedKey) ?? firstKey;
  const approvals = data ? aprovacoesPara(parseBRL(amount), data.alcadas) : 0;

  const review = useMemo(() => {
    const rows = saques.filter((s) => s.status === "aguardando" || s.status === "andamento");
    return { total: rows.reduce((s, x) => s + x.valor, 0), count: rows.length };
  }, [saques]);
  const today = useMemo(() => {
    const extraToday = extra.filter((s) => spDayKey(s.criadoEm) === spDayKey(new Date()));
    return { total: (data?.hoje.total ?? 0) + extraToday.reduce((s, x) => s + x.valor, 0), count: (data?.hoje.count ?? 0) + extraToday.length };
  }, [data, extra]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: saques.length, aguardando: 0, andamento: 0, concluido: 0, falhou: 0 };
    for (const s of saques) c[s.status === "cancelado" ? "falhou" : s.status] += 1;
    return c;
  }, [saques]);
  const filtered = useMemo(() => {
    const t = search.trim().toLowerCase();
    return saques.filter((s) => inFilter(s, filter) && (!t || s.id.toLowerCase().includes(t) || formatBRL(s.valor).includes(t) || (s.e2e ?? "").toLowerCase().includes(t)));
  }, [saques, search, filter]);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const blocked = !data ? null
    : !data.podeSacar ? "Seu papel na empresa não permite sacar. Peça a quem administra a conta."
    : !q.vitrine && data.empresaStatus !== "ativa" ? "O saque é liberado depois da aprovação do cadastro da empresa."
    : null;

  const openWithdraw = () => {
    if (pauses.withdrawals) { toast.error("Os saques estão pausados no momento. Tente de novo mais tarde."); return; }
    if (blocked) { toast.error(blocked); return; }
    if (!firstKey) { toast.error("Cadastre uma chave Pix da empresa em Dados bancários antes de sacar."); return; }
    if (!pickedKey || !usable.some((d) => d.id === pickedKey)) setPickedKey(firstKey.id);
    setFormError(null); setPasswordError(null); setStep(0);
    setOpen(true);
  };

  /** Passo 1: confere o pedido na tela (o servidor confere tudo de novo) e só então pede a senha. */
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (balance == null || fee == null || !data) return;
    const value = parseBRL(amount);
    if (!user || !value) { setFormError("Digite o valor do saque."); return; }
    if (value + fee > balance + 1e-9) { setFormError(`Você tem ${formatBRL(Math.max(balance, 0))} disponíveis. O saque mais a tarifa (${formatBRL(fee)}) não podem passar disso.`); return; }
    if (data.limites.porEnvio != null && value > data.limites.porEnvio) { setFormError(`O limite por envio da conta é ${formatBRL(data.limites.porEnvio)}.`); return; }
    if (data.limites.diario != null && data.limites.usadoHoje + value > data.limites.diario) { setFormError(`Hoje ainda cabem ${formatBRL(Math.max(0, data.limites.diario - data.limites.usadoHoje))} no limite diário de envios.`); return; }
    const key = usable.find((d) => d.id === pickedKey);
    if (!key) { setFormError("Escolha uma chave Pix da empresa."); return; }
    setPending({ amount_cents: Math.round(value * 100), pix_key_id: key.id });
    setPasswordError(null);
    setStep(1);
  };

  const idem = useIdempotencyKey();
  const done = (msg: string) => {
    toast.success(msg);
    setPending(null); setOpen(false); setStep(0); setAmount("");
  };
  /** Passo 2: confirma a senha (sessão nova) e cria o envio na função `sub-pix` (`withdraw_create`). */
  const confirm = async (password: string) => {
    if (!pending || !data) return;
    setSubmitting(true); setPasswordError(null);
    try {
      const email = user?.email;
      if (!email) { setPasswordError("Sessão inválida. Entre de novo."); return; }
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) { setPasswordError("Senha incorreta."); return; }
      if (q.vitrine) {
        const key = destinos.find((d) => d.id === pending.pix_key_id);
        const valor = pending.amount_cents / 100;
        const precisa = aprovacoesPara(valor, data.alcadas);
        setExtra((x) => [{ id: `saq_${Date.now().toString(36)}`, criadoEm: new Date().toISOString(), valor, tarifa: fee ?? 0, status: precisa > 0 ? "aguardando" : "andamento",
          motivo: null, por: "Você", destino: key ? `${keyTitle(key)} ${key.mascarada}` : null, e2e: null, aprovacoes: { precisa, recebidas: 0 } }, ...x]);
        done(precisa > 0 ? "Saque reservado, esperando aprovação (no vitrine nada sai de verdade)." : "Saque saindo agora (no vitrine nada sai de verdade).");
        return;
      }
      const r = await callSubPix<{ status?: string }>("withdraw_create", { env: PANEL_ENV, ...pending, idempotency_key: idem.keyFor(pending) });
      // Sem resposta do servidor (queda de rede), a chave fica: repetir o MESMO pedido não cria um segundo saque.
      if (r.ok || r.erro?.codigo !== "sem_conexao") idem.settle();
      void qc.invalidateQueries({ queryKey: ["sub-saques"] });
      void qc.invalidateQueries({ queryKey: ["sub-envios"] });
      void qc.invalidateQueries({ queryKey: ["sub-disponivel"] });
      if (!r.ok) {
        const message = r.erro?.mensagem ?? "Não foi possível pedir o saque agora.";
        if (r.erro?.codigo === "senha_recente") { setPasswordError(message); return; }
        setPending(null); setStep(0); setFormError(message);
        return;
      }
      const st = r.data?.status;
      done(st === "aguardando_aprovacao" ? "Saque reservado. Ele sai depois da aprovação em Transferências." : st === "falhou" ? "A instituição recusou o saque. O valor voltou para o saldo." : "Saque enviado. Acompanhe no histórico.");
    } finally {
      setSubmitting(false);
    }
  };

  const exportar = () => {
    const head = "id;pedido_em;pedido_por;situacao;valor;tarifa;destino;e2e;motivo";
    const lines = filtered.map((s) => [s.id, `${SP_DATE.format(new Date(s.criadoEm))} ${SP_HM.format(new Date(s.criadoEm))}`, s.por, statusLabel(s),
      s.valor.toFixed(2).replace(".", ","), s.tarifa.toFixed(2).replace(".", ","), s.destino ?? "", s.e2e ?? "", s.motivo ?? ""].map((x) => cell(String(x))).join(";"));
    baixarArquivo(`saques-${spDayKey(new Date())}.csv`, `\uFEFF${[head, ...lines].join("\r\n")}\r\n`);
  };

  const columns: Column<SaqueItem>[] = [
    { key: "when", header: "Pedido em", primary: true, cell: (s) => (
      <div className="cn-who"><TileIcon icon={ArrowUpRight} tone={s.status === "falhou" ? "bad" : "neutral"} /><div className="cn-who-text"><div className="cn-who-t">{when(s.criadoEm)}</div></div></div>
    ) },
    { key: "id", header: "ID do saque", cell: (s) => <span className="sq2-id"><IdMask id={s.id} keep={12} label="ID do saque" /></span> },
    { key: "by", header: "Pedido por", cell: (s) => <span className="ox-mut2">{s.por}</span> },
    { key: "status", header: "Situação", cell: (s) => (
      <span className="sq2-st">
        <StatusChip tone={STATUS[s.status].tone}>{statusLabel(s)}</StatusChip>
        {s.status === "falhou" && s.motivo && <small title={s.motivo}>{s.motivo}</small>}
      </span>
    ) },
    { key: "fee", header: "Tarifa", align: "end", cell: (s) => <span className="sq2-fee cn-v">{plain(s.status === "falhou" || s.status === "cancelado" ? 0 : s.tarifa)}</span> },
    { key: "amount", header: "Valor (R$)", align: "end", cell: (s) => <span className="cn-v">{plain(s.valor)}</span> },
  ];

  const loading = q.loading;
  const failed = !loading && q.error && !data;
  const payee = account.name;
  const proxima = data?.proxima;

  return (
    <CnRoot area="seller" hideValues={hidden}>
      <main className="cn-page sq2-page">
        <PageHeader stack title="Sacar" subtitle="Leve o saldo disponível para a conta bancária da empresa, por Pix." actions={tabs} />

        {pauses.withdrawals && (
          <Notice tone="warn" icon={<PauseCircle aria-hidden />} title="Os saques estão pausados no momento">
            Não dá para pedir novos saques agora. O saldo continua seguro e os saques que já estão saindo seguem o fluxo normal. Assim que a equipe liberar, o botão volta a funcionar.
          </Notice>
        )}
        {blocked && <Notice tone="warn" icon={<ShieldAlert aria-hidden />} title="Saque indisponível nesta conta">{blocked}</Notice>}

        <Grid cols="main">
          <Card className="sq2-hero" aria-labelledby="sq2-bal-h">
            <div className="sq2-hero-in">
              <div className="sq2-hero-top">
                <h2 id="sq2-bal-h"><Wallet aria-hidden />Saldo disponível</h2>
                <span className="sq2-fee-chip cn-only-d">
                  {fee == null ? (failed ? "Tarifa indisponível" : "Lendo a tarifa…") : fee === 0 ? "Saque sem tarifa" : <>Tarifa por saque <b className="cn-v">{formatBRL(fee)}</b></>}
                </span>
              </div>
              <FitLine exact className="sq2-big ox-big">
                {loading ? <Skeleton width={320} height={56} /> : failed ? (
                  <div className="sq2-bal-err" role="alert">
                    <p>Não conseguimos ler o saldo agora.</p>
                    <Button size="sm" busy={q.fetching} onClick={q.refetch}>Tentar de novo</Button>
                  </div>
                ) : <Amount value={balance ?? 0} />}
              </FitLine>
              <p className="sq2-sub">
                {blocked ? "Saldo da conta principal no razão da CoinPag Sub."
                  : fee != null && fee > 0
                  ? `Livre para sacar agora para a conta da empresa. A tarifa de ${formatBRL(fee)} sai do saldo junto com o saque.`
                  : "Livre para sacar agora para a conta da empresa."}
              </p>
              <div className="sq2-acts">
                <Button variant="primary" size="lg" icon={<Send aria-hidden />} onClick={openWithdraw} disabled={!data || !!blocked}>Sacar para a conta da empresa</Button>
                <Button size="lg" icon={<Landmark aria-hidden />} asChild><Link to="/financeiro/config">Dados bancários</Link></Button>
              </div>
            </div>
            <Trio descBelow items={[
              { key: "l", label: "A liberar", value: loading ? <Skeleton width={120} height={24} /> : failed ? "—" : <Amount value={data?.aLiberar ?? 0} />,
                desc: failed ? "Não carregou" : proxima ? `Próxima parte em ${SP_DM.format(new Date(proxima.em))}` : "Nada retido agora" },
              { key: "a", label: "Saques em andamento", value: loading ? <Skeleton width={120} height={24} /> : failed ? "—" : <Amount value={review.total} />,
                desc: failed ? "Não carregou" : review.count === 0 ? "Nenhum saque esperando" : review.count === 1 ? "1 saque esperando ou saindo" : `${review.count} saques esperando ou saindo` },
              { key: "h", label: "Sacado hoje", value: loading ? <Skeleton width={120} height={24} /> : failed ? "—" : <Amount value={today.total} />,
                desc: failed ? "Não carregou" : today.count === 0 ? "Nenhum saque hoje" : today.count === 1 ? "1 saque hoje" : `${today.count} saques hoje` },
            ]} />
          </Card>

          <Card pad className="sq2-dest" aria-labelledby="sq2-dest-h">
            <Head id="sq2-dest-h" title="Conta de destino" right={loading ? null : shownKey ? <StatusChip tone="ok">Cadastrada</StatusChip> : <StatusChip tone="warn">Falta cadastrar</StatusChip>} />
            {loading ? <Skeleton height={120} /> : shownKey ? (
              <>
                <div className="cn-who sq2-dest-who">
                  <TileIcon icon={Landmark} size="lg" />
                  <div className="cn-who-text"><div className="cn-who-t">{payee ?? keyTitle(shownKey)}</div><div className="cn-who-s">{keyTitle(shownKey)} da empresa</div></div>
                </div>
                <KvList box items={[
                  { label: "Chave", value: <span className="sq2-mono">{shownKey.mascarada}</span> },
                  { label: "Cadastrada em", value: shownKey.cadastradaEm ? SP_DATE.format(new Date(shownKey.cadastradaEm)) : "—" },
                ]} />
                <p className="sq2-note">
                  {destinos.length > 1 ? `${destinos.length} chaves cadastradas. ` : ""}
                  O saque só vai para chave da própria empresa (CNPJ, e-mail, telefone ou aleatória). Troque ou cadastre em <Link to="/financeiro/config" className="ox-link">Dados bancários</Link>.
                </p>
              </>
            ) : (
              <div className="sq2-dest-empty">
                <p>{destinos.length > 0 ? "As chaves cadastradas não servem para o saque: ele vai para a conta da empresa, então use uma chave do CNPJ, e-mail, telefone ou aleatória da empresa." : "Nenhuma chave Pix cadastrada ainda. O saque sai por Pix para uma chave da empresa."}</p>
                {data?.souDono !== false
                  ? <Button size="sm" variant="soft" asChild><Link to="/financeiro/config">Cadastrar chave Pix</Link></Button>
                  : <p>Quem cadastra é o dono da conta.</p>}
              </div>
            )}
          </Card>
        </Grid>

        <Card aria-label="Histórico de saques">
          <Head title="Histórico de saques" sub="Cada saque, com quem pediu, a tarifa e a situação."
            right={<Button size="sm" className="cn-only-d" icon={<Download aria-hidden />} disabled={filtered.length === 0} onClick={exportar}>Exportar</Button>} />
          <div className="cn-fbar sq2-fbar">
            <Pills label="Filtrar por situação" value={filter} onChange={(v) => { setFilter(v); setPage(1); }} items={[
              { value: "all", label: "Todos", count: counts.all },
              { value: "aguardando", label: "Esperando aprovação", count: counts.aguardando },
              { value: "andamento", label: "Saindo", count: counts.andamento },
              { value: "concluido", label: "Concluídos", count: counts.concluido },
              { value: "falhou", label: "Não saíram", count: counts.falhou },
            ]} />
            <div className="cn-fbar-search"><SearchInput label="Buscar saque" size="sm" placeholder="ID, valor ou E2E" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
          </div>
          <DataTable
            caption="Histórico de saques"
            columns={columns}
            rows={pageItems}
            rowKey={(s) => s.id}
            loading={loading}
            skeletonRows={4}
            mobileRow={(s) => ({ lead: <TileIcon icon={ArrowUpRight} tone={s.status === "falhou" ? "bad" : "neutral"} />, title: when(s.criadoEm), sub: `Pedido por ${s.por}`, value: <span className="cn-v">{plain(s.valor)}</span>, valueSub: <StatusChip tone={STATUS[s.status].tone}>{statusLabel(s)}</StatusChip> })}
            error={failed ? { title: "Não deu para carregar o histórico", text: "Confira sua conexão e tente de novo. Os saques continuam seguros.", onRetry: q.refetch, retrying: q.fetching } : null}
            empty={saques.length === 0
              ? { icon: ArrowUpRight, title: "Nenhum saque ainda", text: "Quando você pedir o primeiro saque, ele aparece aqui com a situação e o valor que saiu.", actions: firstKey && !blocked ? <Button variant="primary" icon={<Send aria-hidden />} onClick={openWithdraw}>Sacar para a conta da empresa</Button> : undefined }
              : { title: "Nada com esse filtro", text: "Tente outra situação ou apague a busca.", actions: <Button variant="soft" onClick={() => { setSearch(""); setFilter("all"); setPage(1); }}>Limpar filtros</Button> }}
          />
          {!loading && !failed && filtered.length > 0 && (
            <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} noun={filtered.length === 1 ? "saque" : "saques"} onPageChange={setPage} />
          )}
        </Card>
      </main>

      <SacarDialog
        open={open}
        step={step}
        onOpenChange={(next) => { if (!next && !submitting) { setOpen(false); setFormError(null); setPasswordError(null); setPending(null); setStep(0); } }}
        onBack={() => { setStep(0); setPending(null); setPasswordError(null); }}
        balance={balance}
        fee={fee}
        hidden={hidden}
        amount={amount}
        onAmount={(v) => { setAmount(v); setFormError(null); }}
        destinos={destinos}
        pickedKey={pickedKey}
        onPickKey={(v) => { setPickedKey(v); setFormError(null); }}
        payee={payee}
        requester={profile?.full_name?.trim() || null}
        approvals={approvals}
        error={step === 0 ? formError : null}
        passwordError={passwordError}
        busy={submitting}
        onSubmit={submit}
        onConfirm={(pw) => void confirm(pw)}
      />
    </CnRoot>
  );
}
