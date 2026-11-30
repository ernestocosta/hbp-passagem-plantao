import { withOracle } from "./oraclePool";
import { env } from "../env";

// Lista os pacientes atualmente internados numa unidade de internação do MV
// (LEITO.CD_UNID_INT). Substitui a busca manual por atendimento na tela de
// "Nova passagem": ao entrar na ala, já aparece quem está internado nela,
// igual à tela "Internação" do MVPEP.
//
// "Internado agora" = SN_INTERNADO = 'S' AND DT_ALTA IS NULL (confirmado
// contra um atendimento real em produção antes de travar essa regra aqui).
export async function fetchInternadosPorUnidade(cdUnidInt: number) {
  const sql = `
    SELECT
      a.cd_atendimento  AS "atendimento",
      p.nm_paciente     AS "paciente",
      TO_CHAR(p.dt_nascimento, 'YYYY-MM-DD') AS "dt_nascimento",
      TRUNC(MONTHS_BETWEEN(SYSDATE, p.dt_nascimento) / 12) AS "idade",
      c.nm_convenio     AS "convenio",
      l.ds_leito        AS "leito",
      TO_CHAR(a.dt_atendimento, 'YYYY-MM-DD') AS "dt_admissao"
    FROM atendime a
    JOIN paciente p ON p.cd_paciente = a.cd_paciente
    JOIN leito l    ON l.cd_leito = a.cd_leito
    LEFT JOIN convenio c ON c.cd_convenio = a.cd_convenio
    WHERE l.cd_unid_int = :cdUnidInt
      AND a.sn_internado = 'S'
      AND a.dt_alta IS NULL
    ORDER BY l.ds_leito
  `;

  return withOracle(async (conn) => {
    const result = await conn.execute<Record<string, unknown>>(sql, { cdUnidInt });
    return result.rows ?? [];
  });
}

// Contagem de internados agora de VÁRIAS unidades numa consulta só
// (GROUP BY). A tela de alas usava 1 consulta por ala só pra mostrar o
// número — com 25 alas eram 25 idas ao Oracle a cada abertura da tela.
// Mesma regra de "internado agora" da função acima.
export async function fetchContagemInternadosPorUnidades(cdsUnidInt: number[]): Promise<Map<number, number>> {
  const unicos = [...new Set(cdsUnidInt.filter((n) => Number.isInteger(n) && n > 0))];
  if (unicos.length === 0) return new Map();

  const binds: Record<string, number> = {};
  const placeholders = unicos.map((cd, i) => {
    binds[`u${i}`] = cd;
    return `:u${i}`;
  });

  const sql = `
    SELECT l.cd_unid_int AS "cdUnidInt", COUNT(*) AS "total"
    FROM atendime a
    JOIN leito l ON l.cd_leito = a.cd_leito
    WHERE l.cd_unid_int IN (${placeholders.join(", ")})
      AND a.sn_internado = 'S'
      AND a.dt_alta IS NULL
    GROUP BY l.cd_unid_int
  `;

  return withOracle(async (conn) => {
    const result = await conn.execute<{ cdUnidInt: number; total: number }>(sql, binds);
    const mapa = new Map<number, number>(unicos.map((cd) => [cd, 0]));
    for (const r of result.rows ?? []) mapa.set(Number(r.cdUnidInt), Number(r.total));
    return mapa;
  });
}

