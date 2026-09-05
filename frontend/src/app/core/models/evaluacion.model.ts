export enum NivelEvaluacion {
  INICIO = 'INICIO',
  EN_PROGRESO = 'EN_PROGRESO',
  DOMINADO = 'DOMINADO',
}

export const NIVEL_LABEL: Record<NivelEvaluacion, string> = {
  [NivelEvaluacion.INICIO]: 'Inicio',
  [NivelEvaluacion.EN_PROGRESO]: 'En progreso',
  [NivelEvaluacion.DOMINADO]: 'Dominado',
};

// Cuántas estrellas pinta cada nivel (1-3), para mostrarlo como ★★☆
export const NIVEL_ESTRELLAS: Record<NivelEvaluacion, number> = {
  [NivelEvaluacion.INICIO]: 1,
  [NivelEvaluacion.EN_PROGRESO]: 2,
  [NivelEvaluacion.DOMINADO]: 3,
};

export interface Evaluacion {
  puedeEditar?: boolean;
  revisiones?: {
    id: string;
    fecha: string;
    autorNombre: string;
    anterior: Record<string, string | null> | null;
    posterior: Record<string, string | null>;
  }[];
  id: string;
  nivel: NivelEvaluacion;
  logros?: string | null;
  porMejorar?: string | null;
  proximaClase?: string | null;
  observaciones?: string | null;
  clase: {
    id: string;
    inscripcionId?: string | null;
    inscripcion?: { id: string; nombrePlan: string; fechaInicio?: string } | null;
    horaInicio: string;
    horaFin: string;
    tipoPractica: 'VIA_PUBLICA' | 'CIRCUITO';
    alumno: { id: string; nombre: string; documentoId?: string | null };
    instructor: { id: string; nombre: string };
  };
}

export interface CreateEvaluacion {
  claseId: string;
  nivel: NivelEvaluacion;
  logros?: string;
  porMejorar?: string;
  proximaClase?: string;
  observaciones?: string;
}
