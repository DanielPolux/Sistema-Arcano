CREATE TYPE "EstadoInscripcion" AS ENUM ('ACTIVA', 'FINALIZADA', 'CANCELADA');
ALTER TABLE "inscripciones" ADD COLUMN "estado" "EstadoInscripcion" NOT NULL DEFAULT 'ACTIVA', ADD COLUMN "nombrePlan" TEXT, ADD COLUMN "horasViaPublica" INTEGER, ADD COLUMN "horasCircuito" INTEGER;
UPDATE "inscripciones" i SET "nombrePlan" = p.nombre, "horasViaPublica" = p."horasViaPublica", "horasCircuito" = p."horasCircuito" FROM planes p WHERE p.id = i."planId";
UPDATE inscripciones SET estado = 'CANCELADA' WHERE activo = false;
ALTER TABLE inscripciones ALTER COLUMN "nombrePlan" SET NOT NULL, ALTER COLUMN "horasViaPublica" SET NOT NULL, ALTER COLUMN "horasCircuito" SET NOT NULL;
ALTER TABLE clases ADD COLUMN "inscripcionId" TEXT;
-- Solo asociar el historial cuando existe una única inscripción posible; no inventar vínculos ambiguos.
UPDATE clases c SET "inscripcionId" = i.id FROM inscripciones i WHERE i."alumnoId" = c."alumnoId" AND i."academiaId" = c."academiaId" AND (SELECT count(*) FROM inscripciones x WHERE x."alumnoId" = c."alumnoId" AND x."academiaId" = c."academiaId") = 1;
CREATE INDEX "clases_inscripcionId_idx" ON clases("inscripcionId");
ALTER TABLE clases ADD CONSTRAINT "clases_inscripcionId_fkey" FOREIGN KEY ("inscripcionId") REFERENCES inscripciones(id) ON DELETE RESTRICT ON UPDATE CASCADE;
