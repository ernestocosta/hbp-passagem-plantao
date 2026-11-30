/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Oracle pool — carregado dinamicamente (oracledb é opcional).
 * Quando ORACLE_ENABLED=false, todas as funções retornam sem-op.
 */
import { env } from "../env";
import { logger } from "../logger";

let oracledb: any = null;
const POOL_ALIAS = "mv-pool";
let initialized = false;

async function loadOracledb() {
  if (oracledb) return oracledb;
  try {
    oracledb = await import("oracledb");
    // Módulo ESM pode empacotar o default diferente
    if (oracledb.default) oracledb = oracledb.default;
  } catch {
    logger.warn("oracledb não disponível — Oracle desabilitado.");
    oracledb = null;
  }
  return oracledb;
}

export async function initOraclePool() {
  if (initialized || !env.ORACLE_ENABLED) return;
  if (!env.ORACLE_USER || !env.ORACLE_PASSWORD || !env.ORACLE_CONNECT_STRING) {
    logger.warn("Oracle habilitado mas credenciais ausentes.");
    return;
  }
  const db = await loadOracledb();
  if (!db) return;
  try {
    db.initOracleClient();
  } catch (err) {
    logger.warn({ err }, "Instant Client não inicializado — tentando modo thin");
  }
  await db.createPool({
    poolAlias: POOL_ALIAS,
    user: env.ORACLE_USER,
    password: env.ORACLE_PASSWORD,
    connectString: env.ORACLE_CONNECT_STRING,
    poolMin: env.ORACLE_POOL_MIN,
    poolMax: env.ORACLE_POOL_MAX,
    poolTimeout: env.ORACLE_POOL_TIMEOUT,
  });
  db.outFormat = db.OUT_FORMAT_OBJECT;
  initialized = true;
}

export async function closeOraclePool() {
  if (!initialized || !oracledb) return;
  try {
    const pool = oracledb.getPool(POOL_ALIAS);
    await pool.close(10);
  } catch { /* noop */ }
  initialized = false;
}

export async function withOracle<T>(fn: (conn: any) => Promise<T>): Promise<T> {
  if (!initialized || !oracledb) throw new Error("Oracle pool não inicializado.");
  const conn = await oracledb.getConnection(POOL_ALIAS);
  try {
    return await fn(conn);
  } finally {
    try { await conn.close(); } catch { /* noop */ }
  }
}

export function isOracleEnabled() {
  return initialized;
}
