import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { writeAudit, buildDiff } from "../services/audit";
import { HttpError } from "../middleware/errorHandler";
import { ABAS, CHAVES_ABAS, resolverAbas } from "../acessos";
import { resolverPerfilAutomatico } from "../services/perfilMv";

// Admin → Acessos: perfis (abas padrão) e exceções por usuário.
// Só ADMIN — quem mexe em acesso não pode ser alguém que se dá acesso.
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));

// Abas "somenteAdmin" nunca são gravadas: o ADMIN já tem tudo e pra mais
// ninguém elas valem (ver resolverAbas). Chave que não existe mais no
// catálogo (ex.: "consulta", removida) é descartada em vez de dar 400 —
// perfis antigos ainda podem ter ela gravada.
const abasSchema = z
  .array(z.string())
  .transform((abas) =>
    [...new Set(abas)].filter((a) => ABAS.some((x) => x.chave === a && !x.somenteAdmin)) as (typeof CHAVES_ABAS)[number][],
  );

adminRouter.get("/abas", (_req, res) => {
  res.json({ ok: true, items: ABAS });
});

// ───────────────────────── Perfis ─────────────────────────

adminRouter.get("/perfis", async (_req, res, next) => {
  try {
    const items = await prisma.perfil.findMany({
      include: { _count: { select: { users: true } } },
      orderBy: { nome: "asc" },
    });
    res.json({
      ok: true,
      items: items.map(({ _count, ...p }) => ({ ...p, usuarios: _count.users })),
    });
  } catch (e) { next(e); }
});

// tiposMv: CD_TIP_PRESTA do MV (DBAMV.TIP_PRESTA) que caem neste perfil no login.
const tiposMvSchema = z
  .array(z.number().int().positive())
  .max(50)
  .transform((t) => [...new Set(t)].sort((a, b) => a - b));

const perfilSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  abas: abasSchema.default([]),
  padrao: z.boolean().optional().default(false),
  tiposMv: tiposMvSchema.default([]),
});

// Um tipo MV só pode apontar pra um perfil, senão o login não sabe qual usar.
async function validarTiposMv(tiposMv: number[], ignorarPerfilId?: string) {
  if (tiposMv.length === 0) return;
  const conflito = await prisma.perfil.findFirst({
    where: { tiposMv: { hasSome: tiposMv }, ...(ignorarPerfilId ? { NOT: { id: ignorarPerfilId } } : {}) },
    select: { nome: true, tiposMv: true },
  });
  if (conflito) {
    const repetidos = conflito.tiposMv.filter((t) => tiposMv.includes(t)).join(", ");
    throw new HttpError(400, `Tipo MV ${repetidos} já está no perfil "${conflito.nome}".`);
  }
}

adminRouter.post("/perfis", async (req, res, next) => {
  try {
    const data = perfilSchema.parse(req.body);
    await validarTiposMv(data.tiposMv);
    const created = await prisma.$transaction(async (tx) => {
      if (data.padrao) await tx.perfil.updateMany({ data: { padrao: false } });
      return tx.perfil.create({
        data: { nome: data.nome!, abas: data.abas, padrao: data.padrao, tiposMv: data.tiposMv },
      });
    });
    await writeAudit({
      action: "CREATE", entity: "Perfil", entityId: created.id, userId: req.user!.id, ip: req.ip,
      diff: { nome: created.nome, abas: created.abas, padrao: created.padrao, tiposMv: created.tiposMv },
    });
    res.status(201).json({ ok: true, item: created });
  } catch (e) { next(e); }
});

adminRouter.put("/perfis/:id", async (req, res, next) => {
  try {
    const data = perfilSchema.partial().parse(req.body);
    const before = await prisma.perfil.findUnique({ where: { id: req.params.id } });
    if (!before) throw new HttpError(404, "Perfil não encontrado.");
    // Sempre precisa existir um perfil padrão pro primeiro login do MV.
    if (before.padrao && data.padrao === false) {
      throw new HttpError(400, "Escolha outro perfil como padrão antes de desmarcar este.");
    }
    if (data.tiposMv) await validarTiposMv(data.tiposMv, before.id);
    const updated = await prisma.$transaction(async (tx) => {
      if (data.padrao) await tx.perfil.updateMany({ where: { NOT: { id: before.id } }, data: { padrao: false } });
      return tx.perfil.update({ where: { id: before.id }, data });
    });
    await writeAudit({
      action: "UPDATE", entity: "Perfil", entityId: updated.id, userId: req.user!.id, ip: req.ip,
      diff: buildDiff(
        { nome: before.nome, abas: before.abas, padrao: before.padrao, tiposMv: before.tiposMv },
        { nome: updated.nome, abas: updated.abas, padrao: updated.padrao, tiposMv: updated.tiposMv },
      ),
    });
    res.json({ ok: true, item: updated });
  } catch (e) { next(e); }
});