// Óbitos por unidade no período e, dentro dele, só os do turno — numa
// consulta só. Óbito = alta (ATENDIME.DT_ALTA) com motivo cujo
// MOT_ALT.TP_MOT_ALTA é o código de óbito (env MV_TP_MOT_ALTA_OBITO, padrão
// 'O'). A unidade vem do último leito do atendimento (ATENDIME.CD_LEITO
// continua preenchido após a alta).
//
// No MV a data da alta fica em DT_ALTA e a hora em HR_ALTA, então o
// instante da alta é montado juntando as duas. As janelas chegam como texto
// 'YYYY-MM-DD HH24:MI' no horário local do hospital e viram DATE no Oracle,
// sem passar pelo fuso do container.
//
// O turno pode cobrir vários dias: a janela delimita o intervalo e
// horaIni/horaFim filtram a hora da alta (horaIni > horaFim = vira a noite,
// ex.: 19 → 7).
export type JanelaMv = { inicio: string; fim: string };
export type JanelaTurnoMv = JanelaMv & { horaIni: number; horaFim: number };
export async function fetchObitosPorUnidades(
  cdsUnidInt: number[],
  periodo: JanelaMv,
  turno: JanelaTurnoMv
): Promise<Map<number, { periodo: number; turno: number }>> {
  const unicos = [...new Set(cdsUnidInt.filter((n) => Number.isInteger(n) && n > 0))];
  if (unicos.length === 0) return new Map();

  const binds: Record<string, number | string> = {
    tpObito: env.MV_TP_MOT_ALTA_OBITO,
    perIni: periodo.inicio, perFim: periodo.fim,
    turnoIni: turno.inicio, turnoFim: turno.fim,
    hIni: turno.horaIni, hFim: turno.horaFim,
  };
  const placeholders = unicos.map((cd, i) => {
    binds[`u${i}`] = cd;
    return `:u${i}`;
  });

  const fmt = "'YYYY-MM-DD HH24:MI'";
  const sql = `
    SELECT cd_unid_int AS "cdUnidInt",
           SUM(CASE WHEN momento >= TO_DATE(:perIni, ${fmt}) AND momento < TO_DATE(:perFim, ${fmt}) THEN 1 ELSE 0 END) AS "periodo",
           SUM(CASE WHEN momento >= TO_DATE(:turnoIni, ${fmt}) AND momento < TO_DATE(:turnoFim, ${fmt})
                     AND ((:hIni < :hFim AND hora >= :hIni AND hora < :hFim)
                       OR (:hIni > :hFim AND (hora >= :hIni OR hora < :hFim)))
                    THEN 1 ELSE 0 END) AS "turno"
    FROM (
      SELECT cd_unid_int, momento, TO_NUMBER(TO_CHAR(momento, 'HH24')) AS hora
      FROM (
        SELECT l.cd_unid_int,
               TO_DATE(TO_CHAR(a.dt_alta, 'YYYY-MM-DD') || ' ' || TO_CHAR(NVL(a.hr_alta, a.dt_alta), 'HH24:MI'), ${fmt}) AS momento
        FROM atendime a
        JOIN leito l   ON l.cd_leito = a.cd_leito
        JOIN mot_alt m ON m.cd_mot_alt = a.cd_mot_alt
        WHERE l.cd_unid_int IN (${placeholders.join(", ")})
          AND m.tp_mot_alta = :tpObito
          AND a.dt_alta >= TRUNC(LEAST(TO_DATE(:perIni, ${fmt}), TO_DATE(:turnoIni, ${fmt})))
          AND a.dt_alta <  GREATEST(TO_DATE(:perFim, ${fmt}), TO_DATE(:turnoFim, ${fmt}))
      )
    )
    GROUP BY cd_unid_int
  `;

  return withOracle(async (conn) => {
    const result = await conn.execute<{ cdUnidInt: number; periodo: number; turno: number }>(sql, binds);
    const mapa = new Map(unicos.map((cd) => [cd, { periodo: 0, turno: 0 }]));
    for (const r of result.rows ?? []) mapa.set(Number(r.cdUnidInt), { periodo: Number(r.periodo), turno: Number(r.turno) });
    return mapa;
  });
}

