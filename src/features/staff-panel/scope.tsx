import { createContext, useContext } from "react";

/**
 * Alcance da conta da equipe. Gerente trabalha só a carteira dele (sellers que o dono ligou a ele, desde o vínculo).
 * Funcionário trabalha todos os sellers da plataforma, cada coisa com a permissão que o dono marcou.
 * O servidor decide isso sozinho (`app_private.staff_reach`); aqui só mudam os textos.
 */
const PlatformScope = createContext(false);
export const PlatformScopeProvider = PlatformScope.Provider;
/** `true` quando a conta é de funcionário (vê a plataforma inteira). */
export const usePlatformScope = () => useContext(PlatformScope);
