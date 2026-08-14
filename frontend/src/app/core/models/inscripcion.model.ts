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
  categoria: { id: string; nombre: string };
  fechaInicio: string;
  monto: string; // Decimal de Prisma viaja como string
  formaPago: { id: string; nombre: string };
  estadoPago: EstadoPago;
  fechaPago?: string | null;
  notas?: string | null;
  activo: boolean;
  alumno: { id: string; nombre: string };
  plan: { id: string; nombre: string; precio: string; horasViaPublica: number; horasCircuito: number };
}

export interface CreateInscripcion {
  alumnoId: string;
  planId: string;
  categoriaId: string;
  fechaInicio: string;
  monto: number;
  formaPagoId: string;
  estadoPago?: EstadoPago;
  fechaPago?: string;
  notas?: string;
}
