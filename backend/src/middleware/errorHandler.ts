import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { logger } from "../logger";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      ok: false,
      message: "Dados inválidos.",
      issues: err.flatten(),
    });
  }
  const status = typeof err?.status === "number" ? err.status : 500;
  logger.error({ err, path: req.path }, "request error");
  return res.status(status).json({
    ok: false,
    message: err?.message ?? "Erro interno.",
  });
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
