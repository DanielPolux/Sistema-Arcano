import { InscripcionesService } from '../inscripciones/inscripciones.service';
import { AlumnosService } from '../alumnos/alumnos.service';
import { PagosService } from '../pagos/pagos.service';
import { PrismaService } from '../prisma/prisma.service';

describe('Catálogos desactivados', () => {
  function setup(inactivo: 'categoriaLicencia' | 'formaPago') {
    const prisma = {
      alumno: {
        findUnique: jest.fn().mockResolvedValue({ academiaId: 'a' }),
        create: jest.fn().mockResolvedValue({ id: 'al' }),
      },
      plan: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ academiaId: 'a', activo: true }),
      },
      categoriaLicencia: {
        findUnique: jest.fn().mockResolvedValue({
          academiaId: 'a',
          activo: inactivo !== 'categoriaLicencia',
        }),
      },
      formaPago: {
        findUnique: jest.fn().mockResolvedValue({
          academiaId: 'a',
          activo: inactivo !== 'formaPago',
        }),
      },
      inscripcion: {
        create: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ academiaId: 'a' }),
      },
      pago: { create: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    return prisma;
  }
  const dto = {
    academiaId: 'a',
    alumnoId: 'al',
    planId: 'p',
    categoriaId: 'c',
    formaPagoId: 'f',
    monto: 100,
    fechaInicio: '2026-09-05',
  };
  it.each(['categoriaLicencia', 'formaPago'] as const)(
    'rechaza %s desactivada en ambos flujos de inscripción',
    async (inactivo) => {
      const prisma = setup(inactivo);
      await expect(
        new InscripcionesService(prisma as unknown as PrismaService).create(
          dto,
        ),
      ).rejects.toThrow('inválida');
      await expect(
        new AlumnosService(
          prisma as unknown as PrismaService,
        ).crearConInscripcion('a', {
          alumno: { nombre: 'Prueba' },
          inscripcion: dto,
        }),
      ).rejects.toThrow('inválida');
      expect(prisma.inscripcion.create).not.toHaveBeenCalled();
    },
  );
  it('rechaza una forma de pago desactivada al registrar un abono', async () => {
    const prisma = setup('formaPago');
    await expect(
      new PagosService(prisma as unknown as PrismaService).registrar('a', {
        inscripcionId: 'i',
        formaPagoId: 'f',
        monto: 10,
      }),
    ).rejects.toThrow('inválida');
    expect(prisma.pago.create).not.toHaveBeenCalled();
  });
});
