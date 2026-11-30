import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  CORS_ORIGIN: z.string().default("*"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET deve ter pelo menos 32 caracteres"),
  JWT_EXPIRES_IN: z.string().default("8h"),

  ADMIN_USERNAME: z.string().default("admin"),
  ADMIN_PASSWORD: z.string().default("admin@123"),
  ADMIN_NAME: z.string().default("Administrador HBP"),
  ADMIN_EMAIL: z.string().default("admin@exemplo.local"),

  // Oracle/MV — obrigatório para login DBASGU
  ORACLE_ENABLED: z.coerce.boolean().default(false),
  ORACLE_USER: z.string().optional(),
  ORACLE_PASSWORD: z.string().optional(),
  ORACLE_CONNECT_STRING: z.string().optional(),
  ORACLE_POOL_MIN: z.coerce.number().default(2),
  ORACLE_POOL_MAX: z.coerce.number().default(10),
  ORACLE_POOL_TIMEOUT: z.coerce.number().default(60),
  // MOT_ALT.TP_MOT_ALTA que indica óbito (contagem de óbitos do Dashboard).
  // Conferir no HBP: SELECT DISTINCT TP_MOT_ALTA, DS_MOT_ALT FROM DBAMV.MOT_ALT
  MV_TP_MOT_ALTA_OBITO: z.string().trim().min(1).default("O"),
});

export const env = schema.parse(process.env);
