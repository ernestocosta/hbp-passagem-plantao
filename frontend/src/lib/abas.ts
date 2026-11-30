// Espelho do catálogo do backend (backend/src/acessos.ts). A chave é o que o
// /auth/me devolve em `abas`; `rota` é pra onde o menu leva.
export const ABAS = [
  { chave: "dashboard", nome: "Dashboard", rota: "/dashboard" },
  { chave: "passagem", nome: "Passagem de Plantão", rota: "/postos" },
  { chave: "admin_setores", nome: "Setores", rota: "/admin/setores" },
  { chave: "admin_auditoria", nome: "Auditoria", rota: "/admin/auditoria" },
  { chave: "admin_acessos", nome: "Acessos", rota: "/admin/acessos" },
] as const;

export type Aba = (typeof ABAS)[number]["chave"];
