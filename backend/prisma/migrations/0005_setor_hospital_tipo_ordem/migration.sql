-- Agrupamento da tela de alas por hospital/tipo, ordem de exibição e corte
-- automático de posto pelo número do leito (Posto 1 = leito <= postoCorte).
ALTER TABLE "Setor" ADD COLUMN "hospital" TEXT;
ALTER TABLE "Setor" ADD COLUMN "tipo" TEXT;
ALTER TABLE "Setor" ADD COLUMN "ordem" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Setor" ADD COLUMN "postoCorte" INTEGER;