// Prontuário = PACIENTE.CD_PACIENTE (é o número que o MV/PEP mostra como
// prontuário). Antes vinha de um LEFT JOIN em idce.pacientes casando nome +
// data de nascimento, o que falhava de dois jeitos: paciente recém-admitido
// ou com nome escrito diferente ficava sem prontuário (null), e homônimo /
// cadastro duplicado trazia o prontuário de OUTRO paciente (FETCH FIRST 1
// pegava qualquer um). Vem como texto pra manter o mesmo tipo de antes.
export async function fetchAtendimentoMV(atendimento: string) {
  if (!/^\d+$/.test(atendimento)) {
    throw new Error("Atendimento deve conter apenas números.");
  }

  const sql = `
    SELECT
      a.cd_atendimento  AS "atendimento",
      a.cd_cid          AS "cd_cid",
      p.cd_paciente     AS "cd_paciente",
      p.nm_paciente     AS "paciente",
      TO_CHAR(p.dt_nascimento, 'YYYY-MM-DD') AS "dt_nascimento",
      TRUNC(MONTHS_BETWEEN(SYSDATE, p.dt_nascimento) / 12) AS "idade",
      c.nm_convenio     AS "convenio",
      l.ds_leito        AS "leito",
      TO_CHAR(p.cd_paciente) AS "prontuario"
    FROM atendime a
    JOIN paciente p ON p.cd_paciente = a.cd_paciente
    LEFT JOIN convenio c ON c.cd_convenio = a.cd_convenio
    LEFT JOIN leito l ON l.cd_leito = a.cd_leito
    WHERE a.cd_atendimento = :atendimento
    FETCH FIRST 1 ROWS ONLY
  `;

  return withOracle(async (conn) => {
    const result = await conn.execute<Record<string, unknown>>(sql, { atendimento });
    const row = (result.rows && result.rows[0]) ?? null;
    if (!row) return null;

    // Busca data de admissão
    try {
      const sqlAdm = `SELECT TO_CHAR(dt_atendimento, 'YYYY-MM-DD') AS "dt_admissao" FROM atendime WHERE cd_atendimento = :atendimento FETCH FIRST 1 ROWS ONLY`;
      const admResult = await conn.execute<Record<string, unknown>>(sqlAdm, { atendimento });
      const admRow = admResult.rows && admResult.rows[0];
      row["dt_admissao"] = admRow ? admRow["dt_admissao"] ?? null : null;
    } catch (e: any) {
      console.error("[mvService] erro dt_admissao:", e.message);
      row["dt_admissao"] = null;
    }

    // Busca médico com log para debug
    try {
      const sqlMed = `
        SELECT
          COALESCE(
            pr1.nm_prestador,
            pr2.nm_prestador,
            pr3.nm_prestador
          ) AS "medico"
        FROM atendime a
        LEFT JOIN prestador pr1 ON pr1.cd_prestador = a.cd_prestador
        LEFT JOIN prestador pr2 ON pr2.cd_prestador = a.cd_prestador_em_atendimento
        LEFT JOIN prestador pr3 ON pr3.cd_prestador = a.cd_prestador_indicacao
        WHERE a.cd_atendimento = :atendimento
        FETCH FIRST 1 ROWS ONLY
      `;
      const medResult = await conn.execute<Record<string, unknown>>(sqlMed, { atendimento });
      console.log("[mvService] medResult rows:", JSON.stringify(medResult.rows));
      const medRow = medResult.rows && medResult.rows[0];
      row["medico"] = medRow ? medRow["medico"] ?? null : null;
      console.log("[mvService] medico final:", row["medico"]);
    } catch (e: any) {
      console.error("[mvService] erro medico:", e.message);
      row["medico"] = null;
    }

    // HD (hipótese diagnóstica) — vem do CID já lançado no atendimento
    // (ATENDIME.CD_CID), com a descrição buscada na tabela CID. É só uma
    // sugestão pra agilizar: a enfermagem confirma/edita no formulário.
    try {
      if (row["cd_cid"]) {
        // Compara sem pontuação: o CID no atendimento às vezes vem sem o
        // ponto (ex: "I214") enquanto a tabela CID guarda com ponto
        // (ex: "I21.4") — ou vice-versa. Normaliza dos dois lados pra não
        // depender de qual formato cada tabela usa.
        const sqlCid = `
          SELECT ds_cid AS "ds_cid"
          FROM cid
          WHERE REPLACE(cd_cid, '.', '') = REPLACE(:cd_cid, '.', '')
          FETCH FIRST 1 ROWS ONLY
        `;
        const cidResult = await conn.execute<Record<string, unknown>>(sqlCid, { cd_cid: row["cd_cid"] });
        const cidRow = cidResult.rows && cidResult.rows[0];
        const dsCid = cidRow ? cidRow["ds_cid"] : null;
        row["hd"] = dsCid ? `${row["cd_cid"]} - ${dsCid}` : String(row["cd_cid"]);
      } else {
        row["hd"] = null;
      }
    } catch (e: any) {
      console.error("[mvService] erro hd/cid:", e.message);
      row["hd"] = null;
    }

    // Alergia — cadastro do paciente na view idce.ck_vw_alergias. Não achar
    // nenhuma linha é o caso normal (paciente sem alergia conhecida), não
    // um erro — só marca alergia = false nesse caso.
    try {
      const sqlAlergia = `
        SELECT ds_substancia AS "ds_substancia", ds_aviso AS "ds_aviso"
        FROM idce.ck_vw_alergias
        WHERE cd_paciente = :cd_paciente
      `;
      const alergiaResult = await conn.execute<Record<string, unknown>>(sqlAlergia, {
        cd_paciente: row["cd_paciente"],
      });
      const alergiaRows = alergiaResult.rows ?? [];
      if (alergiaRows.length > 0) {
        row["alergia"] = true;
        row["alergiaDesc"] = alergiaRows
          .map((r) => [r["ds_substancia"], r["ds_aviso"]].filter(Boolean).join(" — "))
          .filter(Boolean)
          .join("; ");
      } else {
        row["alergia"] = false;
        row["alergiaDesc"] = null;
      }
    } catch (e: any) {
      console.error("[mvService] erro alergia:", e.message);
      row["alergia"] = null;
      row["alergiaDesc"] = null;
    }

    // Exames — pedidos do atendimento na view idce.rs_vw_pedido_exame_cd.
    // "Concluído" = DT_LAUDADO preenchido; "pendente" = DT_LAUDADO nulo.
    // SN_PENDENTE NÃO é usado aqui — na prática ele não reflete de forma
    // confiável se o exame já tem resultado (visto em teste real: exame com
    // DT_LAUDADO nulo e SN_PENDENTE = 'N' ao mesmo tempo).
    try {
      const sqlExames = `
        SELECT
          nm_exame_unidade AS "nm_exame_unidade",
          dt_pedido        AS "dt_pedido",
          dt_laudado       AS "dt_laudado"
        FROM idce.rs_vw_pedido_exame_cd
        WHERE cd_atendimento_his = :atendimento
        ORDER BY dt_pedido DESC
      `;
      const examesResult = await conn.execute<Record<string, unknown>>(sqlExames, { atendimento });
      const examesRows = examesResult.rows ?? [];
      const concluidos = examesRows.filter((r) => r["dt_laudado"]).map((r) => String(r["nm_exame_unidade"]));
      const pendentes = examesRows.filter((r) => !r["dt_laudado"]).map((r) => String(r["nm_exame_unidade"]));
      row["examesConcluidos"] = concluidos.length ? concluidos.join(", ") : null;
      row["examesPendentes"] = pendentes.length ? pendentes.join(", ") : null;
    } catch (e: any) {
      console.error("[mvService] erro exames:", e.message);
      row["examesConcluidos"] = null;
      row["examesPendentes"] = null;
    }

    return row;
  });
}

