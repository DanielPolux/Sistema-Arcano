export interface Alumno {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  documentoId?: string | null;
  activo: boolean;
  academiaId: string;
}

export interface CreateAlumno {
  nombre: string;
  telefono?: string;
  email?: string;
  documentoId?: string;
}
