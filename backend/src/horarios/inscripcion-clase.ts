import { BadRequestException } from '@nestjs/common';
import { EstadoClase, Prisma, TipoPractica } from '@prisma/client';
import { bloquearInscripcion } from '../pagos/bloquear-inscripcion';

/** Reserva horas dentro de la misma transacción que guarda la clase. */
export async function inscripcionParaClase(
  tx: Prisma.TransactionClient,
  datos: {
    academiaId: string;
    alumnoId: string;
    inscripcionId?: string;
    horaInicio: Date;
    horaFin: Date;
    tipoPractica?: TipoPractica;
    excluirClaseId?: string;
  },
) {
  const candidatas = await tx.inscripcion.findMany({
    where: {
      academiaId: datos.academiaId,
      alumnoId: datos.alumnoId,
      estado: 'ACTIVA',
      activo: true,
      id: datos.inscripcionId,
    },
    orderBy: { fechaInicio: 'asc' },
  });
  if (candidatas.length !== 1)
    throw new BadRequestException(
      candidatas.length
        ? 'Selecciona la inscripción que corresponde a esta clase'
        : 'El alumno no tiene esa inscripción activa',
    );
  const id = candidatas[0].id;
  await bloquearInscripcion(tx, id);
  const inscripcion = await tx.inscripcion.findUniqueOrThrow({ where: { id } });
  if (
    inscripcion.estado !== 'ACTIVA' ||
    !inscripcion.activo ||
    inscripcion.alumnoId !== datos.alumnoId
  )
    throw new BadRequestException(
      'La inscripción ya no está activa para este alumno',
    );
  if (datos.horaInicio < inscripcion.fechaInicio)
    throw new BadRequestException(
      'La clase no puede ser anterior al inicio del plan',
    );
  const tipo = datos.tipoPractica ?? TipoPractica.VIA_PUBLICA;
  const clases = await tx.clase.findMany({
    where: {
      inscripcionId: id,
      estado: { in: ['PROGRAMADA', 'COMPLETADA'] },
      tipoPractica: tipo,
      id: datos.excluirClaseId ? { not: datos.excluirClaseId } : undefined,
    },
  });
  const usadas = clases.reduce(
    (n, c) => n + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
    0,
  );
  const contratadas =
    tipo === TipoPractica.CIRCUITO
      ? inscripcion.horasCircuito
      : inscripcion.horasViaPublica;
  if (
    usadas + (datos.horaFin.getTime() - datos.horaInicio.getTime()) / 3600000 >
    contratadas
  )
    throw new BadRequestException(
      'No quedan suficientes horas de esta práctica en la inscripción seleccionada',
    );
  return id;
}

/**
 * Tras completar una clase: si la inscripción ya consumió todas sus horas y no le quedan clases
 * programadas, se marca FINALIZADA.
 */
export async function finalizarInscripcionSiCompleta(
  tx: Prisma.TransactionClient,
  inscripcionId: string,
) {
  const inscripcion = await tx.inscripcion.findUniqueOrThrow({
    where: { id: inscripcionId },
  });
  const clases = await tx.clase.findMany({ where: { inscripcionId } });
  const realizadas = clases
    .filter((c) => c.estado === EstadoClase.COMPLETADA)
    .reduce(
      (n, c) => n + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
      0,
    );
  if (
    inscripcion.estado === 'ACTIVA' &&
    realizadas >= inscripcion.horasViaPublica + inscripcion.horasCircuito &&
    !clases.some((c) => c.estado === EstadoClase.PROGRAMADA)
  )
    await tx.inscripcion.update({
      where: { id: inscripcion.id },
      data: { estado: 'FINALIZADA', activo: false },
    });
}
