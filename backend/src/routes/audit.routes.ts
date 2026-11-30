import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireAba } from "../middleware/auth";

export const auditRouter = Router();
auditRouter.use(requireAuth, requireAba("admin_auditoria"));

auditRouter.get("/", async (req, res, next) => {
  try {
    const q = z
      .object({
        entity: z.string().optional(),
        entityId: z.string().optional(),
        userId: z.string().optional(),
        plantaoId: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(200).default(50),
      })
      .parse(req.query);

    const where = {
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.plantaoId ? { plantaoId: q.plantaoId } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { username: true, fullName: true } } },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);

    res.json({ ok: true, total, page: q.page, pageSize: q.pageSize, items });
  } catch (e) { next(e); }
});
