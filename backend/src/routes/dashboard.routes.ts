import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireAba } from "../middleware/auth";
import { fetchContagemInternadosPorUnidades, fetchObitosPorUnidades, type JanelaTurnoMv } from "../oracle/mvService";
import { isOracleEnabled } from "../oracle/oraclePool";
import { logger } from "../logger";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth, requireAba("dashboard"));

dashboardRouter.get("/", async (req, res, next) => {
  try {
    const { setorId, range } = z
      .object({
        setorId: z.string().uuid().optional(),
        range: z.enum(["1", "7", "30"]).optional().default("1"),
      })
      .parse(req.query);
    const dias = Number(range);

    // Sem conceito de vínculo usuário↔ala (login via MV), então o filtro
    // aqui é só o que a query pede — mesmo padrão usado em GET /plantoes.
    const where: Record<string, unknown> = { deletedAt: null };
    if (setorId) where.setorId = setorId;

    const hojeInicio = new Date();
    hojeInicio.setHours(0, 0, 0, 0);
    const amanha = new Date(hojeInicio);
    amanha.setDate(amanha.getDate() + 1);

    // Período selecionado (Hoje / 7 dias / 30 dias) e o período anterior
    // de mesmo tamanho, pra calcular a variação percentual.
    const periodoInicio = new Date(hojeInicio);
    periodoInicio.setDate(periodoInicio.getDate() - (dias - 1));
    const periodoAnteriorInicio = new Date(periodoInicio);
    periodoAnteriorInicio.setDate(periodoAnteriorInicio.getDate() - dias);

    const wherePeriodo = { ...where, dataPlantao: { gte: periodoInicio, lt: amanha } };
    const wherePeriodoAnterior = { ...where, dataPlantao: { gte: periodoAnteriorInicio, lt: periodoInicio } };

    const [total, totalAnterior, criticos, ultimos, porSetorRaw, porPrioridadeRaw, registrosPeriodo] =
      await Promise.all([
        prisma.plantao.count({ where: wherePeriodo }),
        prisma.plantao.count({ where: wherePeriodoAnterior }),
        prisma.plantao.count({ where: { ...wherePeriodo, prioridade: "CRITICA" } }),
        prisma.plantao.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: 8,
          include: {
            setor: true,
            criadoPor: { select: { username: true, fullName: true } },
          },
        }),
        prisma.plantao.groupBy({ by: ["setorId"], where: wherePeriodo, _count: { _all: true } }),
        prisma.plantao.groupBy({ by: ["prioridade"], where: wherePeriodo, _count: { _all: true } }),
        prisma.plantao.findMany({
          where: wherePeriodo,
          select: { createdAt: true, dataPlantao: true },
        }),
      ]);

    // Série do gráfico de tendência: por hora quando o período é "Hoje",
    // por dia quando é 7 ou 30 dias.
    let serie: { label: string; total: number }[];
    if (dias === 1) {
      const porHora = Array.from({ length: 24 }, (_, hora) => ({ label: `${String(hora).padStart(2, "0")}h`, total: 0 }));
      for (const r of registrosPeriodo) {
        porHora[r.createdAt.getHours()].total += 1;
      }
      serie = porHora;
    } else {
      const buckets = new Map<string, number>();
      for (let i = 0; i < dias; i++) {
        const d = new Date(periodoInicio);
        d.setDate(d.getDate() + i);
        buckets.set(d.toISOString().slice(0, 10), 0);
      }
      for (const r of registrosPeriodo) {
        const chave = r.dataPlantao.toISOString().slice(0, 10);
        if (buckets.has(chave)) buckets.set(chave, (buckets.get(chave) ?? 0) + 1);
      }
      serie = Array.from(buckets.entries()).map(([iso, total]) => {
        const [, mes, dia] = iso.split("-");
        return { label: `${dia}/${mes}`, total };
      });
    }

    const setores = await prisma.setor.findMany({
      where: { id: { in: porSetorRaw.map((s) => s.setorId) } },
    });

    const porSetor = porSetorRaw.map((g) => ({
      setorId: g.setorId,
      setor: setores.find((s) => s.id === g.setorId)?.nome ?? "—",
      total: g._count._all,
    }));

    const porPrioridade = porPrioridadeRaw.map((g) => ({
      prioridade: g.prioridade ?? "INDEFINIDA",
      total: g._count._all,
    }));

    return res.json({ ok: true, range: dias, total, totalAnterior, criticos, ultimos, porSetor, porPrioridade, serie });
  } catch (e) {
    next(e);
  }
});

