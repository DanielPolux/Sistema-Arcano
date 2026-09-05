import { PagosService } from './pagos.service';
import { PrismaService } from '../prisma/prisma.service';
import { fechaPago } from './fecha-pago';

describe('Validación de pagos', () => {
  it.each([51, 0, -1, 1.001])(
    'rechaza un importe inválido o superior al saldo: %s',
    async (monto) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        inscripcion: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ academiaId: 'a', monto: 100 }),
        },
        formaPago: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ academiaId: 'a', activo: true }),
        },
        pago: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { monto: 50 } }),
          create: jest.fn(),
        },
      };
      const prisma = { $transaction: (fn: (tx: unknown) => unknown) => fn(tx) };
      await expect(
        new PagosService(prisma as unknown as PrismaService).registrar('a', {
          inscripcionId: 'i',
          formaPagoId: 'f',
          monto,
        }),
      ).rejects.toThrow();
      expect(tx.pago.create).not.toHaveBeenCalled();
    },
  );
  it('mantiene la fecha calendario y rechaza fechas inexistentes', () => {
    expect(fechaPago('2026-08-16').toISOString()).toBe(
      '2026-08-16T00:00:00.000Z',
    );
    expect(() => fechaPago('2026-02-30')).toThrow();
  });
  it('usa el día de Lima para un pago sin fecha', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-06T02:00:00Z'));
    try {
      expect(fechaPago().toISOString()).toBe('2026-09-05T00:00:00.000Z');
    } finally {
      jest.useRealTimers();
    }
  });
});
