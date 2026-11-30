import { buildApp } from "./app";
import { env } from "./env";
import { logger } from "./logger";
import { initOraclePool, closeOraclePool } from "./oracle/oraclePool";

async function main() {
  if (env.ORACLE_ENABLED) {
    try {
      await initOraclePool();
      logger.info("Oracle pool inicializado.");
    } catch (err) {
      logger.error({ err }, "Falha ao inicializar Oracle pool — seguindo sem Oracle.");
    }
  }

  const app = buildApp();
  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info(`API ouvindo em 0.0.0.0:${env.PORT}`);
  });

  const shutdown = async (sig: string) => {
    logger.info({ sig }, "Encerrando...");
    server.close();
    await closeOraclePool().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "Falha no boot");
  process.exit(1);
});
