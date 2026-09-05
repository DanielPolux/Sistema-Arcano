export interface UsuarioVinculado {
  id: string;
  email: string;
  nombre: string;
  activo: boolean;
}

export interface Instructor {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  licencia?: string | null;
  activo: boolean;
  academiaId: string;
  usuarioId?: string | null;
  usuario?: UsuarioVinculado | null;
}

export interface CreateInstructor {
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  licencia?: string | null;
}

export interface CrearUsuarioInstructor {
  email: string;
  password: string;
  nombre?: string;
}
