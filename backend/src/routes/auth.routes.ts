import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "../prisma";
import { mvAuthenticate } from "../mv/mvAuth";
import { signToken, requireAuth } from "../middleware/auth";
import { writeAudit } from "../services/audit";
import rateLimit from "express-rate-limit";
import { resolverAbas } from "../acessos";
import { resolverPerfilAutomatico } from "../services/perfilMv";

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "Muitas tentativas. Aguarde 1 minuto." },
});

const loginSchema = z.object({
  username: z.string().min(2).max(64).trim(),
  password: z.string().min(1).max(256),
});

authRouter.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const { username, password } = loginSchema.parse(req.body);
    const ip = req.ip;
    const ua = req.headers["user-agent"];

    // 1) Tenta autenticação MV/DBASGU (fonte primária)
    const mvUser = await mvAuthenticate(username, password);

    let user = await prisma.user.findUnique({
      where: { username: username.toUpperCase() },
    });

    if (mvUser) {
      // role: ADMIN continua sendo definido só aqui no sistema (Admin → Usuários).
      // O que vem do MV é o tipo de prestador, que define o PERFIL (abas) abaixo.
      user = await prisma.user.upsert({
        where: { username: mvUser.cdUsuario },
        update: {
          fullName: mvUser.nome,
          email: mvUser.email ?? undefined,
          source: "MV",
          cdTipPresta: mvUser.cdTipPresta,
          nmTipPresta: mvUser.nmTipPresta,
        },
        create: {
          username: mvUser.cdUsuario,
          fullName: mvUser.nome,
          email: mvUser.email,
          source: "MV",
          role: "OPERADOR",
          active: true,
          cdTipPresta: mvUser.cdTipPresta,
          nmTipPresta: mvUser.nmTipPresta,
        },
      });
    }
    // 2) Fallback: admin local (sem Oracle disponível)
    else if (user?.passwordHash) {
      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) {
        await writeAudit({
          action: "LOGIN_FAIL",
          entity: "Auth",
          ip,
          userAgent: ua,
          message: `username=${username}`,
        });
        return res.status(401).json({ ok: false, message: "Usuário ou senha inválidos." });
      }
    } else {
      await writeAudit({
        action: "LOGIN_FAIL",
        entity: "Auth",
        ip,
        userAgent: ua,
        message: `username=${username}`,
      });
      return res.status(401).json({ ok: false, message: "Usuário ou senha inválidos." });
    }

    if (!user || !user.active) {
      return res.status(403).json({ ok: false, message: "Usuário inativo." });
    }

    // Perfil automático pelo MV: recalcula a cada login pelo tipo de prestador
    // (4 = Enfermeiro, 14/31 = Técnico...). Se a função da pessoa mudar no MV,
    // o perfil acompanha no próximo login. Não mexe em ADMIN nem em quem o
    // admin fixou manualmente (perfilManual). Usuário LOCAL sem perfil recebe
    // o padrão, como antes.
    if (user.role !== "ADMIN") {
      const automatico = user.source === "MV" && !user.perfilManual;
      if (automatico || !user.perfilId) {
        const perfilId = automatico
          ? await resolverPerfilAutomatico(user.cdTipPresta)
          : (await prisma.perfil.findFirst({ where: { padrao: true }, select: { id: true } }))?.id ?? null;
        if (perfilId && perfilId !== user.perfilId) {
          const anterior = user.perfilId;
          user = await prisma.user.update({ where: { id: user.id }, data: { perfilId } });
          await writeAudit({
            action: "UPDATE",
            entity: "UserAcesso",
            entityId: user.id,
            userId: user.id,
            ip,
            userAgent: ua,
            diff: { perfilId: { from: anterior, to: perfilId } },
            message: `Perfil automático pelo MV (tipo prestador: ${user.cdTipPresta ?? "sem prestador"} ${user.nmTipPresta ?? ""})`.trim(),
          });
        }
      }
    }
    const perfil = user.perfilId
      ? await prisma.perfil.findUnique({ where: { id: user.perfilId }, select: { abas: true } })
      : null;

    const { token, tokenHash, expiresAt } = signToken({
      id: user.id,
      username: user.username,
      role: user.role,
      fullName: user.fullName,
    });

    await prisma.session.create({
      data: { userId: user.id, tokenHash, expiresAt, ip, userAgent: ua ?? null },
    });

    await writeAudit({
      action: "LOGIN",
      entity: "Auth",
      userId: user.id,
      ip,
      userAgent: ua,
    });

    return res.json({
      ok: true,
      token,
      expiresAt,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        abas: resolverAbas({ ...user, perfil }),
      },
    });
  } catch (e) {
    next(e);
  }
});

authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    const header = req.headers.authorization ?? "";
    const token = header.split(" ")[1] ?? "";
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await prisma.session.updateMany({
      where: { tokenHash },
      data: { revokedAt: new Date() },
    });
    await writeAudit({
      action: "LOGOUT",
      entity: "Auth",
      userId: req.user!.id,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });
    return res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: {
        setores: { include: { setor: true } },
        perfil: { select: { id: true, nome: true, abas: true } },
      },
    });
    if (!user) return res.status(404).json({ ok: false, message: "Usuário não encontrado." });
    return res.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        source: user.source,
        tipoPrestadorMv: user.nmTipPresta,
        perfilManual: user.perfilManual,
        perfil: user.perfil ? { id: user.perfil.id, nome: user.perfil.nome } : null,
        abas: resolverAbas(user),
        setores: user.setores.map((s) => ({
          id: s.setor.id,
          codigo: s.setor.codigo,
          nome: s.setor.nome,
        })),
      },
    });
  } catch (e) {
    next(e);
  }
});
