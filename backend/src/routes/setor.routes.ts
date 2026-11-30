import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireAba } from "../middleware/auth";
import { writeAudit } from "../services/audit";
import { HttpError } from "../middleware/errorHandler";
import { fetchContagemInternadosPorUnidades } from "../oracle/mvService";
import { logger } from "../logger";
import { isOracleEnabled } from "../oracle/oraclePool";

export const setorRouter = Router();
setorRouter.use(requireAuth);

// Lista todas as alas cadastradas. O login é feito via MV (Oracle) e não
// existe conceito de vínculo usuário↔ala nesse fluxo, então o select "Setor"
// do cadastro e a navegação por pastas precisam enxergar todas as alas —
// o isolamento aqui é sobre os DADOS de cada ala/posto nunca se misturarem,
// não sobre restringir quem pode ver qual ala.
setorRouter.get("/", requireAba("passagem", "admin_setores"), async (req, res, next) => {
  try {
    // Por padrão só retorna setores ativos (o que some das telas quando o
    // admin desativa um setor). A tela de administração de setores manda
    // ?all=true pra enxergar também os desativados e poder reativá-los.
    const mostrarTodos = req.query.all === "true";
    const items = await prisma.setor.findMany({
      where: mostrarTodos ? {} : { active: true },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    });

    // "Críticos" continua vindo do Postgres — é uma classificação nossa
    // (prioridade da passagem), o MV não tem esse conceito.
    // "Pacientes ativos": pra setor já mapeado no MV (cdUnidInt), a contagem
    // vira quem está REALMENTE internado agora, direto do MV — não depende
    // de já existir passagem registrada. Setor ainda não mapeado (ou Oracle
    // fora do ar) cai no fallback antigo, contando pelas passagens já
    // registradas no nosso banco.
    const [ativosGrupoPostgres, criticosGrupo] = await Promise.all([
      prisma.plantao.groupBy({
        by: ["setorId"],
        where: { deletedAt: null, NOT: { status: "ALTA" } },
        _count: { _all: true },
      }),
      prisma.plantao.groupBy({
        by: ["setorId"],
        where: { deletedAt: null, prioridade: "CRITICA", NOT: { status: "ALTA" } },
        _count: { _all: true },
      }),
    ]);

    const ativosPorSetorPostgres = new Map(ativosGrupoPostgres.map((g) => [g.setorId, g._count._all]));
    const criticosPorSetor = new Map(criticosGrupo.map((g) => [g.setorId, g._count._all]));

    // Uma consulta só no Oracle pra todas as alas mapeadas (GROUP BY por
    // unidade). Se o Oracle falhar, todas caem no fallback do Postgres em vez
    // de quebrar a listagem.
    let ativosPorUnidadeMv = new Map<number, number>();
    const cdsMapeados = items.map((s) => s.cdUnidInt).filter((cd): cd is number => cd != null);
    if (cdsMapeados.length > 0 && isOracleEnabled()) {
      try {
        ativosPorUnidadeMv = await fetchContagemInternadosPorUnidades(cdsMapeados);
      } catch (err) {
        logger.warn({ err }, "Falha ao contar internados no MV — usando contagem do Postgres.");
      }
    }
    const ativosPorSetorMv = new Map(
      items
        .filter((s) => s.cdUnidInt != null && ativosPorUnidadeMv.has(s.cdUnidInt))
        .map((s) => [s.id, ativosPorUnidadeMv.get(s.cdUnidInt!)!] as const)
    );

    const withStats = items.map((setor) => ({
      ...setor,
      pacientesAtivos: ativosPorSetorMv.get(setor.id) ?? ativosPorSetorPostgres.get(setor.id) ?? 0,
      criticos: criticosPorSetor.get(setor.id) ?? 0,
    }));

    res.json({ ok: true, items: withStats });
  } catch (e) { next(e); }
});

const upsertSchema = z.object({
  codigo: z.string().min(1).max(20).regex(/^[A-Z0-9_-]+$/i),
  nome: z.string().min(1).max(120),
  descricao: z.string().max(500).optional().nullable(),
  active: z.boolean().optional().default(true),
  usaPostos: z.boolean().optional().default(false),
  // CD_UNID_INT do Oracle/MV — liga esta ala à listagem automática de
  // internados. null/ausente = ala ainda sem mapeamento (usa só busca manual).
  cdUnidInt: z.number().int().positive().optional().nullable(),
  hospital: z.string().trim().max(80).optional().nullable(),
  tipo: z.enum(["ALA", "UTI"]).optional().nullable(),
  ordem: z.number().int().min(0).max(9999).optional(),
  // Último nº de leito do Posto 1 (leito acima disso = Posto 2). null = posto na mão.
  postoCorte: z.number().int().positive().optional().nullable(),
});

