export enum EstadoPago {
  PENDIENTE = 'PENDIENTE',
  PARCIAL = 'PARCIAL',
  PAGADO = 'PAGADO',
}

export const ESTADO_PAGO_LABEL: Record<EstadoPago, string> = {
  [EstadoPago.PENDIENTE]: 'Pendiente',
  [EstadoPago.PARCIAL]: 'Parcial',
  [EstadoPago.PAGADO]: 'Pagado',
};

export interface Inscripcion {
  id: string;
  estado: 'ACTIVA' | 'FINALIZADA' | 'CANCELADA';
  nombrePlan: string;
  horasViaPublica: number;
  horasCircuito: number;
  horasRealizadas: number;
  horasDisponibles: number;
  clases: {
    id: string;
    horaInicio: string;
    horaFin: string;
    estado: string;
    tipoPractica: 'VIA_PUBLICA' | 'CIRCUITO';
    instructor: { nombre: string };
    evaluacion?: {
      nivel: 'INICIO' | 'EN_PROGRESO' | 'DOMINADO';
      observaciones?: string | null;
    } | null;
  }[];
  categoria: { id: string; nombre: string };
  fechaInicio: string;
  monto: string; // Decimal de Prisma viaja como string
  formaPago: { id: string; nombre: string };
  // estadoPago/fechaPago/totalPagado/saldoPendiente los calcula el backend a partir de los Pago
  // registrados (ver PagosService) — no se editan directamente, solo se leen.
  estadoPago: EstadoPago;
  fechaPago?: string | null;
  totalPagado: number;
  saldoPendiente: number;
  notas?: string | null;
  activo: boolean;
  alumno: { id: string; nombre: string };
  plan: {
    id: string;
    nombre: string;
    precio: string;
    horasViaPublica: number;
    horasCircuito: number;
  };
}

export interface CreateInscripcion {
  academiaId?: string;
  alumnoId: string;
  planId: string;
  categoriaId: string;
  fechaInicio: string;
  monto: number;
  formaPagoId: string;
  notas?: string;
}
