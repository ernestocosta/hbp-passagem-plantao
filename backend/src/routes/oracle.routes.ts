import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAba } from "../middleware/auth";
import {
  fetchAtendimentoMV,
  fetchInternadosPorUnidade,
  fetchSbarEnfermagem,
  fetchMedicacaoAltaVigilancia,
} from "../oracle/mvService";
import { isOracleEnabled } from "../oracle/oraclePool";
import { HttpError } from "../middleware/errorHandler";

export const oracleRouter = Router();
oracleRouter.use(requireAuth, requireAba("passagem"));

oracleRouter.get("/atendimento/:numero", async (req, res, next) => {
  try {
    if (!isOracleEnabled()) throw new HttpError(503, "Integração Oracle indisponível.");
    const { numero } = z.object({ numero: z.string().regex(/^\d+$/) }).parse(req.params);
    const data = await fetchAtendimentoMV(numero);
    if (!data) return res.status(404).json({ ok: false, message: "Atendimento não encontrado." });
    res.json({ ok: true, data });
  } catch (e) { next(e); }
});

// Sugestão pré-preenchida de pele/dieta/eliminações/dispositivos/riscos/NEWS,
// extraída do documento clínico SBAR mais recente do atendimento (texto
// livre da enfermagem, ~1x/dia). É só sugestão — o frontend mostra o texto
// original e a enfermagem decide se aplica ou não em cada campo.
oracleRouter.get("/atendimento/:numero/sbar", async (req, res, next) => {
  try {
    if (!isOracleEnabled()) throw new HttpError(503, "Integração Oracle indisponível.");
    const { numero } = z.object({ numero: z.string().regex(/^\d+$/) }).parse(req.params);
    const data = await fetchSbarEnfermagem(numero);
    if (!data) return res.status(404).json({ ok: false, message: "Nenhum SBAR encontrado para este atendimento." });
    res.json({ ok: true, data });
  } catch (e) { next(e); }
});

// Medicamentos de alta vigilância ativos na prescrição do atendimento —
// vem do catálogo estruturado do MV (EMPRESA_PRODUTO.SN_ALTA_VIGILANCIA),
// não de texto livre. Retorna lista vazia (não 404) quando não há nenhum
// medicamento de alta vigilância ativo — isso é um estado normal.
oracleRouter.get("/atendimento/:numero/alta-vigilancia", async (req, res, next) => {
  try {
    if (!isOracleEnabled()) throw new HttpError(503, "Integração Oracle indisponível.");
    const { numero } = z.object({ numero: z.string().regex(/^\d+$/) }).parse(req.params);
    const data = await fetchMedicacaoAltaVigilancia(numero);
    res.json({ ok: true, data });
  } catch (e) { next(e); }
});

// Lista os pacientes internados numa unidade do MV (CD_UNID_INT), usada pela
// tela de "Nova passagem" por ala/posto.
oracleRouter.get("/unidade/:cdUnidInt/internados", async (req, res, next) => {
  try {
    if (!isOracleEnabled()) throw new HttpError(503, "Integração Oracle indisponível.");
    const { cdUnidInt } = z.object({ cdUnidInt: z.string().regex(/^\d+$/) }).parse(req.params);
    const data = await fetchInternadosPorUnidade(Number(cdUnidInt));
    res.json({ ok: true, data });
  } catch (e) { next(e); }
});