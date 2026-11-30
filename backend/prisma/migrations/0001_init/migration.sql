-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'SUPERVISOR', 'OPERADOR');
CREATE TYPE "Turno" AS ENUM ('MANHA', 'TARDE', 'NOITE');
CREATE TYPE "Prioridade" AS ENUM ('BAIXA', 'MEDIA', 'ALTA', 'CRITICA');
CREATE TYPE "StatusPaciente" AS ENUM ('ESTAVEL', 'INSTAVEL', 'AGUARDANDO', 'ALTA');
CREATE TYPE "NivelConsciencia" AS ENUM ('COTE', 'VIGIL', 'DESORIENTADO', 'SEDADO');
CREATE TYPE "GrauDependencia" AS ENUM ('MINIMOS', 'INTERMEDIARIOS', 'ALTA_DEPENDENCIA');
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'LOGIN_FAIL');

-- CreateTable User
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "fullName" TEXT NOT NULL,
    "passwordHash" TEXT,
    "source" TEXT NOT NULL DEFAULT 'LOCAL',
    "role" "Role" NOT NULL DEFAULT 'OPERADOR',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_username_idx" ON "User"("username");

-- CreateTable Session
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "ip" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateTable Setor
CREATE TABLE "Setor" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Setor_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Setor_codigo_key" ON "Setor"("codigo");

-- CreateTable SetorOnUser
CREATE TABLE "SetorOnUser" (
    "userId" TEXT NOT NULL,
    "setorId" TEXT NOT NULL,
    CONSTRAINT "SetorOnUser_pkey" PRIMARY KEY ("userId","setorId")
);

-- CreateTable Plantao (completo)
CREATE TABLE "Plantao" (
    "id" TEXT NOT NULL,
    "dataPlantao" DATE NOT NULL,
    "turno" "Turno" NOT NULL,
    "setorId" TEXT NOT NULL,
    "posto" TEXT,
    "atendimento" TEXT NOT NULL,
    "paciente" TEXT NOT NULL,
    "prontuario" TEXT,
    "leito" TEXT,
    "convenio" TEXT,
    "dtNascimento" DATE,
    "idade" INTEGER,
    "medico" TEXT,
    "dtAdmissao" DATE,
    "prioridade" "Prioridade",
    "status" "StatusPaciente",
    "grauDependencia" "GrauDependencia",
    "alergia" BOOLEAN NOT NULL DEFAULT false,
    "alergiaDesc" TEXT,
    "nivelConsciencia" "NivelConsciencia",
    "respiracao" TEXT,
    "fisioterapia" TEXT,
    "cuidados" TEXT,
    "avaliacoes" TEXT,
    "examesConcluidos" TEXT,
    "examesPendentes" TEXT,
    "comorbidades" TEXT,
    "hd" TEXT,
    "atb" TEXT,
    "pele" TEXT,
    "peleLpp" BOOLEAN NOT NULL DEFAULT false,
    "peleLppGrau" TEXT,
    "peleLppLocal" TEXT,
    "tipoDieta" TEXT,
    "diurese" TEXT,
    "evacuacoes" TEXT,
    "dispositivos" TEXT,
    "segPulseira" BOOLEAN NOT NULL DEFAULT false,
    "segQuadroId" BOOLEAN NOT NULL DEFAULT false,
    "segRiscoQueda" BOOLEAN NOT NULL DEFAULT false,
    "segRiscoBronco" BOOLEAN NOT NULL DEFAULT false,
    "segGrades" BOOLEAN NOT NULL DEFAULT false,
    "segRiscoFlebite" BOOLEAN NOT NULL DEFAULT false,
    "protNews" BOOLEAN NOT NULL DEFAULT false,
    "protSepse" BOOLEAN NOT NULL DEFAULT false,
    "protAvc" BOOLEAN NOT NULL DEFAULT false,
    "protDorToracica" BOOLEAN NOT NULL DEFAULT false,
    "medAltaVigilancia" BOOLEAN NOT NULL DEFAULT false,
    "medAltaVigilanciaDesc" TEXT,
    "curativo" TEXT,
    "metasDiarias" TEXT,
    "enfermeiraResp" TEXT,
    "tecnicosResp" TEXT,
    "observacoes" TEXT,
    "evolucao" TEXT,
    "pendencias" TEXT,
    "descricao" TEXT,
    "criadoPorId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Plantao_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Plantao_setorId_dataPlantao_idx" ON "Plantao"("setorId", "dataPlantao");
CREATE INDEX "Plantao_atendimento_idx" ON "Plantao"("atendimento");
CREATE INDEX "Plantao_deletedAt_idx" ON "Plantao"("deletedAt");

-- CreateTable PlantaoVersion
CREATE TABLE "PlantaoVersion" (
    "id" TEXT NOT NULL,
    "plantaoId" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedByName" TEXT,
    "changedByUser" TEXT,
    "versionData" JSONB NOT NULL,
    "diff" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlantaoVersion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PlantaoVersion_plantaoId_idx" ON "PlantaoVersion"("plantaoId");
CREATE INDEX "PlantaoVersion_changedById_idx" ON "PlantaoVersion"("changedById");
CREATE INDEX "PlantaoVersion_createdAt_idx" ON "PlantaoVersion"("createdAt");

-- CreateTable Anexo
CREATE TABLE "Anexo" (
    "id" TEXT NOT NULL,
    "plantaoId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Anexo_pkey" PRIMARY KEY ("id")
);

-- CreateTable AuditLog
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "userId" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "diff" JSONB,
    "message" TEXT,
    "plantaoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SetorOnUser" ADD CONSTRAINT "SetorOnUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SetorOnUser" ADD CONSTRAINT "SetorOnUser_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Plantao" ADD CONSTRAINT "Plantao_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Plantao" ADD CONSTRAINT "Plantao_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlantaoVersion" ADD CONSTRAINT "PlantaoVersion_plantaoId_fkey" FOREIGN KEY ("plantaoId") REFERENCES "Plantao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlantaoVersion" ADD CONSTRAINT "PlantaoVersion_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Anexo" ADD CONSTRAINT "Anexo_plantaoId_fkey" FOREIGN KEY ("plantaoId") REFERENCES "Plantao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_plantaoId_fkey" FOREIGN KEY ("plantaoId") REFERENCES "Plantao"("id") ON DELETE SET NULL ON UPDATE CASCADE;