adminRouter.delete("/perfis/:id", async (req, res, next) => {
  try {
    const perfil = await prisma.perfil.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { users: true } } },
    });
    if (!perfil) throw new HttpError(404, "Perfil não encontrado.");
    if (perfil.padrao) throw new HttpError(400, "O perfil padrão não pode ser excluído.");
    if (perfil._count.users > 0) {
      throw new HttpError(400, `Perfil em uso por ${perfil._count.users} usuário(s). Troque o perfil deles antes.`);
    }
    await prisma.perfil.delete({ where: { id: perfil.id } });
    await writeAudit({
      action: "DELETE", entity: "Perfil", entityId: perfil.id, userId: req.user!.id, ip: req.ip,
      message: perfil.nome,
    });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ───────────────────────── Usuários ─────────────────────────

adminRouter.get("/usuarios", async (req, res, next) => {
  try {
    const { q } = z.object({ q: z.string().trim().max(120).optional() }).parse(req.query);
    const items = await prisma.user.findMany({
      where: q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { username: { contains: q, mode: "insensitive" } },
            ],
          }
        : {},
      include: { perfil: { select: { id: true, nome: true, abas: true } } },
      orderBy: { fullName: "asc" },
      take: 100,
    });
    res.json({
      ok: true,
      items: items.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        role: u.role,
        source: u.source,
        active: u.active,
        cdTipPresta: u.cdTipPresta,
        nmTipPresta: u.nmTipPresta,
        perfilManual: u.perfilManual,
        perfil: u.perfil,
        abasExtras: u.abasExtras,
        abasBloqueadas: u.abasBloqueadas,
        abas: resolverAbas(u),
      })),
    });
  } catch (e) { next(e); }
});

const usuarioAcessoSchema = z.object({
  perfilId: z.string().uuid().nullable().optional(),
  // true = perfil volta a ser calculado pelo MV a cada login;
  // false = admin fixa o perfilId escolhido e o login não mexe mais.
  perfilAutomatico: z.boolean().optional(),
  abasExtras: abasSchema.optional(),
  abasBloqueadas: abasSchema.optional(),
  active: z.boolean().optional(),
});

adminRouter.put("/usuarios/:id", async (req, res, next) => {
  try {
    const data = usuarioAcessoSchema.parse(req.body);
    const before = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!before) throw new HttpError(404, "Usuário não encontrado.");
    if (before.id === req.user!.id && data.active === false) {
      throw new HttpError(400, "Você não pode inativar o próprio usuário.");
    }

    // Uma aba não fica liberada e bloqueada ao mesmo tempo: o bloqueio vence.
    const abasBloqueadas = data.abasBloqueadas ?? before.abasBloqueadas;
    const abasExtras = (data.abasExtras ?? before.abasExtras).filter((a) => !abasBloqueadas.includes(a));

    let perfilId = data.perfilId;
    let perfilManual = before.perfilManual;
    if (data.perfilAutomatico === true && before.source === "MV") {
      perfilManual = false;
      perfilId = await resolverPerfilAutomatico(before.cdTipPresta);
    } else if (data.perfilAutomatico === false) {
      perfilManual = true;
    } else if (data.perfilId !== undefined && data.perfilId !== before.perfilId) {
      perfilManual = true; // trocou o perfil na mão: o login para de recalcular
    }

    const updated = await prisma.user.update({
      where: { id: before.id },
      data: { perfilId, perfilManual, abasExtras, abasBloqueadas, active: data.active },
      include: { perfil: { select: { id: true, nome: true, abas: true } } },
    });

    await writeAudit({
      action: "UPDATE", entity: "UserAcesso", entityId: updated.id, userId: req.user!.id, ip: req.ip,
      diff: buildDiff(
        { perfilId: before.perfilId, perfilManual: before.perfilManual, abasExtras: before.abasExtras, abasBloqueadas: before.abasBloqueadas, active: before.active },
        { perfilId: updated.perfilId, perfilManual: updated.perfilManual, abasExtras: updated.abasExtras, abasBloqueadas: updated.abasBloqueadas, active: updated.active },
      ),
    });
    res.json({ ok: true, abas: resolverAbas(updated) });
  } catch (e) { next(e); }
});
