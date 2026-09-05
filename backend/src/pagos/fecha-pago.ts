import { BadRequestException } from '@nestjs/common';

/** Los pagos usan una fecha de negocio sin hora, almacenada a medianoche UTC. */
export function fechaPago(fecha?: string): Date {
  const valor =
    fecha ??
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor))
    throw new BadRequestException('La fecha debe tener formato AAAA-MM-DD');
  const resultado = new Date(`${valor}T00:00:00.000Z`);
  if (
    !Number.isFinite(resultado.getTime()) ||
    resultado.toISOString().slice(0, 10) !== valor
  )
    throw new BadRequestException('Fecha de pago inválida');
  return resultado;
}
