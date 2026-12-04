import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { JwtPayload } from '../../common/jwt-payload.interface';

/** Extrae el usuario autenticado (payload del JWT) inyectado por JwtAuthGuard. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest<{ user: JwtPayload }>();
    return request.user;
  },
);
