import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { env } from "../env";
import { prisma } from "../prisma";
import { HttpError } from "./errorHandler";
import type { Role } from "@prisma/client";
import { resolverAbas, type Aba } from "../acessos";

export interface AuthUser {
  id: string;
  username: string;
  role: Role;
  fullName: string;
}

export interface RequestUser extends AuthUser {
  abas: Aba[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: RequestUser;
    }
  }
}

export function signToken(payload: AuthUser): { token: string; tokenHash: string; expiresAt: Date } {
  const token = jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
  const decoded = jwt.decode(token) as { exp: number };
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  return { token, tokenHash, expiresAt: new Date(decoded.exp * 1000) };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) throw new HttpError(401, "Não autenticado.");

    let payload: AuthUser & { iat: number; exp: number };
    try {
      payload = jwt.verify(token, env.JWT_SECRET) as AuthUser & { iat: number; exp: number };
    } catch {
      throw new HttpError(401, "Token inválido ou expirado.");
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const session = await prisma.session.findUnique({ where: { tokenHash } });
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new HttpError(401, "Sessão revogada.");
    }
    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      include: { perfil: { select: { abas: true } } },
    });
    if (!user || !user.active) throw new HttpError(401, "Usuário inativo.");

    req.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      fullName: user.fullName,
      abas: resolverAbas(user),
    };
    next();
  } catch (e) {
    next(e);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, "Não autenticado."));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, "Acesso negado."));
    next();
  };
}

/**
 * Libera a rota pra quem tem pelo menos uma das abas. Protege a API de quem
 * chama direto, mesmo com a aba escondida no menu.
 */
export function requireAba(...abas: Aba[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, "Não autenticado."));
    if (!abas.some((a) => req.user!.abas.includes(a))) {
      return next(new HttpError(403, "Acesso negado."));
    }
    next();
  };
}
