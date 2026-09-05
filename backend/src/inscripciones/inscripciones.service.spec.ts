import { InscripcionesService } from './inscripciones.service';
import { PrismaService } from '../prisma/prisma.service';

describe('Consistencia de inscripciones', () => {
  function setup(pagado = 100) {
    let actual = {
      id: 'i',
      academiaId: 'a',
      monto: 100,
      estadoPago: 'PAGADO',
      fechaPago: new Date('2026-08-01'),
    };
    const prisma = {
      inscripcion: {
        findUnique: jest.fn().mockImplementation(async () => actual),
        findUniqueOrThrow: jest.fn().mockImplementation(async () => actual),
        update: jest.fn().mockImplementation(async ({ data }) => {
          actual = { ...actual, ...data };
          return actual;
        }),
        create: jest.fn(),
      },
      clase: { count: jest.fn().mockResolvedValue(0) },
      pago: {
        count: jest.fn().mockResolvedValue(1),
        groupBy: jest
          .fn()
          .mockResolvedValue([{ inscripcionId: 'i', _sum: { monto: pagado } }]),
        aggregate: jest.fn().mockResolvedValue({ _sum: { monto: pagado } }),
        findFirst: jest
          .fn()
          .mockResolvedValue({ fecha: new Date('2026-08-01') }),
      },
      plan: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ academiaId: 'a', activo: false }),
      },
      alumno: { findUnique: jest.fn().mockResolvedValue({ academiaId: 'a' }) },
      categoriaLicencia: {
        findUnique: jest.fn().mockResolvedValue({ academiaId: 'a' }),
      },
      formaPago: {
        findUnique: jest.fn().mockResolvedValue({ academiaId: 'a' }),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    return {
      prisma,
      service: new InscripcionesService(prisma as unknown as PrismaService),
    };
  }
  it.each([
    [200, 100, 'PARCIAL', 100],
    [100, 100, 'PAGADO', 0],
    [200, 0, 'PENDIENTE', 200],
  ])(
    'al pactar %s con %s abonados recalcula %s',
    async (monto, pagado, estado, saldo) => {
      const { prisma, service } = setup(pagado);
      const result = await service.update('i', 'a', { monto });
      expect(result).toMatchObject({
        estadoPago: estado,
        saldoPendiente: saldo,
        totalPagado: pagado,
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.pago.aggregate).toHaveBeenCalledWith({
        where: { inscripcionId: 'i', anulado: false },
        _sum: { monto: true },
      });
      if (!pagado) expect(result.fechaPago).toBeNull();
    },
  );
  it('rechaza planes desactivados al crear y al cambiar de plan', async () => {
    const { prisma, service } = setup();
    await expect(
      service.create({
        academiaId: 'a',
        alumnoId: 'al',
        planId: 'p',
        categoriaId: 'c',
        formaPagoId: 'f',
        fechaInicio: '2026-09-05',
        monto: 100,
      }),
    ).rejects.toThrow('Plan inválido');
    await expect(service.update('i', 'a', { planId: 'p' })).rejects.toThrow(
      'Plan inválido',
    );
    expect(prisma.inscripcion.create).not.toHaveBeenCalled();
    expect(prisma.inscripcion.update).not.toHaveBeenCalled();
  });
  it('permite editar notas históricas sin cambiar el plan ni recalcular pagos', async () => {
    const { prisma, service } = setup();
    await service.update('i', 'a', { notas: 'Nota' });
    expect(prisma.pago.aggregate).not.toHaveBeenCalled();
  });
  it('impide reducir el monto por debajo de los abonos', async () => {
    const { prisma, service } = setup(100);
    await expect(service.update('i', 'a', { monto: 50 })).rejects.toThrow();
    expect(prisma.inscripcion.update).not.toHaveBeenCalled();
  });
  it('impide reasignar al alumno cuando existe historial de pagos, incluso anulados', async () => {
    const { prisma, service } = setup(0);
    await expect(
      service.update('i', 'a', { alumnoId: 'otro' }),
    ).rejects.toThrow();
    expect(prisma.pago.count).toHaveBeenCalledWith({
      where: { inscripcionId: 'i' },
    });
    expect(prisma.inscripcion.update).not.toHaveBeenCalled();
  });
});
