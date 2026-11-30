-- Ala passa a declarar explicitamente se usa a subdivisão em Postos
-- (Posto 1 / Posto 2 / ...). Antes isso era hardcoded para codigo = '9A'.
ALTER TABLE "Setor" ADD COLUMN "usaPostos" BOOLEAN NOT NULL DEFAULT false;

-- Preserva o comportamento atual: 9A já usava postos em produção.
UPDATE "Setor" SET "usaPostos" = true WHERE "codigo" = '9A';
