import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Rol } from '@prisma/client';
import { AcademiasController } from './academias.controller';
import { RolesGuard } from '../auth/guards/roles.guard';

describe('Alta de academias', () => {
  it.each(Object.values(Rol))(
    'valida el permiso real del controlador para %s',
    (rol) => {
      const context = {
        getHandler: () => AcademiasController.prototype.create,
        getClass: () => AcademiasController,
        switchToHttp: () => ({ getRequest: () => ({ user: { rol } }) }),
      } as unknown as ExecutionContext;
      expect(new RolesGuard(new Reflector()).canActivate(context)).toBe(
        rol === Rol.SUPER_ADMIN,
      );
    },
  );
});
