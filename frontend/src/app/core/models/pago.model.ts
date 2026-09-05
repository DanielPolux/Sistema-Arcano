import { EstadoPago } from './inscripcion.model';

export interface Pago {
  id: string;
  monto: string; // Decimal de Prisma viaja como string
  fecha: string;
  notas?: string | null;
  anulado: boolean;
  formaPago: { id: string; nombre: string };
  inscripcion: {
    nombrePlan?: string;
    id: string;
    monto: string;
    alumno: { id: string; nombre: string };
    plan: { id: string; nombre: string };
  };
}

export interface CreatePago {
  inscripcionId: string;
  monto: number;
  formaPagoId: string;
  fecha?: string;
  notas?: string;
}

export interface ResumenPagosInscripcion {
  montoContratado: number;
  totalPagado: number;
  saldoPendiente: number;
  estadoPago: EstadoPago;
  pagos: Pago[];
}

export interface FiltrosPagos {
  alumnoId?: string;
  inscripcionId?: string;
  formaPagoId?: string;
  desde?: string;
  hasta?: string;
}