// Relatório por período — usado pela geração de PDF no Dashboard.
// Retorna agregados (por setor/prioridade/status/turno) + a lista de
// registros do intervalo, pra montar o PDF no frontend.
dashboardRouter.get("/relatorio", async (req, res, next) => {
  try {
    const { from, to, setorId } = z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        setorId: z.string().uuid().optional(),
      })
      .parse(req.query);

    const de = new Date(`${from}T00:00:00`);
    const ate = new Date(`${to}T00:00:00`);
    ate.setDate(ate.getDate() + 1); // limite exclusivo (fim do dia "to")

    if (de > ate) {
      return res.status(400).json({ ok: false, message: "Data inicial não pode ser maior que a final." });
    }

    const where: Record<string, unknown> = {
      deletedAt: null,
      dataPlantao: { gte: de, lt: ate },
    };
    if (setorId) where.setorId = setorId;

    const [total, criticos, altas, porSetorRaw, porPrioridadeRaw, porStatusRaw, porTurnoRaw, registros] =
      await Promise.all([
        prisma.plantao.count({ where }),
        prisma.plantao.count({ where: { ...where, prioridade: "CRITICA" } }),
        prisma.plantao.count({ where: { ...where, status: "ALTA" } }),
        prisma.plantao.groupBy({ by: ["setorId"], where, _count: { _all: true } }),
        prisma.plantao.groupBy({ by: ["prioridade"], where, _count: { _all: true } }),
        prisma.plantao.groupBy({ by: ["status"], where, _count: { _all: true } }),
        prisma.plantao.groupBy({ by: ["turno"], where, _count: { _all: true } }),
        prisma.plantao.findMany({
          where,
          orderBy: [{ dataPlantao: "asc" }, { createdAt: "asc" }],
          take: 3000,
          select: {
            dataPlantao: true,
            turno: true,
            paciente: true,
            atendimento: true,
            leito: true,
            posto: true,
            prioridade: true,
            status: true,
            setor: { select: { codigo: true, nome: true } },
          },
        }),
      ]);

    const setores = await prisma.setor.findMany({
      where: { id: { in: porSetorRaw.map((s) => s.setorId) } },
    });

    const porSetor = porSetorRaw.map((g) => ({
      setorId: g.setorId,
      setor: setores.find((s) => s.id === g.setorId)?.nome ?? "—",
      total: g._count._all,
    }));

    const porPrioridade = porPrioridadeRaw.map((g) => ({
      prioridade: g.prioridade ?? "INDEFINIDA",
      total: g._count._all,
    }));

    const porStatus = porStatusRaw.map((g) => ({
      status: g.status ?? "INDEFINIDO",
      total: g._count._all,
    }));

    const porTurno = porTurnoRaw.map((g) => ({
      turno: g.turno,
      total: g._count._all,
    }));

    return res.json({
      ok: true,
      periodo: { from, to },
      total,
      criticos,
      altas,
      porSetor,
      porPrioridade,
      porStatus,
      porTurno,
      registros,
    });
  } catch (e) {
    next(e);
  }
});

// ───────────────────────── Painel da enfermagem ─────────────────────────
//
// Visão do plantão AGORA, pensada pra coordenação de enfermagem:
//  - cobertura: quantos internados (MV) já têm passagem no turno atual;
//  - gravidade: críticos/instáveis e grau de dependência (Fugulin);
//  - segurança: riscos, identificação, dispositivos, protocolos, alertas;
//  - pendências abertas, por ala;
//  - série de passagens por turno no período.
//
// O período (de/até), o turno e se o período é só hoje vêm do frontend
// (relógio local), pra não depender do fuso do container. Internados do MV
// só fazem sentido quando o período é hoje (o MV mostra quem está internado
// AGORA); fora disso a base vira os pacientes com ficha no período.
const DIAS_SERIE = 7;
const MAX_DIAS_PERIODO = 92;

