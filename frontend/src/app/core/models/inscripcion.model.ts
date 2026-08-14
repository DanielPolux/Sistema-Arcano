export enum CategoriaLicencia {
  A_I = 'A_I',
  A_IIB = 'A_IIB',
  RECATEGORIZACION = 'RECATEGORIZACION',
}

export const CATEGORIA_LABEL: Record<CategoriaLicencia, string> = {
  [CategoriaLicencia.A_I]: 'A-I',
  [CategoriaLicencia.A_IIB]: 'A-IIb',
  [CategoriaLicencia.RECATEGORIZACION]: 'Recategorización',
};

export enum FormaPago {
  EFECTIVO = 'EFECTIVO',
  TRANSFERENCIA = 'TRANSFERENCIA',
  TARJETA = 'TARJETA',
  YAPE = 'YAPE',
  PLIN = 'PLIN',
}

export const FORMA_PAGO_LABEL: Record<FormaPago, string> = {
  [FormaPago.EFECTIVO]: 'Efectivo',
  [FormaPago.TRANSFERENCIA]: 'Transferencia',
  [FormaPago.TARJETA]: 'Tarjeta',
  [FormaPago.YAPE]: 'Yape',
  [FormaPago.PLIN]: 'Plin',
};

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
  categoria: CategoriaLicencia;
  fechaInicio: string;
  monto: string; // Decimal de Prisma viaja como string
  formaPago: FormaPago;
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
  categoria: CategoriaLicencia;
  fechaInicio: string;
  monto: number;
  formaPago: FormaPago;
  estadoPago?: EstadoPago;
  fechaPago?: string;
  notas?: string;
}
