import { VehiculosService } from './vehiculos.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateVehiculoDto } from './dto/update-vehiculo.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('Configuración de vehículos', () => {
  function setup(instructor = { academiaId: 'otra', activo: true }) {
    const prisma = {
      instructor: { findUnique: jest.fn().mockResolvedValue(instructor) },
      vehiculo: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'v', academiaId: 'a', instructorId: null }),
      },
    };
    return {
      prisma,
      service: new VehiculosService(prisma as unknown as PrismaService),
    };
  }
  it('acepta reactivación y borrado de campos opcionales a través de la validación HTTP', async () => {
    const dto = plainToInstance(UpdateVehiculoDto, {
      activo: true,
      marca: null,
      modelo: null,
      transmision: null,
      instructorId: null,
    });
    expect(await validate(dto, { whitelist: true })).toHaveLength(0);
    expect(dto.activo).toBe(true);
    const { prisma, service } = setup();
    await service.update('v', 'a', dto);
    expect(prisma.vehiculo.update).toHaveBeenCalledWith({
      where: { id: 'v' },
      data: dto,
    });
  });
  it.each([
    { academiaId: 'otra', activo: true },
    { academiaId: 'a', activo: false },
  ])('rechaza asignaciones de instructor inválidas %j', async (instructor) => {
    const { prisma, service } = setup(instructor);
    await expect(
      service.create({ placa: 'ABC', academiaId: 'a', instructorId: 'i' }),
    ).rejects.toThrow('instructor activo');
    await expect(
      service.update('v', 'a', { instructorId: 'i' }),
    ).rejects.toThrow('instructor activo');
    expect(prisma.vehiculo.create).not.toHaveBeenCalled();
    expect(prisma.vehiculo.update).not.toHaveBeenCalled();
  });
  it('permite asignar un instructor activo propio', async () => {
    const { prisma, service } = setup({ academiaId: 'a', activo: true });
    await service.create({ placa: 'ABC', academiaId: 'a', instructorId: 'i' });
    expect(prisma.vehiculo.create).toHaveBeenCalled();
  });
});
