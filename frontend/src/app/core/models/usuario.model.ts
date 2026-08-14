import { Rol } from './rol.enum';

export interface UsuarioAutenticado {
  sub: string;
  email: string;
  nombre: string;
  rol: Rol;
  academiaId: string | null;
}

export interface LoginResponse {
  access_token: string;
  usuario: UsuarioAutenticado;
}
