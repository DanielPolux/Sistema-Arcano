import { NivelEvaluacion } from './evaluacion.model';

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
  alumno: { id: string; nombre: string };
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

export interface CreateClase {
  academiaId?: string;
  alumnoId: string;
  inscripcionId?: string;
  instructorId: string;
  vehiculoId?: string;
  horaInicio: string;
  horaFin: string;
  tipoPractica?: TipoPractica;
  notas?: string;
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
