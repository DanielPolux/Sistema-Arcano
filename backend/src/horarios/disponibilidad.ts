import { BadRequestException } from '@nestjs/common';
import { EstadoClase, Prisma } from '@prisma/client';
import {
  bloquesDelDia,
  bloquesFuturosDelDia,
  inicioDeSemana,
  rangoDelDia,
  seTraslapan,
} from './horario-laboral';

/**
 * Consultas de disponibilidad de horarios: choques entre clases, horas que le quedan a un alumno,
 * huecos libres de un día y elección automática de instructor.
 */

type Db = Prisma.TransactionClient;

const NO_CANCELADA = { not: EstadoClase.CANCELADA };

/** Revisa que instructor/vehículo/alumno no tengan ya una clase que se traslape con el rango dado. */
export async function validarSinTraslape(
  db: Db,
  params: {
    instructorId: string;
    vehiculoId?: string;
    alumnoId?: string; // ausente para un alumno libre nuevo: todavía no tiene clases
    horaInicio: Date;
    horaFin: Date;
  },
  excluirClaseId?: string,
) {
  const overlapWhere = (
    campo: 'instructorId' | 'vehiculoId' | 'alumnoId',
    valor: string,
  ) => ({
    [campo]: valor,
    estado: NO_CANCELADA,
    ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
    horaInicio: { lt: params.horaFin },
    horaFin: { gt: params.horaInicio },
  });

  const [chocaInstructor, chocaAlumno, chocaVehiculo] = await Promise.all([
    db.clase.findFirst({
      where: overlapWhere('instructorId', params.instructorId),
    }),
    params.alumnoId
      ? db.clase.findFirst({ where: overlapWhere('alumnoId', params.alumnoId) })
      : Promise.resolve(null),
    params.vehiculoId
      ? db.clase.findFirst({
          where: overlapWhere('vehiculoId', params.vehiculoId),
        })
      : Promise.resolve(null),
  ]);

  if (chocaInstructor)
    throw new BadRequestException(
      'El instructor ya tiene una clase en ese horario',
    );
  if (chocaAlumno)
    throw new BadRequestException(
      'El alumno ya tiene una clase en ese horario',
    );
  if (chocaVehiculo)
    throw new BadRequestException(
      'El vehículo ya está asignado en ese horario',
    );
}

/**
 * Horas contratadas (suma de planes de inscripciones activas) vs. horas ya usadas
 * (clases COMPLETADA + PROGRAMADA, para no dejar agendar más de lo contratado).
 */
export async function calcularHorasDisponibles(
  db: Db,
  alumnoId: string,
): Promise<{ contratadas: number; disponibles: number }> {
  const [inscripcionesActivas, clasesDelAlumno] = await Promise.all([
    db.inscripcion.findMany({
      where: { alumnoId, activo: true },
      select: { horasViaPublica: true, horasCircuito: true },
    }),
    db.clase.findMany({
      where: {
        alumnoId,
        estado: { in: [EstadoClase.COMPLETADA, EstadoClase.PROGRAMADA] },
        inscripcion: { estado: 'ACTIVA', activo: true },
      },
      select: { horaInicio: true, horaFin: true },
    }),
  ]);

  const contratadas = inscripcionesActivas.reduce(
    (acc, i) => acc + i.horasViaPublica + i.horasCircuito,
    0,
  );
  const minutosUsados = clasesDelAlumno.reduce(
    (acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000,
    0,
  );
  return { contratadas, disponibles: contratadas - minutosUsados / 60 };
}

/**
 * Bloques de 2 horas libres para un alumno en un día: el alumno no debe tener clase ya en ese
 * horario, y debe existir al menos un instructor sin choque.
 */
export async function huecosDelDia(
  db: Db,
  academiaId: string,
  alumnoId: string,
  fecha: Date,
) {
  const { inicioDia, finDia } = rangoDelDia(fecha);
  const [clasesDelDia, instructores] = await Promise.all([
    db.clase.findMany({
      where: {
        academiaId,
        horaInicio: { gte: inicioDia, lt: finDia },
        estado: NO_CANCELADA,
      },
      select: {
        instructorId: true,
        alumnoId: true,
        horaInicio: true,
        horaFin: true,
      },
    }),
    db.instructor.findMany({
      where: { academiaId, activo: true },
      select: { id: true },
    }),
  ]);

  const huecos: {
    horaInicio: Date;
    horaFin: Date;
    instructoresDisponibles: number;
  }[] = [];

  for (const { horaInicio, horaFin } of bloquesFuturosDelDia(inicioDia)) {
    const choca = (c: { horaInicio: Date; horaFin: Date }) =>
      seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin);

    const alumnoOcupado = clasesDelDia.some(
      (c) => c.alumnoId === alumnoId && choca(c),
    );
    if (alumnoOcupado) continue;

    const instructoresDisponibles = instructores.filter(
      (i) => !clasesDelDia.some((c) => c.instructorId === i.id && choca(c)),
    ).length;
    if (instructoresDisponibles === 0) continue;

    huecos.push({ horaInicio, horaFin, instructoresDisponibles });
  }

  return huecos;
}

