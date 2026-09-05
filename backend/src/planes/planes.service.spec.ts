import { PlanesService } from './planes.service';
import { PrismaService } from '../prisma/prisma.service';

describe('Protección de planes contratados', () => {
  function setup(inscripciones: number) {
    const plan = {
      id: 'p',
      academiaId: 'a',
      horasViaPublica: 8,
      horasCircuito: 2,
    };
    const prisma = {
      plan: {
        findUnique: jest.fn().mockResolvedValue(plan),
        update: jest.fn().mockResolvedValue(plan),
      },
      inscripcion: { count: jest.fn().mockResolvedValue(inscripciones) },
    };
    return {
      prisma,
      service: new PlanesService(prisma as unknown as PrismaService),
    };
  }
  it('no modifica ninguna distribución de horas si el plan ya fue contratado', async () => {
    const { service, prisma } = setup(1);
    await expect(
      service.update('p', 'a', { horasViaPublica: 6, horasCircuito: 4 }),
    ).rejects.toThrow('Crea un nuevo plan');
    expect(prisma.plan.update).not.toHaveBeenCalled();
    expect(prisma.inscripcion.count).toHaveBeenCalledWith({
      where: { planId: 'p' },
    });
  });
  it('permite editar descripción y precio sin alterar contratos existentes', async () => {
    const { service, prisma } = setup(1);
    await service.update('p', 'a', {
      horasViaPublica: 8,
      horasCircuito: 2,
      descripcion: null,
      precio: 300,
    });
    expect(prisma.plan.update).toHaveBeenCalledWith({
      where: { id: 'p' },
      data: {
        horasViaPublica: 8,
        horasCircuito: 2,
        descripcion: null,
        precio: 300,
      },
    });
  });
  it('permite nuevas horas si todavía no hay inscripciones', async () => {
    const { service, prisma } = setup(0);
    await service.update('p', 'a', { horasViaPublica: 12 });
    expect(prisma.plan.update).toHaveBeenCalled();
  });
});
