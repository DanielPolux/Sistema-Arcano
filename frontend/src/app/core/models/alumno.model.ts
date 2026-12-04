export type EstadoAlumno = 'ACTIVO' | 'INACTIVO';

export const ESTADO_ALUMNO_LABEL: Record<EstadoAlumno, string> = {
  ACTIVO: 'Activo',
  INACTIVO: 'Inactivo',
};

// REGULAR: matriculado con un plan. LIBRE: pide clases sueltas desde Horarios (solo nombre +
// celular, sin inscripción ni cobro). Espejo del enum TipoAlumno de Prisma.
export type TipoAlumno = 'REGULAR' | 'LIBRE';

export const TIPO_ALUMNO_LABEL: Record<TipoAlumno, string> = {
  REGULAR: 'Inscrito',
  LIBRE: 'Libre',
};

export interface Alumno {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  documentoId?: string | null;
  fechaNacimiento?: string | null;
  direccion?: string | null;
  observaciones?: string | null;
  activo: boolean;
  academiaId: string;
  tipo: TipoAlumno;
  // Derivado en el backend (ver AlumnosService.conEstado), no se guarda: ACTIVO si tiene una
  // inscripción activa con horas contratadas aún sin agotar; INACTIVO si no tiene inscripción
  // activa y/o ya usó todas las horas contratadas (culminó el plan).
  estado: EstadoAlumno;
  horasContratadas: number;
  horasComprometidas: number;
  horasRealizadas: number;
  horasDisponibles: number;
  // Solo alumnos LIBRE: clases que pidió y todavía no se agendaron.
  clasesLibresPendientes: number;
}

export interface CreateAlumno {
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  documentoId?: string | null;
  fechaNacimiento?: string | null;
  direccion?: string | null;
  observaciones?: string | null;
}

// "Datos del curso" + "Datos administrativos" del registro combinado — ver Archivos/2.jpeg.
// Sin horario ni firma (no aplican todavía) y sin instructor (se asigna por clase, no por
// inscripción — ver HorariosService).
export interface DatosInscripcionAlumno {
  planId: string;
  categoriaId: string;
  fechaInicio: string;
  monto: number;
  formaPagoId: string;
  notas?: string;
}

export interface CreateAlumnoConInscripcion {
  alumno: CreateAlumno;
  inscripcion?: DatosInscripcionAlumno;
}

export interface AlumnoConInscripcion {
  alumno: Alumno;
  inscripcion: { id: string } | null;
}