// No Dom Luiz I nenhum setor é dividido em postos — a enfermagem trabalha
// com a ala inteira. Barra aqui também, não só na tela.
const HOSPITAL_SEM_POSTOS = "Dom Luiz I";
function validarPostos(hospital: string | null | undefined, usaPostos: boolean | undefined) {
  if (usaPostos && hospital === HOSPITAL_SEM_POSTOS) {
    throw new HttpError(400, `Setores do ${HOSPITAL_SEM_POSTOS} não usam postos.`);
  }
}

setorRouter.post("/", requireAba("admin_setores"), async (req, res, next) => {
  try {
    const data = upsertSchema.parse(req.body);
    validarPostos(data.hospital, data.usaPostos);
    const created = await prisma.setor.create({ data });
    await writeAudit({ action: "CREATE", entity: "Setor", entityId: created.id, userId: req.user!.id, ip: req.ip });
    res.status(201).json({ ok: true, item: created });
  } catch (e) { next(e); }
});

setorRouter.put("/:id", requireAba("admin_setores"), async (req, res, next) => {
  try {
    const data = upsertSchema.partial().parse(req.body);
    // Valida o estado final: a edição pode mandar só um dos dois campos.
    const atual = await prisma.setor.findUnique({ where: { id: req.params.id } });
    if (!atual) throw new HttpError(404, "Setor não encontrado.");
    validarPostos(
      data.hospital !== undefined ? data.hospital : atual.hospital,
      data.usaPostos !== undefined ? data.usaPostos : atual.usaPostos,
    );
    const updated = await prisma.setor.update({ where: { id: req.params.id }, data });
    await writeAudit({ action: "UPDATE", entity: "Setor", entityId: updated.id, userId: req.user!.id, ip: req.ip });
    res.json({ ok: true, item: updated });
  } catch (e) { next(e); }
});

setorRouter.get("/:id/plantoes", requireAba("passagem"), async (req, res, next) => {
  try {
    const { data, turno, posto } = req.query;
    const where: {
      setorId: string;
      deletedAt: null;
      dataPlantao?: Date;
      turno?: "MANHA" | "TARDE" | "NOITE";
      posto?: string;
    } = {
      setorId: req.params.id,
      deletedAt: null,
    };

    if (typeof data === "string" && data) where.dataPlantao = new Date(data);
    if (turno === "MANHA" || turno === "TARDE" || turno === "NOITE") where.turno = turno;
    if (typeof posto === "string" && posto) where.posto = posto;

    const items = await prisma.plantao.findMany({
      where,
      include: {
        criadoPor: { select: { id: true, username: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ ok: true, items });
  } catch (e) { next(e); }
});

// Resumo por posto dentro de uma ala — só contagens, nunca os registros dos
// pacientes. É o que a tela de navegação por pastas usa para montar a lista
// de Postos sem baixar dados de um posto que o operador ainda não abriu.
setorRouter.get("/:id/postos-resumo", requireAba("passagem"), async (req, res, next) => {
  try {
    const ativos = await prisma.plantao.findMany({
      where: { setorId: req.params.id, deletedAt: null, NOT: { status: "ALTA" } },
      select: { posto: true, prioridade: true },
    });

    // Agrupa pelo NÚMERO extraído do texto salvo, não pela string exata —
    // "POSTO 1" e "POSTO_1" (variações históricas) caem no mesmo posto 1
    // em vez de virarem contagens separadas.
    const porPosto = new Map<number, { total: number; criticos: number }>();
    for (const p of ativos) {
      const match = p.posto ? String(p.posto).match(/(\d+)/) : null;
      if (!match) continue;
      const numero = Number(match[1]);
      const atual = porPosto.get(numero) ?? { total: 0, criticos: 0 };
      atual.total += 1;
      if (p.prioridade === "CRITICA") atual.criticos += 1;
      porPosto.set(numero, atual);
    }

    const items = Array.from(porPosto.entries()).map(([numero, stats]) => ({
      posto: String(numero),
      ...stats,
    }));

    res.json({ ok: true, items });
  } catch (e) { next(e); }
});

setorRouter.delete("/:id", requireAba("admin_setores"), async (req, res, next) => {
  try {
    const count = await prisma.plantao.count({ where: { setorId: req.params.id, deletedAt: null } });
    if (count > 0) throw new HttpError(409, "Setor possui plantões. Inative em vez de excluir.");
    await prisma.setor.delete({ where: { id: req.params.id } });
    await writeAudit({ action: "DELETE", entity: "Setor", entityId: req.params.id, userId: req.user!.id, ip: req.ip });
    res.json({ ok: true });
  } catch (e) { next(e); }
});