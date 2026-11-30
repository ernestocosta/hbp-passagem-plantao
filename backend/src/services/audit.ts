import { prisma } from "../prisma";
import type { AuditAction } from "@prisma/client";

export interface AuditInput {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  userId?: string | null;
  ip?: string | string[] | null;
  userAgent?: string | string[] | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  diff?: any;
  message?: string | null;
  plantaoId?: string | null;
}

function toStr(v: string | string[] | null | undefined): string | null {
  if (v == null) return null;
  return Array.isArray(v) ? v[0] ?? null : v;
}

export async function writeAudit(input: AuditInput) {
  try {
    await prisma.auditLog.create({
      data: {
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        userId: input.userId ?? null,
        ip: toStr(input.ip),
        userAgent: toStr(input.userAgent),
        diff: input.diff ?? undefined,
        message: input.message ?? null,
        plantaoId: input.plantaoId ?? null,
      },
    });
  } catch {
    // auditoria nunca quebra a request
  }
}

/** Calcula o diff superficial entre dois objetos. */
export function buildDiff<T extends Record<string, unknown>>(before: T, after: T) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const diff: Record<string, { from: any; to: any }> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    const a = before[k];
    const b = after[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      diff[k] = { from: a ?? null, to: b ?? null };
    }
  }
  return diff;
}
