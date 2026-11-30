import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole, requireAba } from "../middleware/auth";
import { writeAudit, buildDiff } from "../services/audit";
import { HttpError } from "../middleware/errorHandler";
import type { Prisma } from "@prisma/client";

export const plantaoRouter = Router();

plantaoRouter.use(requireAuth);

function requiredString(label: string, max: number) {
  return z
    .string({ required_error: `${label} é obrigatório.` })
    .trim()
    .min(1, `${label} é obrigatório.`)
    .max(max, `${label} deve ter no máximo ${max} caracteres.`);
}

const plantaoSchema = z
  .object({
    dataPlantao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    turno: z.enum(["MANHA", "TARDE", "NOITE"]),

    setorId: z.string().uuid(),
    posto: z.string().trim().optional().nullable(),

    atendimento: z
      .string()
      .regex(/^\d+$/, "Atendimento deve conter apenas números.")
      .max(20),

    paciente: requiredString("Paciente", 200),

    prontuario: requiredString("Prontuário", 50),
    leito: requiredString("Leito", 50),
    convenio: requiredString("Convênio", 120),

    dtNascimento: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento é obrigatória."),

    idade: z.coerce
      .number({ required_error: "Idade é obrigatória." })
      .int()
      .min(0)
      .max(150),

    prioridade: z
      .enum(["BAIXA", "MEDIA", "ALTA", "CRITICA"])
      .optional()
      .nullable(),

    status: z
      .enum(["ESTAVEL", "INSTAVEL", "AGUARDANDO", "ALTA"])
      .optional()
      .nullable(),

    grauDependencia: z
      .enum(["MINIMOS", "INTERMEDIARIOS", "ALTA_DEPENDENCIA", "SEMI_INTENSIVO", "INTENSIVO"])
      .optional()
      .nullable(),

    medico: z.string().trim().max(200).optional().nullable(),
    dtAdmissao: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()]).optional(),

    nivelConsciencia: z
      .enum(["COTE", "INCONSCIENTE", "SEDADO", "AGITADO"])
      .optional()
      .nullable(),
    respiracao: z.string().trim().max(500).optional().nullable(),
    fisioterapia: z.string().trim().max(500).optional().nullable(),

    alergia: z.boolean({ required_error: "Alergia é obrigatória." }),

    alergiaDesc: z.string().trim().max(500).optional().nullable(),

    cuidados: requiredString("Cuidados", 4000),
    avaliacoes: requiredString("Avaliações", 4000),
    examesConcluidos: requiredString("Exames concluídos", 4000),
    examesPendentes: requiredString("Exames pendentes", 4000),
    comorbidades: requiredString("Comorbidades / AMP", 4000),
    hd: requiredString("HD", 4000),
    tipoDieta: requiredString("Tipo de dieta", 4000),

    // AMP estruturado (form oficial)
    ampHas: z.boolean().optional().default(false),
    ampDm: z.boolean().optional().default(false),
    ampOutros: z.boolean().optional().default(false),
    ampOutrosDesc: z.string().trim().max(500).optional().nullable(),

    // ATB estruturado (form oficial)
    atbAtivo: z.boolean().optional().default(false),
    atbQual: z.string().trim().max(500).optional().nullable(),
    atbDose: z.string().trim().max(200).optional().nullable(),

    // Pele (form oficial)
    peleStatus: z.enum(["INTEGRA", "NAO_INTEGRA"]).optional().nullable(),

    peleLpp: z.boolean().optional().default(false),
    peleLppGrau: z.string().trim().max(20).optional().nullable(),
    peleLppLocal: z.string().trim().max(200).optional().nullable(),

    // Diurese / Evacuação (form oficial)
    diureseTipo: z.enum(["ESPONTANEA", "SVD", "DIALISE"]).optional().nullable(),
    evacuacaoPresente: z.boolean().optional().nullable(),

    // Dispositivos estruturados (form oficial)
    dispAvp: z.boolean().optional().default(false),
    dispAvpDesc: z.string().trim().max(200).optional().nullable(),
    dispCvc: z.boolean().optional().default(false),
    dispCvcDesc: z.string().trim().max(200).optional().nullable(),
    dispSng: z.boolean().optional().default(false),
    dispSngDesc: z.string().trim().max(200).optional().nullable(),
    dispSne: z.boolean().optional().default(false),
    dispSneDesc: z.string().trim().max(200).optional().nullable(),
    dispDreno: z.boolean().optional().default(false),
    dispDrenoDesc: z.string().trim().max(200).optional().nullable(),
    dispSvd: z.boolean().optional().default(false),
    dispSvdDesc: z.string().trim().max(200).optional().nullable(),

    segPulseira: z.boolean().optional().default(false),
    segRiscoQueda: z.boolean().optional().default(false),
    segRiscoBronco: z.boolean().optional().default(false),
    segGrades: z.boolean().optional().default(false),
    segRiscoFlebite: z.boolean().optional().default(false),
    segRiscoLpp: z.boolean().optional().default(false),

    protNews: z.boolean().optional().default(false),
    protSepse: z.boolean().optional().default(false),
    protAvc: z.boolean().optional().default(false),
    protDorToracica: z.boolean().optional().default(false),
    protTev: z.boolean().optional().default(false),
    protDor: z.boolean().optional().default(false),

    medAltaVigilancia: z.boolean().optional().default(false),
    medAltaVigilanciaDesc: z.string().trim().max(500).optional().nullable(),

    curativo: z.string().trim().max(2000).optional().nullable(),
    metasDiarias: z.string().trim().max(4000).optional().nullable(),
    enfermeiraResp: z.string().trim().max(200).optional().nullable(),
    tecnicosResp: z.string().trim().max(500).optional().nullable(),

    observacoes: z.string().max(4000).optional().nullable(),
    evolucao: z.string().max(8000).optional().nullable(),
    descricao: z.string().trim().max(8000).optional().nullable(),

    // Pendência estruturada (form oficial)
    pendPrescricao: z.boolean().optional().default(false),
    pendAvaliacaoEspec: z.boolean().optional().default(false),
    pendAvaliacaoEspecDesc: z.string().trim().max(300).optional().nullable(),
    pendExame: z.boolean().optional().default(false),
    pendExameDesc: z.string().trim().max(300).optional().nullable(),
    pendTransferencia: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.alergia && !data.alergiaDesc?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alergiaDesc"],
        message: "Descrição da alergia é obrigatória quando alergia for Sim.",
      });
    }
    if (data.ampOutros && !data.ampOutrosDesc?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ampOutrosDesc"], message: "Descreva o AMP em 'Outros'." });
    }
    if (data.atbAtivo && !data.atbQual?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["atbQual"], message: "Informe qual ATB." });
    }
    if (data.pendAvaliacaoEspec && !data.pendAvaliacaoEspecDesc?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pendAvaliacaoEspecDesc"], message: "Informe qual avaliação especializada." });
    }
    if (data.pendExame && !data.pendExameDesc?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pendExameDesc"], message: "Informe qual exame." });
    }
  });

