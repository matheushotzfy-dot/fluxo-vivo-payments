import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, CheckCircle2, Clock, RefreshCw, UserMinus, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, Button, Card, CardHead, Field, IconButton, Input, Select, Switch } from "@/components/kit";
import { toast } from "sonner";
import { friendlyError } from "@/lib/friendlyError";
import { useReason } from "@/components/seller-ui/confirm";
import { useSensitiveConfirm } from "@/features/admin-finance/useSensitiveConfirm";
import type { SellerHit } from "@/features/admin-referrals/referralsModel";
import { AdminSellerPicker } from "@/components/admin/AdminSellerPicker";
import "@/features/staff/team/team.css";

interface AccountOption { user_id: string; email: string | null; full_name: string | null }
interface AssignmentRow { id: string; manager_user_id: string; seller_user_id: string; started_at: string; ended_at: string | null; end_reason: string | null }

const WALLET_PREVIEW = 6;
const REASON_MISSING = "Escreva o motivo (pelo menos 5 letras).";
const SAME_MANAGER = "Esse seller já está na carteira desse gerente.";
const since = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

/**
 * Carteiras dos gerentes: pôr um seller na carteira, passar de um gerente para outro, tirar, e escolher quem recebe
 * os sellers novos. Cada seller fica com um gerente por vez.
 *
 * As três mudanças pedem a senha de novo: o servidor só aceita com a senha confirmada nos últimos 10 minutos
 * (`assert_recent_auth`). Antes a tela chamava direto e, passado esse tempo do login, vincular e tirar seller
 * falhavam com "reautenticação necessária" sem ter onde confirmar a senha.
 */