/**
 * Horas de inicio libres el día dado para el alumno/instructor/vehículo ya elegidos (los que se
 * hayan pasado). `excluirClaseId` se usa al editar, para que la clase no choque consigo misma.
 */
export async function horasLibresDelDia(
  db: Db,
  academiaId: string,
  fecha: Date,
  filtros: { alumnoId?: string; instructorId?: string; vehiculoId?: string },
  excluirClaseId?: string,
): Promise<number[]> {
  const { inicioDia, finDia } = rangoDelDia(fecha);
  const clasesDelDia = await db.clase.findMany({
    where: {
      academiaId,
      horaInicio: { gte: inicioDia, lt: finDia },
      estado: NO_CANCELADA,
      ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
    },
    select: {
      alumnoId: true,
      instructorId: true,
      vehiculoId: true,
      horaInicio: true,
      horaFin: true,
    },
  });

  return bloquesDelDia(inicioDia)
    .filter(
      ({ horaInicio, horaFin }) =>
        !clasesDelDia.some(
          (c) =>
            seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin) &&
            ((!!filtros.alumnoId && c.alumnoId === filtros.alumnoId) ||
              (!!filtros.instructorId &&
                c.instructorId === filtros.instructorId) ||
              (!!filtros.vehiculoId && c.vehiculoId === filtros.vehiculoId)),
        ),
    )
    .map((b) => b.hora);
}

/**
 * Entre los instructores activos libres en el rango, el que tenga menos clases (no canceladas)
 * esa semana — balanceo de carga simple para agendarRapido.
 */
export async function elegirInstructorLibre(
  db: Db,
  academiaId: string,
  horaInicio: Date,
  horaFin: Date,
) {
  const instructores = await db.instructor.findMany({
    where: { academiaId, activo: true },
  });
  if (instructores.length === 0)
    throw new BadRequestException(
      'No hay instructores activos en esta academia',
    );

  const ocupados = await db.clase.findMany({
    where: {
      instructorId: { in: instructores.map((i) => i.id) },
      estado: NO_CANCELADA,
      horaInicio: { lt: horaFin },
      horaFin: { gt: horaInicio },
    },
    select: { instructorId: true },
  });
  const ocupadosIds = new Set(ocupados.map((o) => o.instructorId));
  const libres = instructores.filter((i) => !ocupadosIds.has(i.id));
  if (libres.length === 0)
    throw new BadRequestException(
      'No hay instructores disponibles en ese horario',
    );

  const lunes = inicioDeSemana(horaInicio);
  const lunesSiguiente = new Date(lunes);
  lunesSiguiente.setDate(lunesSiguiente.getDate() + 7);

  const cargaSemana = await db.clase.groupBy({
    by: ['instructorId'],
    where: {
      instructorId: { in: libres.map((i) => i.id) },
      estado: NO_CANCELADA,
      horaInicio: { gte: lunes, lt: lunesSiguiente },
    },
    _count: { _all: true },
  });
  const cargaPorInstructor = new Map(
    cargaSemana.map((c) => [c.instructorId, c._count._all]),
  );
  libres.sort(
    (a, b) =>
      (cargaPorInstructor.get(a.id) ?? 0) - (cargaPorInstructor.get(b.id) ?? 0),
  );
  return libres[0];
}