const plantaoUpdateSchema = z
  .object({
    dataPlantao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    turno: z.enum(["MANHA", "TARDE", "NOITE"]).optional(),

    setorId: z.string().uuid().optional(),
    posto: z.string().trim().optional().nullable(),

    atendimento: z
      .string()
      .regex(/^\d+$/, "Atendimento deve conter apenas números.")
      .max(20)
      .optional(),

    paciente: requiredString("Paciente", 200).optional(),

    prontuario: requiredString("Prontuário", 50).optional(),
    leito: requiredString("Leito", 50).optional(),
    convenio: requiredString("Convênio", 120).optional(),

    dtNascimento: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento é obrigatória.")
      .optional()
      .nullable(),

    idade: z.coerce
      .number({ required_error: "Idade é obrigatória." })
      .int()
      .min(0)
      .max(150)
      .optional()
      .nullable(),

    prioridade: z
      .enum(["BAIXA", "MEDIA", "ALTA", "CRITICA"])
      .optional()
      .nullable(),

    status: z
      .enum(["ESTAVEL", "INSTAVEL", "AGUARDANDO", "ALTA"])
      .optional()
      .nullable(),

    grauDependencia: z
      .enum(["MINIMOS", "INTERMEDIARIOS", "ALTA_DEPENDENCIA", "SEMI_INTENSIVO", "INTENSIVO"])
      .optional()
      .nullable(),

    medico: z.string().trim().max(200).optional().nullable(),
    dtAdmissao: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()]).optional(),

    nivelConsciencia: z
      .enum(["COTE", "INCONSCIENTE", "SEDADO", "AGITADO"])
      .optional()
      .nullable(),
    respiracao: z.string().trim().max(500).optional().nullable(),
    fisioterapia: z.string().trim().max(500).optional().nullable(),

    alergia: z.boolean().optional(),
    alergiaDesc: z.string().trim().max(500).optional().nullable(),

    cuidados: requiredString("Cuidados", 4000).optional(),
    avaliacoes: requiredString("Avaliações", 4000).optional(),
    examesConcluidos: requiredString("Exames concluídos", 4000).optional(),
    examesPendentes: requiredString("Exames pendentes", 4000).optional(),
    comorbidades: requiredString("Comorbidades / AMP", 4000).optional(),
    hd: requiredString("HD", 4000).optional(),
    tipoDieta: requiredString("Tipo de dieta", 4000).optional(),

    ampHas: z.boolean().optional(),
    ampDm: z.boolean().optional(),
    ampOutros: z.boolean().optional(),
    ampOutrosDesc: z.string().trim().max(500).optional().nullable(),

    atbAtivo: z.boolean().optional(),
    atbQual: z.string().trim().max(500).optional().nullable(),
    atbDose: z.string().trim().max(200).optional().nullable(),

    peleStatus: z.enum(["INTEGRA", "NAO_INTEGRA"]).optional().nullable(),

    peleLpp: z.boolean().optional(),
    peleLppGrau: z.string().trim().max(20).optional().nullable(),
    peleLppLocal: z.string().trim().max(200).optional().nullable(),

    diureseTipo: z.enum(["ESPONTANEA", "SVD", "DIALISE"]).optional().nullable(),
    evacuacaoPresente: z.boolean().optional().nullable(),

    dispAvp: z.boolean().optional(),
    dispAvpDesc: z.string().trim().max(200).optional().nullable(),
    dispCvc: z.boolean().optional(),
    dispCvcDesc: z.string().trim().max(200).optional().nullable(),
    dispSng: z.boolean().optional(),
    dispSngDesc: z.string().trim().max(200).optional().nullable(),
    dispSne: z.boolean().optional(),
    dispSneDesc: z.string().trim().max(200).optional().nullable(),
    dispDreno: z.boolean().optional(),
    dispDrenoDesc: z.string().trim().max(200).optional().nullable(),
    dispSvd: z.boolean().optional(),
    dispSvdDesc: z.string().trim().max(200).optional().nullable(),

    segPulseira: z.boolean().optional(),
    segRiscoQueda: z.boolean().optional(),
    segRiscoBronco: z.boolean().optional(),
    segGrades: z.boolean().optional(),
    segRiscoFlebite: z.boolean().optional(),
    segRiscoLpp: z.boolean().optional(),

    protNews: z.boolean().optional(),
    protSepse: z.boolean().optional(),
    protAvc: z.boolean().optional(),
    protDorToracica: z.boolean().optional(),
    protTev: z.boolean().optional(),
    protDor: z.boolean().optional(),

    medAltaVigilancia: z.boolean().optional(),
    medAltaVigilanciaDesc: z.string().trim().max(500).optional().nullable(),

    curativo: z.string().trim().max(2000).optional().nullable(),
    metasDiarias: z.string().trim().max(4000).optional().nullable(),
    enfermeiraResp: z.string().trim().max(200).optional().nullable(),
    tecnicosResp: z.string().trim().max(500).optional().nullable(),

    observacoes: z.string().max(4000).optional().nullable(),
    evolucao: z.string().max(8000).optional().nullable(),
    descricao: requiredString("Descrição", 8000).optional(),

    pendPrescricao: z.boolean().optional(),
    pendAvaliacaoEspec: z.boolean().optional(),
    pendAvaliacaoEspecDesc: z.string().trim().max(300).optional().nullable(),
    pendExame: z.boolean().optional(),
    pendExameDesc: z.string().trim().max(300).optional().nullable(),
    pendTransferencia: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.alergia && !data.alergiaDesc?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alergiaDesc"],
        message: "Descrição da alergia é obrigatória quando alergia for Sim.",
      });
    }
    if (data.ampOutros && !data.ampOutrosDesc?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ampOutrosDesc"], message: "Descreva o AMP em 'Outros'." });
    }
    if (data.atbAtivo && !data.atbQual?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["atbQual"], message: "Informe qual ATB." });
    }
    if (data.pendAvaliacaoEspec && !data.pendAvaliacaoEspecDesc?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pendAvaliacaoEspecDesc"], message: "Informe qual avaliação especializada." });
    }
    if (data.pendExame && !data.pendExameDesc?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pendExameDesc"], message: "Informe qual exame." });
    }
  });

