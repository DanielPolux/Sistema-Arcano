import { EstadoClase, NivelEvaluacion } from '@prisma/client';
import { EvaluacionesService } from './evaluaciones.service';
import { HorariosService } from '../horarios/horarios.service';
import { PrismaService } from '../prisma/prisma.service';

describe('Evaluaciones y asistencia', () => {
  function setup(estado: EstadoClase) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      clase: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'c',
          academiaId: 'a',
          estado,
          horaInicio: new Date(),
          horaFin: new Date(),
        }),
        update: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      evaluacion: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(tx)),
    };
    return { tx, prisma: prisma as unknown as PrismaService };
  }
  it.each([EstadoClase.PROGRAMADA, EstadoClase.CANCELADA])(
    'rechaza evaluar una clase %s',
    async (estado) => {
      const { tx, prisma } = setup(estado);
      await expect(
        new EvaluacionesService(prisma).upsert('a', {
          claseId: 'c',
          nivel: NivelEvaluacion.INICIO,
        }),
      ).rejects.toThrow('completadas');
      expect(tx.evaluacion.upsert).not.toHaveBeenCalled();
    },
  );
  it('propaga un fallo de evaluación dentro de la transacción de asistencia', async () => {
    const { tx, prisma } = setup(EstadoClase.PROGRAMADA);
    tx.evaluacion.upsert.mockRejectedValue(new Error('Fallo de guardado'));
    await expect(
      new HorariosService(prisma).update('c', 'a', {
        estado: EstadoClase.COMPLETADA,
        evaluacion: { nivel: NivelEvaluacion.INICIO },
      }),
    ).rejects.toThrow('Fallo de guardado');
    expect(tx.clase.update).toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.clase.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
