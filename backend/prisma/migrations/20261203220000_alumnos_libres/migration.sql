-- CreateEnum
CREATE TYPE "TipoAlumno" AS ENUM ('REGULAR', 'LIBRE');

-- AlterTable
ALTER TABLE "alumnos" ADD COLUMN     "tipo" "TipoAlumno" NOT NULL DEFAULT 'REGULAR';

-- AlterTable
ALTER TABLE "clases" ADD COLUMN     "solicitudLibreId" TEXT;

-- CreateTable
CREATE TABLE "solicitudes_libres" (
    "id" TEXT NOT NULL,
    "clasesSolicitadas" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "academiaId" TEXT NOT NULL,
    "alumnoId" TEXT NOT NULL,

    CONSTRAINT "solicitudes_libres_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "solicitudes_libres_alumnoId_idx" ON "solicitudes_libres"("alumnoId");

-- CreateIndex
CREATE INDEX "clases_solicitudLibreId_idx" ON "clases"("solicitudLibreId");

-- AddForeignKey
ALTER TABLE "solicitudes_libres" ADD CONSTRAINT "solicitudes_libres_academiaId_fkey" FOREIGN KEY ("academiaId") REFERENCES "academias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_libres" ADD CONSTRAINT "solicitudes_libres_alumnoId_fkey" FOREIGN KEY ("alumnoId") REFERENCES "alumnos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clases" ADD CONSTRAINT "clases_solicitudLibreId_fkey" FOREIGN KEY ("solicitudLibreId") REFERENCES "solicitudes_libres"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

