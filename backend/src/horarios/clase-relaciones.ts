import { Prisma } from '@prisma/client';

/** Relaciones que acompañan a cada clase devuelta por la API de horarios. */
export const INCLUDE_RELACIONES = {
  inscripcion: {
    select: {
      id: true,
      nombrePlan: true,
      horasViaPublica: true,
      horasCircuito: true,
    },
  },
  alumno: { select: { id: true, nombre: true, tipo: true, telefono: true } },
  solicitudLibre: { select: { id: true, clasesSolicitadas: true } },
  instructor: { select: { id: true, nombre: true } },
  vehiculo: { select: { id: true, placa: true } },
  // Para que ClaseFormModal pueda prellenar nivel/observaciones al reabrir una clase que ya
  // tiene evaluación (p. ej. un admin corrigiéndola desde Horarios, no solo el instructor).
  evaluacion: {
    select: {
      nivel: true,
      observaciones: true,
      logros: true,
      porMejorar: true,
      proximaClase: true,
    },
  },
} satisfies Prisma.ClaseInclude;
