import { BadRequestException } from '@nestjs/common';

// Horario laboral: de 05:00 a 23:00, sin refrigerio fijo (se puede programar de 13:00 a 14:00).
// Toda clase dura 2 horas exactas, así que las horas de inicio válidas son cada hora en punto
// dentro de esa ventana — se generan en vez de listarse a mano para que HORA_APERTURA/HORA_CIERRE
// sigan siendo la única fuente de verdad.
const HORA_APERTURA = 5; // 05:00
const HORA_CIERRE = 23; // 23:00 (la última clase empieza a las 21:00)
export const DURACION_BLOQUE_MINUTOS = 120;
export const DURACION_BLOQUE_HORAS = DURACION_BLOQUE_MINUTOS / 60;

function generarHorasInicioValidas(): number[] {
  const horas: number[] = [];
  for (
    let hora = HORA_APERTURA;
    hora + DURACION_BLOQUE_HORAS <= HORA_CIERRE;
    hora++
  ) {
    horas.push(hora);
  }
  return horas;
}

export const HORAS_INICIO_VALIDAS = generarHorasInicioValidas();

function formatoHora24(hora: number): string {
  return `${String(hora).padStart(2, '0')}:00`;
}

export function seTraslapan(
  aInicio: Date,
  aFin: Date,
  bInicio: Date,
  bFin: Date,
): boolean {
  return aInicio < bFin && aFin > bInicio;
}

export function inicioDeSemana(fecha: Date): Date {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  const dia = d.getDay();
  const diff = d.getDate() - dia + (dia === 0 ? -6 : 1); // lunes de esta semana
  d.setDate(diff);
  return d;
}

/** [00:00 del día de `fecha`, 00:00 del día siguiente). */
export function rangoDelDia(fecha: Date): { inicioDia: Date; finDia: Date } {
  const inicioDia = new Date(fecha);
  inicioDia.setHours(0, 0, 0, 0);
  const finDia = new Date(inicioDia);
  finDia.setDate(finDia.getDate() + 1);
  return { inicioDia, finDia };
}

/**
 * Cada bloque de 2 horas del día, en el orden de HORAS_INICIO_VALIDAS. Base de bloquesLibres
 * (formulario del admin, que también sirve para regularizar clases pasadas).
 */
export function bloquesDelDia(
  inicioDia: Date,
): { hora: number; horaInicio: Date; horaFin: Date }[] {
  return HORAS_INICIO_VALIDAS.map((hora) => {
    const horaInicio = new Date(inicioDia);
    horaInicio.setHours(hora, 0, 0, 0);
    const horaFin = new Date(
      horaInicio.getTime() + DURACION_BLOQUE_MINUTOS * 60000,
    );
    return { hora, horaInicio, horaFin };
  });
}

/** Igual que bloquesDelDia, pero solo los que todavía no pasaron (huecosDisponibles). */
export function bloquesFuturosDelDia(inicioDia: Date) {
  const ahora = new Date();
  return bloquesDelDia(inicioDia).filter((b) => b.horaInicio >= ahora);
}

/**
 * Valida que la clase empiece en punto dentro del horario laboral (05:00–23:00) y dure exactamente 2 horas — no hay bloques fijos predefinidos, cualquier
 * hora en punto de HORAS_INICIO_VALIDAS sirve. La academia trabaja los 7 días de la semana,
 * domingo incluido.
 */
export function validarHorarioLaboral(horaInicio: Date, horaFin: Date) {
  if (horaInicio >= horaFin) {
    throw new BadRequestException('horaInicio debe ser antes que horaFin');
  }
  const duracionMinutos = (horaFin.getTime() - horaInicio.getTime()) / 60000;
  const esHoraValida =
    horaInicio.getMinutes() === 0 &&
    HORAS_INICIO_VALIDAS.includes(horaInicio.getHours());
  if (!esHoraValida || duracionMinutos !== DURACION_BLOQUE_MINUTOS) {
    throw new BadRequestException(
      `Las clases duran 2 horas fijas y se agendan en punto, entre las ${formatoHora24(HORA_APERTURA)} y las ` +
        `${formatoHora24(HORA_CIERRE)}. ` +
        `Horas de inicio válidas: ${HORAS_INICIO_VALIDAS.map(formatoHora24).join(', ')}`,
    );
  }
}

/**
 * Rechaza agendar una clase en un horario que ya pasó. Solo lo usa agendarRapido (pensado para
 * autoservicio): el admin sí puede crear/mover clases a fechas pasadas desde el formulario, para
 * regularizar clases que se dictaron y no se registraron a tiempo.
 */
export function rechazarSiEsPasado(horaInicio: Date) {
  if (horaInicio < new Date()) {
    throw new BadRequestException(
      'No se pueden programar clases en una fecha u hora que ya pasó',
    );
  }
}
