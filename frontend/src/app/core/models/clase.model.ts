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
  horaInicio: string; // ISO
  horaFin: string; // ISO
  estado: EstadoClase;
  tipoPractica: TipoPractica;
  notas?: string | null;
  alumno: { id: string; nombre: string };
  instructor: { id: string; nombre: string };
  vehiculo?: { id: string; placa: string } | null;
}

export interface CreateClase {
  alumnoId: string;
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
  horaInicio: string;
  horaFin: string;
  notas?: string;
}
