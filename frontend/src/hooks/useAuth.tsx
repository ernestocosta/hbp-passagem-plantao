import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { ABAS, type Aba } from "../lib/abas";

export type Role = "ADMIN" | "SUPERVISOR" | "OPERADOR";

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email?: string;
  role: Role;
  abas: Aba[];
  perfil?: { id: string; nome: string } | null;
  setores?: { id: string; codigo: string; nome: string }[];
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (...r: Role[]) => boolean;
  /** true se o usuário tem pelo menos uma das abas. */
  podeVer: (...abas: Aba[]) => boolean;
  /** Primeira tela que o usuário pode abrir (pra onde mandar quem cai numa aba sem acesso). */
  rotaInicial: string;
}

const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = sessionStorage.getItem("bp.token");
    if (!token) { setLoading(false); return; }
    api.get("/auth/me")
      .then((r) => setUser(r.data.user))
      .catch(() => sessionStorage.removeItem("bp.token"))
      .finally(() => setLoading(false));
  }, []);

  async function login(username: string, password: string) {
    const r = await api.post("/auth/login", { username, password });
    sessionStorage.setItem("bp.token", r.data.token);
    const me = await api.get("/auth/me");
    setUser(me.data.user);
  }

  async function logout() {
    try { await api.post("/auth/logout"); } catch { /* noop */ }
    sessionStorage.removeItem("bp.token");
    setUser(null);
  }

  function hasRole(...r: Role[]) {
    return !!user && r.includes(user.role);
  }

  function podeVer(...abas: Aba[]) {
    return !!user && abas.some((a) => user.abas?.includes(a));
  }

  // Passagem de Plantão continua sendo a tela inicial pra quem tem acesso a ela.
  const rotaInicial = podeVer("passagem")
    ? "/postos"
    : ABAS.find((a) => user?.abas?.includes(a.chave))?.rota ?? "/sem-acesso";

  return (
    <Ctx.Provider value={{ user, loading, login, logout, hasRole, podeVer, rotaInicial }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
