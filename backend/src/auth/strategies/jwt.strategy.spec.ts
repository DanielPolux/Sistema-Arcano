import { JwtStrategy } from './jwt.strategy';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { Rol } from '@prisma/client';
import { AuthService } from '../auth.service';
import { JwtService } from '@nestjs/jwt';

const payload = {
  sub: 'u',
  email: 'i@example.com',
  nombre: 'Instructor',
  rol: Rol.INSTRUCTOR,
  academiaId: 'a',
};
describe('Revocación de acceso', () => {
  it.each([
    { activo: false, instructor: { activo: true, academiaId: 'a' } },
    { activo: true, instructor: null },
    { activo: true, instructor: { activo: false, academiaId: 'a' } },
    { activo: true, instructor: { activo: true, academiaId: 'otra' } },
  ])(
    'rechaza login y tokens anteriores cuando no hay acceso válido %j',
    async (estado) => {
      const prisma = {
        usuario: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'u', ...payload, ...estado }),
        },
      } as unknown as PrismaService;
      const estrategia = new JwtStrategy(
        new ConfigService({ JWT_SECRET: 'solo-pruebas' }),
        prisma,
      );
      await expect(estrategia.validate(payload)).rejects.toThrow('revocado');
      await expect(
        new AuthService(prisma, {} as JwtService).login(
          payload.email,
          'prueba',
        ),
      ).rejects.toThrow('Credenciales inválidas');
    },
  );
  it('mantiene el acceso válido y toma los permisos actuales de la base', async () => {
    const prisma = {
      usuario: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            id: 'u',
            ...payload,
            activo: true,
            instructor: { activo: true, academiaId: 'a' },
          }),
      },
    } as unknown as PrismaService;
    const estrategia = new JwtStrategy(
      new ConfigService({ JWT_SECRET: 'solo-pruebas' }),
      prisma,
    );
    expect(await estrategia.validate(payload)).toEqual(payload);
  });
});
