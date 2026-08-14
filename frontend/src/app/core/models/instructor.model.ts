export interface Instructor {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  licencia?: string | null;
  activo: boolean;
  academiaId: string;
}

export interface CreateInstructor {
  nombre: string;
  telefono?: string;
  email?: string;
  licencia?: string;
}
