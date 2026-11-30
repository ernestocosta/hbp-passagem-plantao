/**
 * Autenticação MV/DBASGU
 * Valida usuário e senha contra DBASGU.USUARIOS no Oracle MV.
 *
 * Lógica: concatena CD_USUARIO + SENHA em maiúsculas, trunca/padeia em 30 chars
 * com "K", e chama DBASGU.CRIPTO_DESCRIPTO para comparar com o hash armazenado.
 * Referência: projeto Farmácia HBP (validarMV).
 *
 * Na mesma consulta já traz o tipo de prestador do usuário
 * (USUARIOS.CD_PRESTADOR → PRESTADOR.CD_TIP_PRESTA → TIP_PRESTA), que é o que
 * define o perfil automático no login (ex.: 4 = Enfermeiro, 14 = Técnico).
 * Usuário sem prestador (ex.: pessoal da TI) volta com cdTipPresta = null.
 */
import { withOracle, isOracleEnabled } from "../oracle/oraclePool";
import { logger } from "../logger";

export interface MvUser {
  cdUsuario: string;
  nome: string;
  email: string | null;
  cdPrestador: number | null;
  cdTipPresta: number | null;
  nmTipPresta: string | null;
}

export async function mvAuthenticate(
  cdUsuario: string,
  senha: string,
): Promise<MvUser | null> {
  if (!isOracleEnabled()) {
    logger.warn("mvAuthenticate chamado mas Oracle não está habilitado.");
    return null;
  }

  const safeUser = cdUsuario.replace(/[^a-zA-Z0-9._-]/g, "").toUpperCase();
  if (!safeUser) return null;

  const rawparam = (safeUser + senha.toUpperCase())
    .substring(0, 30)
    .padEnd(30, "K");

  try {
    return await withOracle(async (conn) => {
      const result = await conn.execute<{
        CD_USUARIO: string;
        NM_USUARIO: string;
        DS_EMAIL: string | null;
        CD_PRESTADOR: number | null;
        CD_TIP_PRESTA: number | null;
        NM_TIP_PRESTA: string | null;
        SENHA_VALIDA: number;
      }>(
        `SELECT
           U.CD_USUARIO,
           U.NM_USUARIO,
           U.DS_EMAIL,
           U.CD_PRESTADOR,
           TP.CD_TIP_PRESTA,
           TP.NM_TIP_PRESTA,
           CASE
             WHEN DBASGU.CRIPTO_DESCRIPTO(:rawparam, 'SMVCRIPTOS') = U.CD_SENHA
             THEN 1 ELSE 0
           END AS SENHA_VALIDA
         FROM DBASGU.USUARIOS U
         LEFT JOIN DBAMV.PRESTADOR PR  ON PR.CD_PRESTADOR  = U.CD_PRESTADOR
         LEFT JOIN DBAMV.TIP_PRESTA TP ON TP.CD_TIP_PRESTA = PR.CD_TIP_PRESTA
         WHERE U.CD_USUARIO = :cdusuario`,
        { rawparam, cdusuario: safeUser },
        { outFormat: 4002 },
      );

      if (!result.rows || result.rows.length === 0) return null;
      const row = result.rows[0];
      if (Number(row.SENHA_VALIDA) !== 1) return null;

      return {
        cdUsuario: row.CD_USUARIO,
        nome: row.NM_USUARIO,
        email: row.DS_EMAIL ?? null,
        cdPrestador: row.CD_PRESTADOR != null ? Number(row.CD_PRESTADOR) : null,
        cdTipPresta: row.CD_TIP_PRESTA != null ? Number(row.CD_TIP_PRESTA) : null,
        nmTipPresta: row.NM_TIP_PRESTA ?? null,
      };
    });
  } catch (err) {
    logger.error({ err }, "Erro na autenticação MV/DBASGU");
    return null;
  }
}
