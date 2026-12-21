import { useProfile } from "@/hooks/useProfile";
import { useSubShowcase } from "@/features/sub/useSubShowcase";
import type { SubShowcase } from "@/features/sub/showcaseTypes";

export interface SubAccountInfo {
  /** Nome da empresa no menu (no site real, o nome do perfil enquanto a empresa não tem tabela própria). */
  name: string;
  /** Segunda linha: "Conta 004829" no vitrine; no real, o documento mascarado ou "Conta principal". */
  line: string;
  /** Número da conta, quando existe (só o vitrine tem, por enquanto). */
  account: string | null;
  agency: string | null;
  initials: string;
}

const initialsOf = (name: string) => name.replace(/\b(ltda|me|eireli|s\.?a\.?)\b/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "CP";

/** Empresa aberta no painel e a sua conta. O número da conta ainda não existe no banco: fora do vitrine não aparece. */
export function subAccountInfo(profile: { full_name?: string | null; document_number_masked?: string | null } | null, showcase: SubShowcase | null): SubAccountInfo {
  if (showcase) {
    const c = showcase.company;
    return { name: c.name, line: `Conta ${c.account}`, account: c.account, agency: c.agency, initials: initialsOf(c.name) };
  }
  const name = profile?.full_name?.trim() || "Sua empresa";
  const doc = profile?.document_number_masked?.trim();
  return { name, line: doc ? `Documento ${doc}` : "Conta principal", account: null, agency: null, initials: initialsOf(name) };
}

export function useSubAccount(): SubAccountInfo {
  const { profile } = useProfile();
  const showcase = useSubShowcase();
  return subAccountInfo(profile, showcase);
}

/** Contadores do menu (lotes, MED, webhooks). Sem dado real ainda: só o vitrine mostra. */
export function useShellCounts(): Partial<Record<"lotes" | "med" | "webhooks", number>> {
  const showcase = useSubShowcase();
  return showcase?.counts ?? {};
}
