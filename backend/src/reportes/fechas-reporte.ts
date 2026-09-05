import { BadRequestException } from '@nestjs/common';
import { fechaPago } from '../pagos/fecha-pago';

export function rangoReporte(desde: string, hasta: string, calendario = false) {
  fechaPago(desde);
  fechaPago(hasta);
  if (desde > hasta)
    throw new BadRequestException(
      'La fecha inicial no puede ser posterior a la final',
    );
  const inicio = calendario
    ? fechaPago(desde)
    : new Date(`${desde}T00:00:00-05:00`);
  const fin = calendario
    ? fechaPago(hasta)
    : new Date(`${hasta}T00:00:00-05:00`);
  return { gte: inicio, lt: new Date(fin.getTime() + 86400000) };
}
export function validarRangoInstantes(desde: Date, hasta: Date) {
  if (
    !Number.isFinite(desde.getTime()) ||
    !Number.isFinite(hasta.getTime()) ||
    desde > hasta
  )
    throw new BadRequestException('Indica un rango de fechas válido');
}
export function fechaLima(fecha: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(fecha);
}
export function fechaTexto(fecha: Date, calendario = false) {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: calendario ? 'UTC' : 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(calendario
      ? {}
      : { hour: '2-digit', minute: '2-digit', hour12: false }),
  }).format(fecha);
}
