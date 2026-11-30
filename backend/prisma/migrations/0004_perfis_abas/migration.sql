-- Controle de acesso por abas: perfil (abas padrão) + exceções por usuário
-- (abasExtras liberadas além do perfil, abasBloqueadas tiradas mesmo que o
-- perfil tenha). ADMIN continua enxergando tudo, independente do perfil.
CREATE TABLE "Perfil" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "abas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "padrao" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Perfil_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Perfil_nome_key" ON "Perfil"("nome");

ALTER TABLE "User" ADD COLUMN "perfilId" TEXT;
ALTER TABLE "User" ADD COLUMN "abasExtras" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "abasBloqueadas" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "User_perfilId_idx" ON "User"("perfilId");

ALTER TABLE "User" ADD CONSTRAINT "User_perfilId_fkey"
    FOREIGN KEY ("perfilId") REFERENCES "Perfil"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Perfis iniciais. "Técnico de Enfermagem" é o padrão de quem entra pela
-- primeira vez vindo do MV, até o admin ajustar.
INSERT INTO "Perfil" ("id", "nome", "abas", "padrao", "updatedAt") VALUES
  ('5b1d2c3e-0001-4a00-8000-000000000001', 'Técnico de Enfermagem', ARRAY['passagem'], true, CURRENT_TIMESTAMP),
  ('5b1d2c3e-0001-4a00-8000-000000000002', 'Enfermeiro', ARRAY['dashboard','passagem','consulta'], false, CURRENT_TIMESTAMP),
  ('5b1d2c3e-0001-4a00-8000-000000000003', 'Supervisor', ARRAY['dashboard','passagem','consulta','admin_auditoria'], false, CURRENT_TIMESTAMP);

-- Preserva o acesso de quem já usa o sistema: OPERADOR via Dashboard,
-- Passagem e Consulta (= Enfermeiro); SUPERVISOR via também a Auditoria.
UPDATE "User" SET "perfilId" = '5b1d2c3e-0001-4a00-8000-000000000002' WHERE "role" = 'OPERADOR';
UPDATE "User" SET "perfilId" = '5b1d2c3e-0001-4a00-8000-000000000003' WHERE "role" = 'SUPERVISOR';
