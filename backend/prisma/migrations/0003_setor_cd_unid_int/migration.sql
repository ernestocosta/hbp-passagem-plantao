-- Campo que liga um Setor (ala) do sistema à unidade de internação do
-- Oracle/MV (tabela LEITO.CD_UNID_INT / UNID_INT.DS_UNID_INT). Usado para
-- listar automaticamente os pacientes internados de uma ala direto do MV,
-- em vez de digitar o número de atendimento manualmente.
ALTER TABLE "Setor" ADD COLUMN "cdUnidInt" INTEGER;

-- Mapeamento confirmado com a base do MV/SoulMV do HBP (ago/2026):
--   ALA LUIZ DE CAMOES = 3
--   UTI - CLINICA I     = 16  (não confundir com UTI - CLINICA II = 29)
UPDATE "Setor" SET "cdUnidInt" = 3  WHERE "codigo" = 'CAMOES';
UPDATE "Setor" SET "cdUnidInt" = 16 WHERE "codigo" = 'UTI1';