// Soma dias a uma data 'YYYY-MM-DD' sem depender do fuso do container.
function somarDiasIso(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000) + 1;

// Turno em todos os dias do período, no horário local do hospital: Manhã
// 07–13, Tarde 13–19, Noite 19–07 (a noite de cada dia termina às 7h do dia
// seguinte). De madrugada (hora < 7, período = hoje) o turno da noite é o
// que começou ontem às 19h.
function janelaTurno(de: string, ate: string, turno: "MANHA" | "TARDE" | "NOITE", hora?: number): JanelaTurnoMv {
  if (turno === "MANHA") return { inicio: `${de} 07:00`, fim: `${ate} 13:00`, horaIni: 7, horaFim: 13 };
  if (turno === "TARDE") return { inicio: `${de} 13:00`, fim: `${ate} 19:00`, horaIni: 13, horaFim: 19 };
  const desloca = hora != null && hora < 7 ? -1 : 0;
  return {
    inicio: `${somarDiasIso(de, desloca)} 19:00`,
    fim: `${somarDiasIso(ate, desloca + 1)} 07:00`,
    horaIni: 19,
    horaFim: 7,
  };
}
dashboardRouter.get("/enfermagem", async (req, res, next) => {
  try {
    const { de, ate, hospital, turno, agora, hora } = z
      .object({
        de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        hospital: z.string().trim().max(80).optional(),
        turno: z.enum(["MANHA", "TARDE", "NOITE"]).optional().default("MANHA"),
        agora: z.enum(["0", "1"]).optional().default("0"),
        // Hora local do navegador (só quando é hoje) — decide qual noite é o turno.
        hora: z.coerce.number().int().min(0).max(23).optional(),
      })
      .parse(req.query);
    const diasPeriodo = diasEntre(de, ate);
    if (diasPeriodo < 1) {
      return res.status(400).json({ ok: false, message: "Data inicial não pode ser maior que a final." });
    }
    if (diasPeriodo > MAX_DIAS_PERIODO) {
      return res.status(400).json({ ok: false, message: `Período máximo de ${MAX_DIAS_PERIODO} dias.` });
    }
    const ehHoje = agora === "1" && diasPeriodo === 1;
    // Série: um dia só → os 7 dias até ele; período → os dias do período.
    const dias = diasPeriodo > 1 ? diasPeriodo : DIAS_SERIE;

    const setores = await prisma.setor.findMany({
      where: { active: true, ...(hospital ? { hospital } : {}) },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    });
    const setorIds = setores.map((s) => s.id);

    const hojeInicio = new Date(`${de}T00:00:00`);
    const amanha = new Date(`${somarDiasIso(ate, 1)}T00:00:00`);
    const periodoInicio = new Date(`${somarDiasIso(ate, -(dias - 1))}T00:00:00`);

    const [hoje, periodo, ultimos] = await Promise.all([
      prisma.plantao.findMany({
        where: {
          deletedAt: null,
          setorId: { in: setorIds },
          dataPlantao: { gte: hojeInicio, lt: amanha },
          NOT: { status: "ALTA" },
        },
        select: {
          id: true, setorId: true, atendimento: true, paciente: true, leito: true, turno: true,
          prioridade: true, status: true, grauDependencia: true,
          segRiscoQueda: true, segRiscoLpp: true, segRiscoBronco: true, segRiscoFlebite: true,
          segPulseira: true, segGrades: true,
          dispAvp: true, dispCvc: true, dispSng: true, dispSne: true, dispDreno: true, dispSvd: true,
          protNews: true, protSepse: true, protAvc: true, protDorToracica: true, protTev: true, protDor: true,
          alergia: true, medAltaVigilancia: true, atbAtivo: true,
          pendPrescricao: true, pendAvaliacaoEspec: true, pendAvaliacaoEspecDesc: true,
          pendExame: true, pendExameDesc: true, pendTransferencia: true,
          updatedAt: true,
        },
      }),
      prisma.plantao.findMany({
        where: { deletedAt: null, setorId: { in: setorIds }, dataPlantao: { gte: periodoInicio, lt: amanha } },
        select: { dataPlantao: true, turno: true },
      }),
      prisma.plantao.findMany({
        where: { deletedAt: null, setorId: { in: setorIds }, dataPlantao: { gte: hojeInicio, lt: amanha } },
        orderBy: { updatedAt: "desc" },
        take: 8,
        select: {
          id: true, paciente: true, atendimento: true, leito: true, turno: true, prioridade: true, updatedAt: true,
          setor: { select: { codigo: true, nome: true } },
          criadoPor: { select: { fullName: true, username: true } },
        },
      }),
    ]);

    // Internados agora, direto do MV (uma consulta só). Sem Oracle, usa as
    // fichas de hoje como aproximação.
    let internadosMv = new Map<number, number>();
    let fonteInternados: "MV" | "PASSAGENS" = "PASSAGENS";
    const cds = setores.map((s) => s.cdUnidInt).filter((c): c is number => c != null);
    if (ehHoje && cds.length && isOracleEnabled()) {
      try {
        internadosMv = await fetchContagemInternadosPorUnidades(cds);
        fonteInternados = "MV";
      } catch (err) {
        logger.warn({ err }, "Dashboard: falha ao contar internados no MV.");
      }
    }

    // Óbitos no período (todos os turnos) e só no turno escolhido, pelas
    // altas com motivo de óbito no MV. Ao contrário dos internados, vale pra
    // dia passado também (a alta fica registrada). Sem Oracle não há fonte →
    // null (o painel mostra "—").
    let obitosMv: Map<number, { periodo: number; turno: number }> | null = null;
    if (cds.length && isOracleEnabled()) {
      try {
        obitosMv = await fetchObitosPorUnidades(
          cds,
          { inicio: `${de} 00:00`, fim: `${somarDiasIso(ate, 1)} 00:00` },
          janelaTurno(de, ate, turno, ehHoje ? hora : undefined)
        );
      } catch (err) {
        logger.warn({ err }, "Dashboard: falha ao contar óbitos no MV.");
      }
    }

    // Uma ficha por paciente: a mais recente do dia (se teve mais de um turno).
    const porAtendimento = new Map<string, (typeof hoje)[number]>();
    for (const p of hoje) {
      const atual = porAtendimento.get(p.atendimento);
      if (!atual || p.updatedAt > atual.updatedAt) porAtendimento.set(p.atendimento, p);
    }
    const pacientes = Array.from(porAtendimento.values());
    const doTurno = new Set(hoje.filter((p) => p.turno === turno).map((p) => p.atendimento));

    const conta = (f: (p: (typeof pacientes)[number]) => boolean) => pacientes.filter(f).length;
    const altaDep = (g: string | null) => g === "ALTA_DEPENDENCIA" || g === "SEMI_INTENSIVO" || g === "INTENSIVO";
    const temPendencia = (p: (typeof pacientes)[number]) =>
      p.pendPrescricao || p.pendAvaliacaoEspec || p.pendExame || p.pendTransferencia;

    const porAla = setores.map((s) => {
      const daAla = pacientes.filter((p) => p.setorId === s.id);
      const internados = s.cdUnidInt != null && internadosMv.has(s.cdUnidInt) ? internadosMv.get(s.cdUnidInt)! : daAla.length;
      const obitos = obitosMv && s.cdUnidInt != null ? obitosMv.get(s.cdUnidInt) ?? null : null;
      return {
        setorId: s.id,
        codigo: s.codigo,
        nome: s.nome,
        hospital: s.hospital,
        tipo: s.tipo,
        internados,
        comPassagemTurno: daAla.filter((p) => doTurno.has(p.atendimento)).length,
        comPassagemHoje: daAla.length,
        criticos: daAla.filter((p) => p.prioridade === "CRITICA").length,
        altaDependencia: daAla.filter((p) => altaDep(p.grauDependencia)).length,
        pendencias: daAla.filter(temPendencia).length,
        obitosPeriodo: obitos?.periodo ?? null,
        obitosTurno: obitos?.turno ?? null,
      };
    });

    const setorPorId = new Map(setores.map((s) => [s.id, s]));
    const pendencias = pacientes
      .filter(temPendencia)
      .map((p) => ({
        id: p.id,
        paciente: p.paciente,
        leito: p.leito,
        ala: setorPorId.get(p.setorId)?.codigo ?? "—",
        itens: [
          p.pendPrescricao && "Prescrição",
          p.pendExame && `Exame${p.pendExameDesc ? `: ${p.pendExameDesc}` : ""}`,
          p.pendAvaliacaoEspec && `Avaliação${p.pendAvaliacaoEspecDesc ? `: ${p.pendAvaliacaoEspecDesc}` : ""}`,
          p.pendTransferencia && "Transferência",
        ].filter(Boolean) as string[],
        critico: p.prioridade === "CRITICA",
      }))
      .sort((a, b) => Number(b.critico) - Number(a.critico))
      .slice(0, 30);

    // Série: passagens por dia e turno no período.
    const buckets = new Map<string, { MANHA: number; TARDE: number; NOITE: number }>();
    for (let i = 0; i < dias; i++) {
      const d = new Date(periodoInicio);
      d.setDate(d.getDate() + i);
      buckets.set(d.toISOString().slice(0, 10), { MANHA: 0, TARDE: 0, NOITE: 0 });
    }
    for (const r of periodo) {
      const b = buckets.get(r.dataPlantao.toISOString().slice(0, 10));
      if (b) b[r.turno] += 1;
    }
    const serie = Array.from(buckets.entries()).map(([iso, v]) => {
      const [, mes, dia] = iso.split("-");
      return { label: `${dia}/${mes}`, ...v };
    });

    res.json({
      ok: true,
      de,
      ate,
      turno,
      fonteInternados,
      internados: porAla.reduce((a, s) => a + s.internados, 0),
      comPassagemTurno: porAla.reduce((a, s) => a + s.comPassagemTurno, 0),
      comPassagemHoje: pacientes.length,
      criticos: conta((p) => p.prioridade === "CRITICA"),
      instaveis: conta((p) => p.status === "INSTAVEL"),
      obitos: obitosMv
        ? {
            periodo: porAla.reduce((a, s) => a + (s.obitosPeriodo ?? 0), 0),
            turno: porAla.reduce((a, s) => a + (s.obitosTurno ?? 0), 0),
          }
        : null,
      porAla,
      fugulin: {
        MINIMOS: conta((p) => p.grauDependencia === "MINIMOS"),
        INTERMEDIARIOS: conta((p) => p.grauDependencia === "INTERMEDIARIOS"),
        ALTA_DEPENDENCIA: conta((p) => p.grauDependencia === "ALTA_DEPENDENCIA"),
        SEMI_INTENSIVO: conta((p) => p.grauDependencia === "SEMI_INTENSIVO"),
        INTENSIVO: conta((p) => p.grauDependencia === "INTENSIVO"),
        SEM_REGISTRO: conta((p) => !p.grauDependencia),
      },
      riscos: {
        queda: conta((p) => p.segRiscoQueda),
        lpp: conta((p) => p.segRiscoLpp),
        bronco: conta((p) => p.segRiscoBronco),
        flebite: conta((p) => p.segRiscoFlebite),
      },
      seguranca: { pulseira: conta((p) => p.segPulseira), grades: conta((p) => p.segGrades), total: pacientes.length },
      dispositivos: {
        avp: conta((p) => p.dispAvp), cvc: conta((p) => p.dispCvc), sng: conta((p) => p.dispSng),
        sne: conta((p) => p.dispSne), dreno: conta((p) => p.dispDreno), svd: conta((p) => p.dispSvd),
      },
      protocolos: {
        sepse: conta((p) => p.protSepse), news: conta((p) => p.protNews), tev: conta((p) => p.protTev),
        avc: conta((p) => p.protAvc), dorToracica: conta((p) => p.protDorToracica), dor: conta((p) => p.protDor),
      },
      alertas: { alergia: conta((p) => p.alergia), altaVigilancia: conta((p) => p.medAltaVigilancia), atb: conta((p) => p.atbAtivo) },
      pendencias: {
        total: conta(temPendencia),
        prescricao: conta((p) => p.pendPrescricao),
        exame: conta((p) => p.pendExame),
        avaliacao: conta((p) => p.pendAvaliacaoEspec),
        transferencia: conta((p) => p.pendTransferencia),
        lista: pendencias,
      },
      serie,
      ultimos,
    });
  } catch (e) {
    next(e);
  }
});
