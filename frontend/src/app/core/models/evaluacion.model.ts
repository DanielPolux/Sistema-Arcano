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
  id: string;
  nivel: NivelEvaluacion;
  observaciones?: string | null;
  clase: {
    id: string;
    horaInicio: string;
    horaFin: string;
    tipoPractica: 'VIA_PUBLICA' | 'CIRCUITO';
    alumno: { id: string; nombre: string };
    instructor: { id: string; nombre: string };
  };
}

export interface CreateEvaluacion {
  claseId: string;
  nivel: NivelEvaluacion;
  observaciones?: string;
}
