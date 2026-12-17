import { EstadoClase, Prisma } from '@prisma/client';
import { DURACION_BLOQUE_HORAS } from './horario-laboral';

/**
 * Agrega a cada clase su posición dentro de su plan o pedido libre ("clase 3 de 5"), para la
 * etiqueta del calendario. El total es lo contratado en clases de 2h (horas del plan / 2) o las
 * clases que pidió el alumno libre; la posición cuenta solo las PROGRAMADA/COMPLETADA (las que
 * ocupan horas, mismo criterio que inscripcionParaClase/validarCupoSolicitud) en orden de fecha,
 * mirando todas las clases del plan y no solo las de la semana pedida. Canceladas / no asistió,
 * o clases históricas sin plan, quedan sin número (null).
 *
 * Si una clase tiene `numeroManual` (fijado desde Programación), toma ese número y las
 * siguientes del mismo plan continúan desde ahí (n+1, n+2…). Igual con `totalManual`: fija el
 * "de M" de esa clase y de las siguientes del mismo plan.
 */
export async function numerarClases<
  T extends {
    id: string;
    estado: EstadoClase;
    inscripcionId: string | null;
    solicitudLibreId: string | null;
    inscripcion: { horasViaPublica: number; horasCircuito: number } | null;
    solicitudLibre: { clasesSolicitadas: number } | null;
  },
>(db: Prisma.TransactionClient, clases: T[]) {
  const inscripcionIds = [
    ...new Set(clases.map((c) => c.inscripcionId).filter((x) => x !== null)),
  ];
  const solicitudIds = [
    ...new Set(clases.map((c) => c.solicitudLibreId).filter((x) => x !== null)),
  ];
  const sinNumero = { numeroClase: null, totalClases: null };
  if (!inscripcionIds.length && !solicitudIds.length)
    return clases.map((c) => ({ ...c, ...sinNumero }));

  const todas = await db.clase.findMany({
    where: {
      estado: { in: [EstadoClase.PROGRAMADA, EstadoClase.COMPLETADA] },
      OR: [
        { inscripcionId: { in: inscripcionIds } },
        { solicitudLibreId: { in: solicitudIds } },
      ],
    },
    select: {
      id: true,
      inscripcionId: true,
      solicitudLibreId: true,
      numeroManual: true,
      totalManual: true,
    },
    orderBy: [{ horaInicio: 'asc' }, { id: 'asc' }],
  });
  const posicion = new Map<string, number>();
  const totalFijado = new Map<string, number>();
  const vistasPorGrupo = new Map<string, number>();
  const totalPorGrupo = new Map<string, number>();
  for (const c of todas) {
    const grupo = c.inscripcionId ?? `libre:${c.solicitudLibreId}`;
    const n = c.numeroManual ?? (vistasPorGrupo.get(grupo) ?? 0) + 1;
    vistasPorGrupo.set(grupo, n);
    posicion.set(c.id, n);
    if (c.totalManual) totalPorGrupo.set(grupo, c.totalManual);
    const total = totalPorGrupo.get(grupo);
    if (total) totalFijado.set(c.id, total);
  }

  return clases.map((c) => {
    const numero = posicion.get(c.id);
    const total = totalFijado.has(c.id)
      ? totalFijado.get(c.id)!
      : c.solicitudLibre
        ? c.solicitudLibre.clasesSolicitadas
      : c.inscripcion
        ? Math.ceil(
            (c.inscripcion.horasViaPublica + c.inscripcion.horasCircuito) /
              DURACION_BLOQUE_HORAS,
          )
        : null;
    // Un número manual puede pasar del total contratado: se respeta y el total se ajusta.
    return numero && total
      ? { ...c, numeroClase: numero, totalClases: Math.max(total, numero) }
      : { ...c, ...sinNumero };
  });
}