// ---------------------------------------------------------------------
// SBAR de enfermagem — sugestões pra aba "Pele, dieta e dispositivos" e
// "Segurança e protocolos"
// ---------------------------------------------------------------------
//
// Investigação no Oracle (ago/2026): o hospital NÃO usa cadastro estruturado
// de dispositivo (DBAMV.PW_DISPOSITIVO está vazia) nem um SAE estruturado
// por sistema (o módulo SAE_* do MV é só a anamnese de admissão, feita uma
// vez por internação, sem perguntas de pele/dieta/diurese/dispositivo/risco).
//
// A fonte real é o documento clínico NM_DOCUMENTO='SBAR', preenchido em
// texto livre pela enfermagem (~1x/dia por atendimento, não a cada troca de
// plantão). Ele tem os campos relevantes abaixo, identificados pelo código
// estável CD_CAMPO_PAI (usar o código, não o nome — DS_CAMPO_PAI vem com "?"
// no lugar de acento por causa de charset, então LIKE por nome é frágil):
//   124660 = Dieta
//   124664 = condições de pele
//   124666 = Eliminações (diurese + evacuação juntos, texto livre)
//   124676 = Dispositivos (ex: "AVP/MSD(24/08/2026)", "CDL/VJD + SVD")
//   124715 = Riscos (ex: "QUEDA/ FLEBITE/ INFECÇÃO", separado por / , //)
//   124649 = NEWS (escore numérico, ex: "1.0", "3")
//
// Tudo isso (exceto NEWS, que é numérico) é TEXTO LIVRE. O parsing abaixo é
// heurístico por palavra-chave — serve só como SUGESTÃO pré-preenchida no
// formulário, com o texto original visível, pra enfermagem confirmar ou
// corrigir. Nunca gravar direto sem revisão humana.
export interface SbarEnfermagemSugestao {
  cdDocumentoClinico: number;
  dhDocumento: string | null;
  dietaTexto: string | null;
  peleTexto: string | null;
  peleStatusSugerido: "INTEGRA" | "NAO_INTEGRA" | null;
  peleLppSugerida: boolean;
  eliminacoesTexto: string | null;
  diureseSugerida: "PRESENTE" | "AUSENTE" | null;
  evacuacaoSugerida: boolean | null;
  dispositivosTexto: string | null;
  dispAvpSugerido: boolean;
  dispCvcSugerido: boolean;
  dispSngSugerido: boolean;
  dispSneSugerido: boolean;
  dispDrenoSugerido: boolean;
  dispSvdSugerido: boolean;
  riscosTexto: string | null;
  riscoQuedaSugerido: boolean;
  riscoFlebiteSugerido: boolean;
  riscoBroncoSugerido: boolean;
  riscoLppSugerido: boolean;
  protTevSugerido: boolean;
  newsTexto: string | null;
  protNewsSugerido: boolean;
}

