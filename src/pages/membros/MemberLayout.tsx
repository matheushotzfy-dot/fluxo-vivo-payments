/**
 * Moldura da área do aluno: exige sessão, é sempre escura (marinho profundo, cartões azul-noite) e mostra as pílulas
 * do topo (menos no curso, que tem o próprio topo). O contexto do <Outlet> leva o usuário e o primeiro nome.
 */
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { Award, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMemberSkin } from "@/hooks/useMemberSkin";
import { BrandLogo } from "@/components/BrandLogo";
import { CnRoot, Icon, Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/kit";
import "@/components/member/member.css";

export type MemberOutletContext = { user: User; name: string };

/** O app trava o scroll do documento; a área do aluno libera enquanto está na tela. */
export function useMemberScroll() {
  useEffect(() => {
    document.documentElement.classList.add("mb-scroll");
    return () => document.documentElement.classList.remove("mb-scroll");
  }, []);
}

export default function MemberLayout() {
  useMemberSkin();
  useMemberScroll();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { navigate("/membros-area/login", { replace: true }); return; }
      setUser(session.user);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) { navigate("/membros-area/login", { replace: true }); return; }
      setUser(session.user);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  const profile = useQuery({
    queryKey: ["member-profile", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("full_name, nickname").eq("user_id", (user as User).id).maybeSingle();
      return data;
    },
  });

  const signOut = async () => {
    try { await supabase.auth.signOut(); } catch { /* sem rede: a sessão local já foi descartada */ }
    queryClient.clear();
    navigate("/membros-area/login", { replace: true });
  };

  if (loading || !user) {
    return (
      <CnRoot area="site" theme="dark" canvas className="mb mb-loading">
        <div className="mb-loader" role="status" aria-label="Carregando"><i /></div>
      </CnRoot>
    );
  }

  const isCourse = location.pathname.includes("/curso/");
  const full = profile.data?.full_name?.trim() || profile.data?.nickname?.trim() || "";
  const email = user.email ?? "";
  const first = (full.split(/\s+/)[0] || email.split("@")[0] || "aluno");
  const name = first.charAt(0).toUpperCase() + first.slice(1);
  const ctx: MemberOutletContext = { user, name };

  if (isCourse) {
    return <CnRoot area="site" theme="dark" canvas className="mb"><Outlet context={ctx} /></CnRoot>;
  }

  const onCerts = location.hash === "#certificados";
  return (
    <CnRoot area="site" theme="dark" canvas className="mb">
      <header className="mb-top">
        <Link to="/membros-area" className="mb-brand" aria-label="Área de membros, início">
          <BrandLogo size={40} />
          <span className="mb-brand-text"><b>Área de membros</b><small>Seus cursos e certificados</small></span>
        </Link>
        <nav aria-label="Principal" className="mb-nav">
          <Link to="/membros-area" className="mb-nav-item" aria-current={!onCerts && location.pathname === "/membros-area" ? "page" : undefined}>
            <Icon name="home" size={18} /> Meus cursos
          </Link>
          <Link to="/membros-area#certificados" className="mb-nav-item" aria-current={onCerts ? "page" : undefined}>
            <Award size={18} aria-hidden /> Certificados
          </Link>
        </nav>
        <Menu label="Minha conta" trigger={<button type="button" className="mb-avatar" aria-label="Minha conta">{name.charAt(0)}</button>}>
          <MenuLabel>
            <span className="mb-menu-name">{full || name}</span>
            <span className="mb-menu-mail">{email}</span>
          </MenuLabel>
          <MenuSeparator />
          <MenuItem icon={<LogOut aria-hidden />} onSelect={() => void signOut()}>Sair da conta</MenuItem>
        </Menu>
      </header>
      <main className="mb-page">
        <Outlet context={ctx} />
      </main>
    </CnRoot>
  );
}
