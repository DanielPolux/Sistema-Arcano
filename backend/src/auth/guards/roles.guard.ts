import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Rol } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { JwtPayload } from '../../common/jwt-payload.interface';

/**
 * Debe usarse siempre después de JwtAuthGuard.
 * Si el endpoint no tiene @Roles(), lo deja pasar (solo requiere estar autenticado).
 * SUPER_ADMIN siempre pasa, sin importar los roles requeridos.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Rol[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const { user }: { user: JwtPayload } = context.switchToHttp().getRequest();
    if (!user) return false;
    if (user.rol === Rol.SUPER_ADMIN) return true;

    return requiredRoles.includes(user.rol);
  }
}
