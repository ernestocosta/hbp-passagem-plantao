import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { writeAudit } from "../services/audit";

export const userRouter = Router();
userRouter.use(requireAuth, requireRole("ADMIN"));

userRouter.get("/", async (_req, res, next) => {
  try {
    const items = await prisma.user.findMany({
      include: { setores: { include: { setor: true } } },
      orderBy: { username: "asc" },
    });
    res.json({
      ok: true,
      items: items.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        source: u.source,
        active: u.active,
        setores: u.setores.map((s) => ({ id: s.setor.id, codigo: s.setor.codigo, nome: s.setor.nome })),
      })),
    });
  } catch (e) { next(e); }
});

const upsertSchema = z.object({
  username: z.string().min(2).max(64),
  fullName: z.string().min(1).max(120),
  email: z.string().email().optional().nullable(),
  role: z.enum(["ADMIN", "SUPERVISOR", "OPERADOR"]),
  active: z.boolean().optional().default(true),
  password: z.string().min(8).max(128).optional(), // apenas LOCAL
  setores: z.array(z.string().uuid()).default([]),
});

userRouter.post("/", async (req, res, next) => {
  try {
    const data = upsertSchema.parse(req.body);
    const passwordHash = data.password ? await bcrypt.hash(data.password, 12) : null;
    const created = await prisma.user.create({
      data: {
        username: data.username,
        fullName: data.fullName,
        email: data.email ?? null,
        role: data.role,
        active: data.active,
        source: "LOCAL",
        passwordHash,
        setores: { create: data.setores.map((setorId) => ({ setorId })) },
      },
    });
    await writeAudit({ action: "CREATE", entity: "User", entityId: created.id, userId: req.user!.id, ip: req.ip });
    res.status(201).json({ ok: true, id: created.id });
  } catch (e) { next(e); }
});

userRouter.put("/:id", async (req, res, next) => {
  try {
    const data = upsertSchema.partial().parse(req.body);
    const passwordHash = data.password ? await bcrypt.hash(data.password, 12) : undefined;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: req.params.id },
        data: {
          username: data.username,
          fullName: data.fullName,
          email: data.email,
          role: data.role,
          active: data.active,
          passwordHash,
        },
      });
      if (data.setores) {
        await tx.setorOnUser.deleteMany({ where: { userId: req.params.id } });
        await tx.setorOnUser.createMany({
          data: data.setores.map((setorId) => ({ userId: req.params.id, setorId })),
          skipDuplicates: true,
        });
      }
    });
    await writeAudit({ action: "UPDATE", entity: "User", entityId: req.params.id, userId: req.user!.id, ip: req.ip });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
