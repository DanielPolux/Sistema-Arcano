import { EstadoPago } from './inscripcion.model';

export interface Alumno {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  documentoId?: string | null;
  fechaNacimiento?: string | null;
  direccion?: string | null;
  activo: boolean;
  academiaId: string;
}

export interface CreateAlumno {
  nombre: string;
  telefono?: string;
  email?: string;
  documentoId?: string;
  fechaNacimiento?: string;
  direccion?: string;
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
  estadoPago?: EstadoPago;
}

export interface CreateAlumnoConInscripcion {
  alumno: CreateAlumno;
  inscripcion?: DatosInscripcionAlumno;
}

export interface AlumnoConInscripcion {
  alumno: Alumno;
  inscripcion: { id: string } | null;
}
