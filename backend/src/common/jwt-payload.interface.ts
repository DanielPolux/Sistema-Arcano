import { Rol } from '@prisma/client';

/** Forma del payload que viaja dentro del JWT y de req.user una vez validado. */
export interface JwtPayload {
  sub: string; // usuario.id
  email: string;
  nombre: string;
  rol: Rol;
  academiaId: string | null; // null solo para SUPER_ADMIN
}
