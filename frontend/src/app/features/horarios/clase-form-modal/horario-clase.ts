// Horas de inicio válidas para una clase — mismas que valida el backend (ver
// backend/src/horarios/horario-laboral.ts): cualquier hora en punto entre las 05:00 y las 22:00,
// sin que la clase (siempre de 2h) se cruce con el refrigerio de 1 a 2pm.
const HORA_APERTURA = 5;
const HORA_CIERRE = 22;
const ALMUERZO_INICIO = 13;
const ALMUERZO_FIN = 14;
export const DURACION_CLASE_HORAS = 2;

function generarHorasInicioValidas(): number[] {
  const horas: number[] = [];
  for (let hora = HORA_APERTURA; hora + DURACION_CLASE_HORAS <= HORA_CIERRE; hora++) {
    const finBloque = hora + DURACION_CLASE_HORAS;
    const cruzaRefrigerio = hora < ALMUERZO_FIN && finBloque > ALMUERZO_INICIO;
    if (!cruzaRefrigerio) horas.push(hora);
  }
  return horas;
}

export const HORAS_INICIO_VALIDAS = generarHorasInicioValidas();

export interface OpcionSlot {
  valor: number;
  etiqueta: string;
}

function formatoHora24(hora: number): string {
  return `${String(hora).padStart(2, '0')}:00`;
}

export function etiquetaSlot(hora: number): string {
  return `${formatoHora24(hora)} - ${formatoHora24(hora + DURACION_CLASE_HORAS)}`;
}

/** true si la hora no es una de las válidas actuales (clase de antes de las reglas de horario). */
export function esHoraLegada(hora: number | ''): hora is number {
  return hora !== '' && !HORAS_INICIO_VALIDAS.includes(hora);
}

/** "Hoy" en fecha local (yyyy-MM-dd) — ver nota de zona horaria en inscripciones.ts. */
export function toFechaLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Combina la fecha (yyyy-MM-dd) y la hora del bloque elegido en los Date de inicio/fin (+2h). */
export function construirRango(fecha: string, hora: number): { horaInicio: Date; horaFin: Date } {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const horaInicio = new Date(anio, mes - 1, dia, hora, 0, 0, 0);
  const horaFin = new Date(horaInicio.getTime() + DURACION_CLASE_HORAS * 3600000);
  return { horaInicio, horaFin };
}

/** El primer bloque cuyo inicio cae en o después de `referencia`, en el mismo día de `referencia`. */
function slotDesde(referencia: Date): { fecha: Date; hora: number } {
  const horaReferencia = referencia.getHours() + referencia.getMinutes() / 60;
  const hora = HORAS_INICIO_VALIDAS.find((h) => h >= horaReferencia);
  return { fecha: referencia, hora: hora ?? HORAS_INICIO_VALIDAS[HORAS_INICIO_VALIDAS.length - 1] };
}

/** Próximo bloque disponible desde ahora — si ya pasaron todos los de hoy, el primero de mañana. */
function proximoSlotDisponible(): { fecha: Date; hora: number } {
  const ahora = new Date();
  const horaActual = ahora.getHours() + ahora.getMinutes() / 60;
  const horaHoy = HORAS_INICIO_VALIDAS.find((h) => h > horaActual);
  if (horaHoy !== undefined) return { fecha: ahora, hora: horaHoy };

  const manana = new Date(ahora);
  manana.setDate(manana.getDate() + 1);
  return { fecha: manana, hora: HORAS_INICIO_VALIDAS[0] };
}

/**
 * Bloque con el que se abre una clase nueva: el sugerido (p. ej. clic en el calendario) si todavía
 * no pasó; si no, el próximo bloque disponible.
 */
export function slotInicial(sugerida: Date | null): { fecha: Date; hora: number } {
  const sugerido = sugerida ? slotDesde(sugerida) : null;
  return sugerido && new Date(sugerido.fecha).setHours(sugerido.hora, 0, 0, 0) > Date.now()
    ? sugerido
    : proximoSlotDisponible();
}
