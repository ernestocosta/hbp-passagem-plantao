import type { Role } from "@prisma/client";

/**
 * Catálogo fixo das abas do sistema. As chaves são gravadas em
 * Perfil.abas, User.abasExtras e User.abasBloqueadas.
 *
 * somenteAdmin: a aba nunca é liberada pra quem não é ADMIN, nem por perfil
 * nem por exceção — senão quem tem "Acessos" poderia se dar qualquer acesso.
 */
export const ABAS = [
  { chave: "dashboard", nome: "Dashboard", somenteAdmin: false },
  { chave: "passagem", nome: "Passagem de Plantão", somenteAdmin: false },
  { chave: "admin_setores", nome: "Setores", somenteAdmin: false },
  { chave: "admin_auditoria", nome: "Auditoria", somenteAdmin: false },
  { chave: "admin_acessos", nome: "Acessos", somenteAdmin: true },
] as const;

export type Aba = (typeof ABAS)[number]["chave"];

export const CHAVES_ABAS = ABAS.map((a) => a.chave) as [Aba, ...Aba[]];

const ABAS_CONFIGURAVEIS = new Set<string>(ABAS.filter((a) => !a.somenteAdmin).map((a) => a.chave));

/** (abas do perfil + extras) − bloqueadas. ADMIN recebe tudo. */
export function resolverAbas(user: {
  role: Role;
  perfil?: { abas: string[] } | null;
  abasExtras: string[];
  abasBloqueadas: string[];
}): Aba[] {
  if (user.role === "ADMIN") return [...CHAVES_ABAS];

  const bloqueadas = new Set(user.abasBloqueadas);
  const liberadas = new Set([...(user.perfil?.abas ?? []), ...user.abasExtras]);

  return CHAVES_ABAS.filter(
    (aba) => ABAS_CONFIGURAVEIS.has(aba) && liberadas.has(aba) && !bloqueadas.has(aba),
  );
}