export function StaffAssignment({ staff, sellers }: { staff: AccountOption[]; sellers: AccountOption[] }) {
  const { ask: askReason, dialog: reasonDialog } = useReason();
  const sensitive = useSensitiveConfirm("Confirme sua senha");
  const [member, setMember] = useState("");
  const [seller, setSeller] = useState<SellerHit | null>(null);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [rows, setRows] = useState<AssignmentRow[]>([]);
  const [defaultManager, setDefaultManager] = useState("");
  const [busy, setBusy] = useState(false);
  // Carteira grande não vira uma coluna sem fim: mostra as 6 mais recentes e abre o resto a pedido.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = async () => {
    const [{ data: assignments, error }, { data: settings }] = await Promise.all([
      supabase.from("manager_seller_assignments").select("id,manager_user_id,seller_user_id,started_at,ended_at,end_reason").order("started_at", { ascending: false }).limit(300),
      supabase.from("manager_settings" as never).select("manager_user_id,auto_assign_new_sellers"),
    ]);
    if (error) { toast.error("Não foi possível carregar os vínculos"); return; }
    setRows((assignments ?? []) as AssignmentRow[]);
    const defaults = (settings ?? []) as unknown as { manager_user_id: string; auto_assign_new_sellers: boolean }[];
    setDefaultManager(defaults.find(item => item.auto_assign_new_sellers)?.manager_user_id ?? "");
  };

  useEffect(() => { void load(); }, []);

  const activeBySeller = useMemo(() => new Map(rows.filter(row => !row.ended_at).map(row => [row.seller_user_id, row])), [rows]);
  const label = (id: string, options: AccountOption[]) => { const hit = options.find(item => item.user_id === id); return hit?.full_name || hit?.email || "Conta sem perfil"; };

  const current = seller ? activeBySeller.get(seller.user_id) : undefined;
  const moving = !!current && current.manager_user_id !== member;
  const problem = !member ? "Escolha o gerente." : !seller ? "Escolha o seller." : current && !moving ? SAME_MANAGER : reason.trim().length < 5 ? REASON_MISSING : null;

  const transfer = () => {
    setTouched(true);
    if (problem || busy || !seller) return;
    const to = label(member, staff), who = seller.name, from = current ? label(current.manager_user_id, staff) : "";
    sensitive.confirm(moving ? `Passar ${who} da carteira de ${from} para a de ${to}.` : `Pôr ${who} na carteira de ${to}.`, async () => {
      setBusy(true);
      const { error } = await supabase.rpc("transfer_seller_manager" as never, { _seller: seller.user_id, _new_manager: member, _reason: reason.trim() } as never);
      setBusy(false);
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success(moving ? `${who} agora está na carteira de ${to}. ${from} fica só com a comissão que já ganhou.` : `${who} entrou na carteira de ${to}.`);
      setReason(""); setSeller(null); setTouched(false);
      await load();
    });
  };

  const remove = async (row: AssignmentRow) => {
    const who = label(row.seller_user_id, sellers), from = label(row.manager_user_id, staff);
    const removalReason = await askReason({
      title: `Tirar ${who} da carteira?`,
      description: `${from} deixa de ver este seller e de ganhar comissão nas próximas vendas dele. A comissão que já ganhou continua registrada.`,
      label: "Motivo",
      minLength: 5,
      confirmLabel: "Tirar da carteira",
      tone: "danger",
    });
    if (!removalReason) return;
    sensitive.confirm(`Tirar ${who} da carteira de ${from}.`, async () => {
      const { error } = await supabase.rpc("remove_seller_manager" as never, { _seller: row.seller_user_id, _reason: removalReason } as never);
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success(`${who} saiu da carteira de ${from}.`);
      await load();
    });
  };

  const setDefault = (managerId: string, enabled: boolean) => {
    const who = label(managerId, staff);
    sensitive.confirm(enabled ? `${who} passa a receber os sellers novos que forem aprovados sem gerente escolhido.` : `${who} deixa de receber os sellers novos.`, async () => {
      const { error } = await supabase.rpc("set_default_manager" as never, { _manager: managerId, _enabled: enabled } as never);
      if (error) { toast.error(friendlyError(error)); return; }
      toast.success(enabled ? `${who} recebe os sellers novos a partir de agora.` : `${who} não recebe mais os sellers novos.`);
      await load();
    });
  };

  if (!staff.length) return null;
  return (
    <Card className="eqp-wallets">
      <CardHead title="Carteiras"
        description="Cada seller fica com um gerente por vez. Passar para outro encerra o vínculo antigo; a comissão que o gerente anterior já ganhou continua dele."
        action={<Button size="sm" icon={<RefreshCw />} onClick={() => void load()}>Atualizar</Button>} />
      <div className="eqp-wallets-body">
        <form noValidate onSubmit={(e) => { e.preventDefault(); transfer(); }} aria-label="Pôr seller numa carteira" className="eqp-transfer">
          <div className="eqp-transfer-grid">
            <Field label="Gerente" error={touched && !member ? "Escolha o gerente." : undefined}>
              {(c) => <Select {...c} aria-label="Gerente que recebe o seller" value={member} onValueChange={setMember} placeholder="Escolher o gerente"
                options={staff.map((item) => ({ value: item.user_id, label: label(item.user_id, staff) }))} />}
            </Field>
            <AdminSellerPicker id="assignment-seller" value={seller} onChange={setSeller} error={touched && !seller ? "Escolha o seller." : null} />
          </div>
          {seller && current && (
            <p className="eqp-transfer-now">
              Hoje {seller.name} está na carteira de <b>{label(current.manager_user_id, staff)}</b>, desde {since(current.started_at)}.
            </p>
          )}
          <div className="eqp-transfer-end">
            <Field label="Motivo (fica no histórico)" error={touched && problem === REASON_MISSING ? problem : undefined}>
              {(c) => <Input {...c} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} placeholder="Ex.: seller indicado por este gerente" />}
            </Field>
            <Button type="submit" variant="ink" busy={busy} icon={moving ? <ArrowRightLeft /> : <UserPlus />}>{moving ? "Passar para este gerente" : "Pôr na carteira"}</Button>
          </div>
          {touched && problem === SAME_MANAGER && <p role="alert" className="cn-error">{problem}</p>}
        </form>

        <div className="eqp-wallet-grid">
          {staff.map((manager) => {
            const active = rows.filter((row) => row.manager_user_id === manager.user_id && !row.ended_at);
            const isDefault = defaultManager === manager.user_id;
            const who = label(manager.user_id, staff);
            return (
              <article key={manager.user_id} aria-label={`Carteira de ${who}`} className="eqp-wallet-card" data-default={isDefault || undefined}>
                <header className="eqp-wallet-head">
                  <Avatar name={who} shape="soft" />
                  <div className="min-w-0 flex-1">
                    <b>{who}</b>
                    <small>{active.length === 0 ? "Nenhum seller na carteira" : active.length === 1 ? "1 seller na carteira" : `${active.length} sellers na carteira`}</small>
                  </div>
                  <span className="eqp-wallet-count cn-num" aria-hidden>{active.length}</span>
                </header>
                <label className="eqp-wallet-default">
                  <span>Recebe os sellers novos</span>
                  <Switch checked={isDefault} onCheckedChange={(checked) => setDefault(manager.user_id, checked)} aria-label={`${who} recebe os sellers novos`} />
                </label>
                {isDefault && <p className="eqp-wallet-note"><CheckCircle2 aria-hidden />Seller aprovado sem gerente escolhido entra nesta carteira.</p>}
                {active.length > 0 && (
                  <ul className="eqp-wallet">
                    {(expanded.has(manager.user_id) ? active : active.slice(0, WALLET_PREVIEW)).map((row) => (
                      <li key={row.id}>
                        <Avatar name={label(row.seller_user_id, sellers)} size="sm" shape="soft" />
                        <div className="min-w-0 flex-1">
                          <b>{label(row.seller_user_id, sellers)}</b>
                          <small><Clock aria-hidden />Desde {since(row.started_at)}</small>
                        </div>
                        <IconButton variant="outline" size="sm" className="eqp-wallet-out" label={`Tirar da carteira: ${label(row.seller_user_id, sellers)}`} onClick={() => void remove(row)}><UserMinus /></IconButton>
                      </li>
                    ))}
                  </ul>
                )}
                {active.length > WALLET_PREVIEW && (
                  <Button size="sm" variant="ghost" className="eqp-wallet-more" aria-expanded={expanded.has(manager.user_id)}
                    onClick={() => setExpanded((cur) => { const n = new Set(cur); if (n.has(manager.user_id)) n.delete(manager.user_id); else n.add(manager.user_id); return n; })}>
                    {expanded.has(manager.user_id) ? "Mostrar menos" : `Mostrar os ${active.length} sellers`}
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      </div>
      {reasonDialog}
      {sensitive.dialog}
    </Card>
  );
}
