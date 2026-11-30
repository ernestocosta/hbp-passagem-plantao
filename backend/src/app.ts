import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import pinoHttp from "pino-http";
import { env } from "./env";
import { logger } from "./logger";
import { errorHandler } from "./middleware/errorHandler";
import { authRouter } from "./routes/auth.routes";
import { plantaoRouter } from "./routes/plantao.routes";
import { setorRouter } from "./routes/setor.routes";
import { userRouter } from "./routes/user.routes";
import { oracleRouter } from "./routes/oracle.routes";
import { dashboardRouter } from "./routes/dashboard.routes";
import { auditRouter } from "./routes/audit.routes";
import { adminRouter } from "./routes/admin.routes";

export function buildApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
        },
      },
    }),
  );

  const allowedOrigins = env.CORS_ORIGIN === "*"
    ? true
    : env.CORS_ORIGIN.split(",").map((o) => o.trim());

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(pinoHttp({ logger }));

  // Rate limit global
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "bp-passagem-plantao",
      ts: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/plantoes", plantaoRouter);
  app.use("/api/setores", setorRouter);
  app.use("/api/users", userRouter);
  app.use("/api/oracle", oracleRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/audit", auditRouter);
  app.use("/api/admin", adminRouter);

  app.use((_req, res) =>
    res.status(404).json({ ok: false, message: "Rota não encontrada." }),
  );
  app.use(errorHandler);

  return app;
}
