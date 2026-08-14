-- Elimina Alumno.horasContratadas / horasTomadas: quedaron obsoletos desde que
-- Inscripcion + Plan son la fuente real de horas contratadas/disponibles
-- (ver HorariosService.calcularHorasDisponibles). No alimentan ningún cálculo real.
-- AlterTable
ALTER TABLE "alumnos" DROP COLUMN "horasContratadas",
DROP COLUMN "horasTomadas";