function parsePeleStatus(texto: string | null): "INTEGRA" | "NAO_INTEGRA" | null {
  if (!texto) return null;
  const t = texto.toUpperCase();
  // "INTEGRA P/ LPP" e variações aparecem com frequência — nesse caso a
  // pele em si está íntegra, só existe uma LPP já conhecida sendo cuidada.
  if (t.includes("INTEGRA")) return "INTEGRA";
  return "NAO_INTEGRA";
}

function parsePeleLpp(texto: string | null): boolean {
  if (!texto) return false;
  const t = texto.toUpperCase();
  return t.includes("LPP") || t.includes("LES") || t.includes("BOLHOSA") || t.includes("ULCERA");
}

function parseDiurese(texto: string | null): "PRESENTE" | "AUSENTE" | null {
  if (!texto) return null;
  const t = texto.toUpperCase();
  const mencionaDiurese = t.includes("DIURESE");
  if (mencionaDiurese) {
    // Pega o trecho ao redor de "DIURESE" pra não confundir com a
    // ausência/presença da evacuação na mesma frase.
    const idx = t.indexOf("DIURESE");
    const trecho = t.slice(idx, idx + 40);
    if (trecho.includes("AUSENTE")) return "AUSENTE";
    if (trecho.includes("PRESENTE")) return "PRESENTE";
  }
  // Texto genérico tipo "PRESENTES E ESPONTANEAS" sem mencionar diurese
  // nem evacuação nominalmente — assume que descreve ambas.
  if (t.includes("AUSENTE")) return "AUSENTE";
  if (t.includes("PRESENTE") || t.includes("ESPONTANEA")) return "PRESENTE";
  return null;
}

function parseEvacuacao(texto: string | null): boolean | null {
  if (!texto) return null;
  const t = texto.toUpperCase();
  const mencionaEvacuacao = t.includes("EVACUA");
  if (mencionaEvacuacao) {
    const idx = t.indexOf("EVACUA");
    const trecho = t.slice(idx, idx + 40);
    if (trecho.includes("AUSENTE")) return false;
    if (trecho.includes("PRESENTE")) return true;
  }
  if (t.includes("AUSENTE")) return false;
  if (t.includes("PRESENTE") || t.includes("ESPONTANEA")) return true;
  return null;
}

