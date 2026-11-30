import { prisma } from "../prisma";

/**
 * Perfil automático pelo MV.
 *
 * Procura o perfil que tem o tipo de prestador do usuário em `tiposMv`
 * (configurado em Admin → Acessos). Se nenhum perfil tiver esse tipo — ou o
 * usuário nem tiver prestador no MV — cai no perfil marcado como padrão.
 */
export async function resolverPerfilAutomatico(cdTipPresta: number | null): Promise<string | null> {
  if (cdTipPresta != null) {
    const perfil = await prisma.perfil.findFirst({
      where: { tiposMv: { has: cdTipPresta } },
      select: { id: true },
    });
    if (perfil) return perfil.id;
  }
  const padrao = await prisma.perfil.findFirst({ where: { padrao: true }, select: { id: true } });
  return padrao?.id ?? null;
}