plantaoRouter.get("/", requireAba("passagem"), async (req, res, next) => {
  try {
    const q = z
      .object({
        setorId: z.string().uuid().optional(),
        posto: z.string().optional(),
        atendimento: z.string().optional(),
        paciente: z.string().optional(),
        turno: z.enum(["MANHA", "TARDE", "NOITE"]).optional(),
        prioridade: z.enum(["BAIXA", "MEDIA", "ALTA", "CRITICA"]).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(200).default(20),
      })
      .parse(req.query);

    // Sem conceito de vínculo usuário↔ala (login via MV), então o filtro
    // aqui é só o que a query pede — o isolamento entre alas/postos é
    // garantido pelo escopo de cada consulta (setorId/posto), não por ACL.
    const where: Prisma.PlantaoWhereInput = {
      deletedAt: null,
    };

    if (q.setorId) where.setorId = q.setorId;
    if (q.posto) where.posto = q.posto;

    if (q.atendimento) {
      where.atendimento = {
        contains: q.atendimento,
      };
    }

    if (q.paciente) {
      where.paciente = {
        contains: q.paciente,
        mode: "insensitive",
      };
    }

    if (q.turno) where.turno = q.turno;

    if (q.prioridade) where.prioridade = q.prioridade;

    const [total, items] = await Promise.all([
      prisma.plantao.count({ where }),

      prisma.plantao.findMany({
        where,

        include: {
          setor: true,

          criadoPor: {
            select: {
              id: true,
              username: true,
              fullName: true,
            },
          },

          // Só a versão mais recente — usada pra mostrar "última alteração
          // por" na listagem sem trazer o histórico inteiro.
          versions: {
            orderBy: {
              createdAt: "desc",
            },
            take: 1,
            select: {
              changedByName: true,
              changedByUser: true,
              createdAt: true,
            },
          },
        },

        orderBy: [
          {
            dataPlantao: "desc",
          },
          {
            createdAt: "desc",
          },
        ],

        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);

    return res.json({
      ok: true,
      total,
      page: q.page,
      pageSize: q.pageSize,
      items,
    });
  } catch (e) {
    next(e);
  }
});

plantaoRouter.get("/:id/historico", requireAba("passagem"), async (req, res, next) => {
  try {
    const items = await prisma.plantaoVersion.findMany({
      where: {
        plantaoId: req.params.id,
      },

      include: {
        changedBy: {
          select: {
            id: true,
            username: true,
            fullName: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },
    });

    return res.json({
      ok: true,
      items,
    });
  } catch (e) {
    next(e);
  }
});

plantaoRouter.get("/:id", requireAba("passagem"), async (req, res, next) => {
  try {
    const p = await prisma.plantao.findUnique({
      where: {
        id: req.params.id,
      },

      include: {
        setor: true,

        criadoPor: {
          select: {
            id: true,
            username: true,
            fullName: true,
          },
        },
      },
    });

    if (!p || p.deletedAt) {
      throw new HttpError(404, "Plantão não encontrado.");
    }

    return res.json({
      ok: true,
      item: p,
    });
  } catch (e) {
    next(e);
  }
});

plantaoRouter.post("/", requireAba("passagem"), async (req, res, next) => {
  try {
    const data = plantaoSchema.parse(req.body);

    const created = await prisma.plantao.create({
      data: {
        dataPlantao: new Date(data.dataPlantao),

        turno: data.turno,

        setorId: data.setorId,
        posto: data.posto ?? null,

        atendimento: data.atendimento,
        paciente: data.paciente,

        prontuario: data.prontuario ?? null,
        leito: data.leito ?? null,
        convenio: data.convenio ?? null,

        dtNascimento: data.dtNascimento ? new Date(data.dtNascimento) : null,

        idade: data.idade ?? null,

        medico: data.medico ?? null,
        dtAdmissao: (data.dtAdmissao && data.dtAdmissao !== "") ? new Date(data.dtAdmissao) : null,
        grauDependencia: data.grauDependencia ?? null,

        prioridade: data.prioridade ?? null,
        status: data.status ?? null,

        alergia: data.alergia ?? false,

        alergiaDesc: data.alergia ? data.alergiaDesc ?? null : null,

        nivelConsciencia: data.nivelConsciencia ?? null,
        respiracao: data.respiracao ?? null,
        fisioterapia: data.fisioterapia ?? null,

        cuidados: data.cuidados ?? null,
        avaliacoes: data.avaliacoes ?? null,
        examesConcluidos: data.examesConcluidos ?? null,
        examesPendentes: data.examesPendentes ?? null,
        comorbidades: data.comorbidades ?? null,
        hd: data.hd ?? null,
        tipoDieta: data.tipoDieta ?? null,

        ampHas: data.ampHas ?? false,
        ampDm: data.ampDm ?? false,
        ampOutros: data.ampOutros ?? false,
        ampOutrosDesc: data.ampOutros ? data.ampOutrosDesc ?? null : null,

        atbAtivo: data.atbAtivo ?? false,
        atbQual: data.atbAtivo ? data.atbQual ?? null : null,
        atbDose: data.atbAtivo ? data.atbDose ?? null : null,

        peleStatus: data.peleStatus ?? null,

        peleLpp: data.peleLpp ?? false,
        peleLppGrau: data.peleLpp ? data.peleLppGrau ?? null : null,
        peleLppLocal: data.peleLpp ? data.peleLppLocal ?? null : null,

        diureseTipo: data.diureseTipo ?? null,
        evacuacaoPresente: data.evacuacaoPresente ?? null,

        dispAvp: data.dispAvp ?? false,
        dispAvpDesc: data.dispAvp ? data.dispAvpDesc ?? null : null,
        dispCvc: data.dispCvc ?? false,
        dispCvcDesc: data.dispCvc ? data.dispCvcDesc ?? null : null,
        dispSng: data.dispSng ?? false,
        dispSngDesc: data.dispSng ? data.dispSngDesc ?? null : null,
        dispSne: data.dispSne ?? false,
        dispSneDesc: data.dispSne ? data.dispSneDesc ?? null : null,
        dispDreno: data.dispDreno ?? false,
        dispDrenoDesc: data.dispDreno ? data.dispDrenoDesc ?? null : null,
        dispSvd: data.dispSvd ?? false,
        dispSvdDesc: data.dispSvd ? data.dispSvdDesc ?? null : null,

        segPulseira: data.segPulseira ?? false,
        segRiscoQueda: data.segRiscoQueda ?? false,
        segRiscoBronco: data.segRiscoBronco ?? false,
        segGrades: data.segGrades ?? false,
        segRiscoFlebite: data.segRiscoFlebite ?? false,
        segRiscoLpp: data.segRiscoLpp ?? false,

        protNews: data.protNews ?? false,
        protSepse: data.protSepse ?? false,
        protAvc: data.protAvc ?? false,
        protDorToracica: data.protDorToracica ?? false,
        protTev: data.protTev ?? false,
        protDor: data.protDor ?? false,

        medAltaVigilancia: data.medAltaVigilancia ?? false,
        medAltaVigilanciaDesc: data.medAltaVigilancia ? data.medAltaVigilanciaDesc ?? null : null,

        curativo: data.curativo ?? null,
        metasDiarias: data.metasDiarias ?? null,
        enfermeiraResp: data.enfermeiraResp ?? null,
        tecnicosResp: data.tecnicosResp ?? null,

        observacoes: data.observacoes ?? null,
        evolucao: data.evolucao ?? null,
        descricao: data.descricao ?? null,

        pendPrescricao: data.pendPrescricao ?? false,
        pendAvaliacaoEspec: data.pendAvaliacaoEspec ?? false,
        pendAvaliacaoEspecDesc: data.pendAvaliacaoEspec ? data.pendAvaliacaoEspecDesc ?? null : null,
        pendExame: data.pendExame ?? false,
        pendExameDesc: data.pendExame ? data.pendExameDesc ?? null : null,
        pendTransferencia: data.pendTransferencia ?? false,

        criadoPorId: req.user!.id,
      },
    });

    await writeAudit({
      action: "CREATE",
      entity: "Plantao",
      entityId: created.id,

      userId: req.user!.id,

      ip: req.ip,
      userAgent: req.headers["user-agent"],

      plantaoId: created.id,
    });

    return res.status(201).json({
      ok: true,
      item: created,
    });
  } catch (e) {
    next(e);
  }
});

plantaoRouter.put("/:id", requireAba("passagem"), async (req, res, next) => {
  try {
    const data = plantaoUpdateSchema.parse(req.body);

    const before = await prisma.plantao.findUnique({
      where: {
        id: req.params.id,
      },
    });

    if (!before || before.deletedAt) {
      throw new HttpError(404, "Plantão não encontrado.");
    }

    const updated = await prisma.plantao.update({
      where: {
        id: req.params.id,
      },

      data: {
        ...data,

        posto: data.posto ?? undefined,

        dataPlantao: data.dataPlantao ? new Date(data.dataPlantao) : undefined,

        dtNascimento: data.dtNascimento
          ? new Date(data.dtNascimento)
          : undefined,

        dtAdmissao: (data.dtAdmissao && data.dtAdmissao !== "")
          ? new Date(data.dtAdmissao)
          : null,

        alergiaDesc:
          data.alergia === false ? null : data.alergiaDesc ?? undefined,
      },
    });

    const diff = buildDiff(
      before as unknown as Record<string, unknown>,
      updated as unknown as Record<string, unknown>
    );

    await prisma.plantaoVersion.create({
      data: {
        plantaoId: before.id,

        changedById: req.user!.id,
        changedByName: req.user!.fullName,
        changedByUser: req.user!.username,

        versionData: {
          id: updated.id,

          atendimento: updated.atendimento,
          paciente: updated.paciente,
          prontuario: updated.prontuario,
          leito: updated.leito,
          convenio: updated.convenio,

          dtNascimento: updated.dtNascimento,
          idade: updated.idade,

          alergia: updated.alergia,
          alergiaDesc: updated.alergiaDesc,

          dataPlantao: updated.dataPlantao,
          turno: updated.turno,

          setorId: updated.setorId,
          posto: updated.posto,

          cuidados: updated.cuidados,
          avaliacoes: updated.avaliacoes,

          examesConcluidos: updated.examesConcluidos,
          examesPendentes: updated.examesPendentes,

          comorbidades: updated.comorbidades,

          hd: updated.hd,

          ampHas: updated.ampHas,
          ampDm: updated.ampDm,
          ampOutros: updated.ampOutros,
          ampOutrosDesc: updated.ampOutrosDesc,

          atbAtivo: updated.atbAtivo,
          atbQual: updated.atbQual,
          atbDose: updated.atbDose,

          peleStatus: updated.peleStatus,

          tipoDieta: updated.tipoDieta,
          diureseTipo: updated.diureseTipo,
          evacuacaoPresente: updated.evacuacaoPresente,

          dispAvp: updated.dispAvp,
          dispAvpDesc: updated.dispAvpDesc,
          dispCvc: updated.dispCvc,
          dispCvcDesc: updated.dispCvcDesc,
          dispSng: updated.dispSng,
          dispSngDesc: updated.dispSngDesc,
          dispSne: updated.dispSne,
          dispSneDesc: updated.dispSneDesc,
          dispDreno: updated.dispDreno,
          dispDrenoDesc: updated.dispDrenoDesc,
          dispSvd: updated.dispSvd,
          dispSvdDesc: updated.dispSvdDesc,

          observacoes: updated.observacoes,
          evolucao: updated.evolucao,

          pendPrescricao: updated.pendPrescricao,
          pendAvaliacaoEspec: updated.pendAvaliacaoEspec,
          pendAvaliacaoEspecDesc: updated.pendAvaliacaoEspecDesc,
          pendExame: updated.pendExame,
          pendExameDesc: updated.pendExameDesc,
          pendTransferencia: updated.pendTransferencia,

          descricao: updated.descricao,

          prioridade: updated.prioridade,
          status: updated.status,
          grauDependencia: updated.grauDependencia,

          medico: updated.medico,
          dtAdmissao: updated.dtAdmissao,

          nivelConsciencia: updated.nivelConsciencia,
          respiracao: updated.respiracao,
          fisioterapia: updated.fisioterapia,

          peleLpp: updated.peleLpp,
          peleLppGrau: updated.peleLppGrau,
          peleLppLocal: updated.peleLppLocal,

          segPulseira: updated.segPulseira,
          segRiscoQueda: updated.segRiscoQueda,
          segRiscoBronco: updated.segRiscoBronco,
          segGrades: updated.segGrades,
          segRiscoFlebite: updated.segRiscoFlebite,
          segRiscoLpp: updated.segRiscoLpp,

          protNews: updated.protNews,
          protSepse: updated.protSepse,
          protAvc: updated.protAvc,
          protDorToracica: updated.protDorToracica,
          protTev: updated.protTev,
          protDor: updated.protDor,

          medAltaVigilancia: updated.medAltaVigilancia,
          medAltaVigilanciaDesc: updated.medAltaVigilanciaDesc,

          curativo: updated.curativo,
          metasDiarias: updated.metasDiarias,
          enfermeiraResp: updated.enfermeiraResp,
          tecnicosResp: updated.tecnicosResp,

          updatedAt: updated.updatedAt,
        } as Prisma.InputJsonValue,

        diff: diff as Prisma.InputJsonValue,
      },
    });

    await writeAudit({
      action: "UPDATE",
      entity: "Plantao",
      entityId: updated.id,

      userId: req.user!.id,

      ip: req.ip,
      userAgent: req.headers["user-agent"],

      diff: {
        alteradoEm: new Date(),

        alteradoPor: {
          id: req.user!.id,
          nome: req.user!.fullName,
          usuario: req.user!.username,
        },

        alteracoes: diff,
      },

      message: `Plantão atualizado por ${req.user!.fullName}`,

      plantaoId: updated.id,
    });

    return res.json({
      ok: true,
      item: updated,
    });
  } catch (e) {
    next(e);
  }
});

plantaoRouter.patch("/:id/alta", async (req, res, next) => {
  try {
    const body = z
      .object({
        motivoAlta: z.string().min(1, "Motivo da alta é obrigatório."),
      })
      .parse(req.body);

    const before = await prisma.plantao.findUnique({
      where: {
        id: req.params.id,
      },

      include: {
        setor: true,
      },
    });

    if (!before || before.deletedAt) {
      throw new HttpError(404, "Plantão não encontrado.");
    }

    const updated = await prisma.plantao.update({
      where: {
        id: req.params.id,
      },

      data: {
        status: "ALTA",

        observacoes: before.observacoes
          ? `${before.observacoes}\n\n[ALTA]\nMotivo: ${body.motivoAlta}`
          : `[ALTA]\nMotivo: ${body.motivoAlta}`,
      },

      include: {
        setor: true,
      },
    });

    const diff = {
      status: {
        antes: before.status,
        depois: "ALTA",
      },

      motivoAlta: body.motivoAlta,

      setor: {
        id: before.setorId,
        nome: before.setor?.nome ?? null,
      },

      alta: {
        data: new Date(),
        usuario: {
          id: req.user!.id,
          nome: req.user!.fullName,
          username: req.user!.username,
        },
      },
    };

    await prisma.plantaoVersion.create({
      data: {
        plantaoId: before.id,

        changedById: req.user!.id,
        changedByName: req.user!.fullName,
        changedByUser: req.user!.username,

        versionData: {
          id: updated.id,

          atendimento: updated.atendimento,
          paciente: updated.paciente,
          prontuario: updated.prontuario,
          leito: updated.leito,
          convenio: updated.convenio,

          dtNascimento: updated.dtNascimento,
          idade: updated.idade,

          alergia: updated.alergia,
          alergiaDesc: updated.alergiaDesc,

          dataPlantao: updated.dataPlantao,
          turno: updated.turno,

          setorId: updated.setorId,
          posto: updated.posto,

          cuidados: updated.cuidados,
          avaliacoes: updated.avaliacoes,

          examesConcluidos: updated.examesConcluidos,
          examesPendentes: updated.examesPendentes,

          comorbidades: updated.comorbidades,

          hd: updated.hd,

          ampHas: updated.ampHas,
          ampDm: updated.ampDm,
          ampOutros: updated.ampOutros,
          ampOutrosDesc: updated.ampOutrosDesc,

          atbAtivo: updated.atbAtivo,
          atbQual: updated.atbQual,
          atbDose: updated.atbDose,

          peleStatus: updated.peleStatus,

          tipoDieta: updated.tipoDieta,
          diureseTipo: updated.diureseTipo,
          evacuacaoPresente: updated.evacuacaoPresente,

          dispAvp: updated.dispAvp,
          dispAvpDesc: updated.dispAvpDesc,
          dispCvc: updated.dispCvc,
          dispCvcDesc: updated.dispCvcDesc,
          dispSng: updated.dispSng,
          dispSngDesc: updated.dispSngDesc,
          dispSne: updated.dispSne,
          dispSneDesc: updated.dispSneDesc,
          dispDreno: updated.dispDreno,
          dispDrenoDesc: updated.dispDrenoDesc,
          dispSvd: updated.dispSvd,
          dispSvdDesc: updated.dispSvdDesc,

          observacoes: updated.observacoes,
          evolucao: updated.evolucao,

          pendPrescricao: updated.pendPrescricao,
          pendAvaliacaoEspec: updated.pendAvaliacaoEspec,
          pendAvaliacaoEspecDesc: updated.pendAvaliacaoEspecDesc,
          pendExame: updated.pendExame,
          pendExameDesc: updated.pendExameDesc,
          pendTransferencia: updated.pendTransferencia,

          descricao: updated.descricao,

          prioridade: updated.prioridade,
          status: updated.status,
          grauDependencia: updated.grauDependencia,

          medico: updated.medico,
          dtAdmissao: updated.dtAdmissao,

          nivelConsciencia: updated.nivelConsciencia,
          respiracao: updated.respiracao,
          fisioterapia: updated.fisioterapia,

          peleLpp: updated.peleLpp,
          peleLppGrau: updated.peleLppGrau,
          peleLppLocal: updated.peleLppLocal,

          segPulseira: updated.segPulseira,
          segRiscoQueda: updated.segRiscoQueda,
          segRiscoBronco: updated.segRiscoBronco,
          segGrades: updated.segGrades,
          segRiscoFlebite: updated.segRiscoFlebite,
          segRiscoLpp: updated.segRiscoLpp,

          protNews: updated.protNews,
          protSepse: updated.protSepse,
          protAvc: updated.protAvc,
          protDorToracica: updated.protDorToracica,
          protTev: updated.protTev,
          protDor: updated.protDor,

          medAltaVigilancia: updated.medAltaVigilancia,
          medAltaVigilanciaDesc: updated.medAltaVigilanciaDesc,

          curativo: updated.curativo,
          metasDiarias: updated.metasDiarias,
          enfermeiraResp: updated.enfermeiraResp,
          tecnicosResp: updated.tecnicosResp,

          alta: {
            motivo: body.motivoAlta,
            data: new Date(),
            usuario: {
              id: req.user!.id,
              nome: req.user!.fullName,
              username: req.user!.username,
            },
          },

          updatedAt: updated.updatedAt,
        } as Prisma.InputJsonValue,

        diff: diff as Prisma.InputJsonValue,
      },
    });

    await writeAudit({
      action: "UPDATE",
      entity: "Plantao",
      entityId: updated.id,

      userId: req.user!.id,

      ip: req.ip,
      userAgent: req.headers["user-agent"],

      diff: {
        alteradoEm: new Date(),

        alteradoPor: {
          id: req.user!.id,
          nome: req.user!.fullName,
          usuario: req.user!.username,
        },

        alteracoes: diff,
      },

      message: `Alta registrada para o paciente ${updated.paciente}`,

      plantaoId: updated.id,
    });

    return res.json({
      ok: true,
      item: updated,
    });
  } catch (e) {
    next(e);
  }
});

plantaoRouter.delete(
  "/:id",
  requireRole("ADMIN"),

  async (req, res, next) => {
    try {
      const p = await prisma.plantao.findUnique({
        where: {
          id: req.params.id,
        },
      });

      if (!p || p.deletedAt) {
        throw new HttpError(404, "Plantão não encontrado.");
      }

      await prisma.plantao.update({
        where: {
          id: req.params.id,
        },

        data: {
          deletedAt: new Date(),
        },
      });

      await writeAudit({
        action: "DELETE",
        entity: "Plantao",
        entityId: p.id,

        userId: req.user!.id,

        ip: req.ip,
        userAgent: req.headers["user-agent"],

        plantaoId: p.id,
      });

      return res.json({
        ok: true,
      });
    } catch (e) {
      next(e);
    }
  }
);