function parseDispositivos(texto: string | null) {
  const t = (texto ?? "").toUpperCase();
  return {
    avp: /\bAVP\b|\bJELCO\b/.test(t),
    cvc: /\bCDL\b|\bCVC\b|\bPERMICATH\b|\bVJID\b|\bVJD\b|\bVIJD\b/.test(t),
    sng: /\bSNG\b|NASOGASTRICA/.test(t),
    sne: /\bSNE\b|NASOENTERAL/.test(t),
    dreno: /\bDRENO\b/.test(t),
    svd: /\bSVD\b|\bSVF\b|SONDA\s+VESICAL/.test(t),
  };
}

// Campo "Riscos" do SBAR — lista de riscos assistenciais separados por /, //
// ou vírgula (ex: "QUEDA/ FLEBITE/ INFECÇÃO", "LPP+TEV+FLEBITE"). Cobre os
// 4 riscos que existem no nosso formulário (queda/flebite/broncoaspiração/
// LPP) e o protocolo de TEV, que também costuma aparecer nessa lista.
// "ASSISTENCIAL"/"ASSISTENCIA" sozinho é resposta genérica sem risco
// específico nomeado — não gera nenhuma sugestão.
function parseRiscos(texto: string | null) {
  const t = (texto ?? "").toUpperCase();
  return {
    queda: t.includes("QUEDA"),
    flebite: t.includes("FLEBITE"),
    bronco: /BRONCO\s*ASPIRA/.test(t),
    lpp: t.includes("LPP"),
    tev: /\bTEV\b/.test(t),
  };
}

export async function fetchSbarEnfermagem(atendimento: string): Promise<SbarEnfermagemSugestao | null> {
  if (!/^\d+$/.test(atendimento)) {
    throw new Error("Atendimento deve conter apenas números.");
  }

  const sql = `
    SELECT
      dc.cd_documento_clinico AS "cd_documento_clinico",
      TO_CHAR(dc.dh_criacao, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dh_documento",
      MAX(CASE WHEN r.cd_campo_pai = 124660 THEN r.resposta END) AS "dieta",
      MAX(CASE WHEN r.cd_campo_pai = 124664 THEN r.resposta END) AS "pele",
      MAX(CASE WHEN r.cd_campo_pai = 124666 THEN r.resposta END) AS "eliminacoes",
      MAX(CASE WHEN r.cd_campo_pai = 124676 THEN r.resposta END) AS "dispositivos",
      MAX(CASE WHEN r.cd_campo_pai = 124715 THEN r.resposta END) AS "riscos",
      MAX(CASE WHEN r.cd_campo_pai = 124649 THEN r.resposta END) AS "news"
    FROM dbamv.pw_documento_clinico dc
    JOIN dbamv.vw_pw_resposta_documento r ON r.cd_documento_clinico = dc.cd_documento_clinico
    WHERE dc.cd_atendimento = :atendimento
      AND dc.nm_documento = 'SBAR'
      AND dc.tp_status = 'FECHADO'
      AND r.cd_campo_pai IN (124660, 124664, 124666, 124676, 124715, 124649)
    GROUP BY dc.cd_documento_clinico, dc.dh_criacao
    ORDER BY dc.dh_criacao DESC
    FETCH FIRST 1 ROWS ONLY
  `;

  return withOracle(async (conn) => {
    const result = await conn.execute<Record<string, unknown>>(sql, { atendimento });
    const row = result.rows && result.rows[0];
    if (!row) return null;

    const dietaTexto = (row["dieta"] as string) ?? null;
    const peleTexto = (row["pele"] as string) ?? null;
    const eliminacoesTexto = (row["eliminacoes"] as string) ?? null;
    const dispositivosTexto = (row["dispositivos"] as string) ?? null;
    const riscosTexto = (row["riscos"] as string) ?? null;
    const newsTexto = (row["news"] as string) ?? null;
    const disp = parseDispositivos(dispositivosTexto);
    const riscos = parseRiscos(riscosTexto);

    return {
      cdDocumentoClinico: Number(row["cd_documento_clinico"]),
      dhDocumento: (row["dh_documento"] as string) ?? null,
      dietaTexto,
      peleTexto,
      peleStatusSugerido: parsePeleStatus(peleTexto),
      peleLppSugerida: parsePeleLpp(peleTexto),
      eliminacoesTexto,
      diureseSugerida: parseDiurese(eliminacoesTexto),
      evacuacaoSugerida: parseEvacuacao(eliminacoesTexto),
      dispositivosTexto,
      dispAvpSugerido: disp.avp,
      dispCvcSugerido: disp.cvc,
      dispSngSugerido: disp.sng,
      dispSneSugerido: disp.sne,
      dispDrenoSugerido: disp.dreno,
      dispSvdSugerido: disp.svd,
      riscosTexto,
      riscoQuedaSugerido: riscos.queda,
      riscoFlebiteSugerido: riscos.flebite,
      riscoBroncoSugerido: riscos.bronco,
      riscoLppSugerido: riscos.lpp,
      protTevSugerido: riscos.tev,
      newsTexto,
      protNewsSugerido: newsTexto !== null,
    };
  });
}

