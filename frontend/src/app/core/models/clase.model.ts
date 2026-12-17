import { CreateEvaluacion, NivelEvaluacion } from './evaluacion.model';
import { TipoAlumno } from './alumno.model';

export enum EstadoClase {
  PROGRAMADA = 'PROGRAMADA',
  COMPLETADA = 'COMPLETADA',
  CANCELADA = 'CANCELADA',
  NO_ASISTIO = 'NO_ASISTIO',
}

export enum TipoPractica {
  VIA_PUBLICA = 'VIA_PUBLICA',
  CIRCUITO = 'CIRCUITO',
}

export const TIPO_PRACTICA_LABEL: Record<TipoPractica, string> = {
  [TipoPractica.VIA_PUBLICA]: 'Vía pública',
  [TipoPractica.CIRCUITO]: 'Circuito',
};

export interface Clase {
  id: string;
  inscripcionId?: string | null;
  inscripcion?: { id: string; nombrePlan: string } | null;
  horaInicio: string; // ISO
  horaFin: string; // ISO
  estado: EstadoClase;
  tipoPractica: TipoPractica;
  notas?: string | null;
  alumno: { id: string; nombre: string; tipo?: TipoAlumno; telefono?: string | null };
  // Solo clases de alumnos LIBRE (en vez de inscripción)
  solicitudLibre?: { id: string; clasesSolicitadas: number } | null;
  // Solo en GET /horarios/semana: posición de la clase dentro de su plan o pedido libre ("clase 3
  // de 5"). null si está cancelada / no asistió, o es una clase histórica sin plan.
  numeroClase?: number | null;
  totalClases?: number | null;
  // Etiqueta corregida a mano (Editar clase / Programación); null = automática.
  numeroManual?: number | null;
  totalManual?: number | null;
  etiquetaManual?: string | null; // texto libre que reemplaza "Clase N de M
  instructor: { id: string; nombre: string };
  vehiculo?: { id: string; placa: string } | null;
  // Presente si ya se registró la evaluación de esta clase (ver ClaseFormModal, que la prellena
  // al reabrir una clase COMPLETADA en vez de resetear el formulario a los valores por defecto).
  evaluacion?: {
    nivel: NivelEvaluacion;
    logros?: string | null;
    porMejorar?: string | null;
    proximaClase?: string | null;
    observaciones?: string | null;
  } | null;
}

/** Datos de un alumno libre al agendarle una clase (check "Alumno libre" en ClaseFormModal). */
export interface AlumnoLibreDatos {
  nombre: string;
  telefono: string;
  clasesSolicitadas: number;
}

/** Respuesta de GET /horarios/alumno-libre?telefono= */
export interface AlumnoLibreEncontrado {
  alumno: { id: string; nombre: string; telefono: string } | null;
  solicitudAbierta: {
    id: string;
    clasesSolicitadas: number;
    clasesUsadas: number;
    pendientes: number;
  } | null;
}

/** Etiqueta de la clase en el calendario: el texto libre si lo hay, si no "Clase N de M". */
export function etiquetaClase(c: Pick<Clase, 'etiquetaManual' | 'numeroClase' | 'totalClases'>) {
  if (c.etiquetaManual) return c.etiquetaManual;
  return c.numeroClase && c.totalClases ? `Clase ${c.numeroClase} de ${c.totalClases}` : null;
}

/**
 * Interpreta el texto de la caja "Etiqueta": "Clase 7 de 12", "7 de 12" o "7/12" son número y
 * total (las clases siguientes continúan desde ahí); cualquier otro texto se guarda tal cual.
 */
export function leerEtiqueta(texto: string): { numero: number; total: number } | null {
  const m = /^\s*(?:clase\s*)?(\d{1,3})\s*(?:de|\/)\s*(\d{1,3})\s*$/i.exec(texto);
  return m && +m[1] >= 1 && +m[2] >= 1 ? { numero: +m[1], total: +m[2] } : null;
}

export interface CreateClase {
  academiaId?: string;
  alumnoId?: string; // uno de alumnoId / alumnoLibre
  alumnoLibre?: AlumnoLibreDatos;
  inscripcionId?: string;
  instructorId: string;
  vehiculoId?: string;
  horaInicio: string;
  horaFin: string;
  tipoPractica?: TipoPractica;
  notas?: string;
  // Solo para regularizar una clase pasada: Completada (con evaluación) o No asistió.
  estado?: EstadoClase;
  evaluacion?: Omit<CreateEvaluacion, 'claseId'>;
}

export interface HuecoLibre {
  horaInicio: string; // ISO
  horaFin: string;
  instructoresDisponibles: number;
}

export interface AgendarRapido {
  alumnoId: string;
  inscripcionId?: string;
  horaInicio: string;
  horaFin: string;
  notas?: string;
}
