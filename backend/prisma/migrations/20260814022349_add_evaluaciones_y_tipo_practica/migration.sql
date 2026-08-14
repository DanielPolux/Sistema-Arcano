-- CreateEnum
CREATE TYPE "TipoPractica" AS ENUM ('VIA_PUBLICA', 'CIRCUITO');

-- CreateEnum
CREATE TYPE "NivelEvaluacion" AS ENUM ('INICIO', 'EN_PROGRESO', 'DOMINADO');

-- AlterTable
ALTER TABLE "clases" ADD COLUMN     "tipoPractica" "TipoPractica" NOT NULL DEFAULT 'VIA_PUBLICA';

-- CreateTable
CREATE TABLE "evaluaciones" (
    "id" TEXT NOT NULL,
    "nivel" "NivelEvaluacion" NOT NULL,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "claseId" TEXT NOT NULL,

    CONSTRAINT "evaluaciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "evaluaciones_claseId_key" ON "evaluaciones"("claseId");

-- AddForeignKey
ALTER TABLE "evaluaciones" ADD CONSTRAINT "evaluaciones_claseId_fkey" FOREIGN KEY ("claseId") REFERENCES "clases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