// ---------------------------------------------------------------------
// Medicação de alta vigilância — a partir da PRESCRIÇÃO ATIVA no MV
// ---------------------------------------------------------------------
//
// Diferente de pele/dieta/dispositivos, essa não vem do SBAR (texto livre)
// — vem do catálogo de produtos do MV, que já marca estruturalmente quais
// medicamentos são de alta vigilância (DBAMV.EMPRESA_PRODUTO.SN_ALTA_VIGILANCIA
// = 'S'). Cruzando com a prescrição ativa do atendimento (ITPRE_MED/PRE_MED/
// TIP_PRESC), dá pra saber com confiança estrutural (não heurística de
// texto) quais medicamentos de alta vigilância o paciente está recebendo
// agora. Ainda assim é tratado como SUGESTÃO no formulário — a enfermagem
// confirma antes de marcar o checkbox.
//
// Nota sobre SN_CANCELADO: no ambiente de produção esse campo vem em branco
// pra maioria dos itens ativos (não o literal 'N' que seria o esperado) e só
// vem 'S' explícito pros cancelados — por isso o filtro usa
// NVL(sn_cancelado, 'N') != 'S' em vez de = 'N'.
//
// Alta vigilância vem por EXISTS (e não JOIN + SELECT DISTINCT): o produto
// pode ter uma linha em EMPRESA_PRODUTO por empresa, o que duplicava o item,
// e o DISTINCT junto com ORDER BY im.dh_inicial (coluna fora do SELECT)
// dava ORA-01791 — a rota respondia 500 pra qualquer atendimento.
export interface MedicamentoAltaVigilancia {
  cdItpreMed: number;
  nome: string;
  dhInicial: string | null;
  dhFinal: string | null;
}

export async function fetchMedicacaoAltaVigilancia(atendimento: string): Promise<MedicamentoAltaVigilancia[]> {
  if (!/^\d+$/.test(atendimento)) {
    throw new Error("Atendimento deve conter apenas números.");
  }

  const sql = `
    SELECT
      im.cd_itpre_med AS "cd_itpre_med",
      tp.ds_tip_presc AS "nome",
      TO_CHAR(im.dh_inicial, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dh_inicial",
      TO_CHAR(im.dh_final,   'YYYY-MM-DD"T"HH24:MI:SS') AS "dh_final"
    FROM dbamv.itpre_med im
    JOIN dbamv.pre_med pm ON pm.cd_pre_med = im.cd_pre_med
    JOIN dbamv.tip_presc tp ON tp.cd_tip_presc = im.cd_tip_presc
    WHERE pm.cd_atendimento = :atendimento
      AND NVL(im.sn_cancelado, 'N') != 'S'
      AND (im.dh_final IS NULL OR im.dh_final > SYSDATE)
      AND EXISTS (
        SELECT 1 FROM dbamv.empresa_produto ep
        WHERE ep.cd_produto = tp.cd_produto
          AND ep.sn_alta_vigilancia = 'S'
      )
    ORDER BY im.dh_inicial DESC NULLS LAST
  `;

  return withOracle(async (conn) => {
    const result = await conn.execute<Record<string, unknown>>(sql, { atendimento });
    return (result.rows ?? []).map((r) => ({
      cdItpreMed: Number(r["cd_itpre_med"]),
      nome: String(r["nome"]),
      dhInicial: (r["dh_inicial"] as string) ?? null,
      dhFinal: (r["dh_final"] as string) ?? null,
    }));
  });
}