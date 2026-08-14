import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { Rol } from '../models/rol.enum';

/**
 * Factory de guard: úsalo en las rutas con `canActivate: [roleGuard([Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA])]`.
 * SUPER_ADMIN siempre pasa, igual que en el backend.
 */
export function roleGuard(rolesPermitidos: Rol[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const usuario = auth.usuario();

    if (!usuario) {
      router.navigate(['/login']);
      return false;
    }
    if (usuario.rol === Rol.SUPER_ADMIN || rolesPermitidos.includes(usuario.rol)) return true;

    router.navigate(['/horarios']);
    return false;
  };
}
