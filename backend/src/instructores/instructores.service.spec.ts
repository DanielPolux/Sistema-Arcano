import { InstructoresService } from './instructores.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { UpdateInstructorDto } from './dto/update-instructor.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('Accesos y aislamiento de instructores', () => {
  function setup() {
    const instructor = {
      id: 'i',
      academiaId: 'a',
      nombre: 'Instructor',
      activo: true,
      usuarioId: 'u' as string | null,
    };
    const tx = {
      usuario: {
        update: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'nuevo' }),
      },
      instructor: {
        update: jest.fn().mockResolvedValue(instructor),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(instructor),
      },
    };
    const prisma = {
      instructor: {
        findUnique: jest.fn().mockResolvedValue(instructor),
        update: jest.fn(),
      },
      usuario: { findUnique: jest.fn().mockResolvedValue(null) },
      clase: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn().mockImplementation((fn) => fn(tx)),
    };
    return {
      instructor,
      tx,
      prisma,
      service: new InstructoresService(
        prisma as unknown as PrismaService,
        {
          hashPassword: jest.fn().mockResolvedValue('hash'),
        } as unknown as AuthService,
      ),
    };
  }
  it('desactiva la cuenta y quita el vínculo dentro de la misma transacción', async () => {
    const { service, prisma, tx } = setup();
    await service.desvincularUsuario('i', 'a');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.usuario.update).toHaveBeenCalledWith({
      where: { id: 'u' },
      data: { activo: false },
    });
    expect(tx.instructor.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { usuarioId: null } }),
    );
  });
  it('aborta la transacción de alta si falla la vinculación', async () => {
    const { service, instructor, prisma, tx } = setup();
    instructor.usuarioId = null;
    tx.instructor.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.crearUsuario('i', 'a', {
        email: 'prueba@example.com',
        password: 'prueba123',
      }),
    ).rejects.toThrow('ya tiene acceso');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.usuario.create).toHaveBeenCalled();
    expect(tx.instructor.findUniqueOrThrow).not.toHaveBeenCalled();
  });
  it('crea y vincula dentro de la misma transacción', async () => {
    const { service, instructor, tx } = setup();
    instructor.usuarioId = null;
    await service.crearUsuario('i', 'a', {
      email: 'prueba@example.com',
      password: 'prueba123',
    });
    expect(tx.instructor.updateMany).toHaveBeenCalledWith({
      where: { id: 'i', usuarioId: null, activo: true },
      data: { usuarioId: 'nuevo' },
    });
  });
  it('rechaza consultas de horas de otra academia antes de leer clases', async () => {
    const { service, prisma } = setup();
    await expect(
      service.horasEnRango(
        'i',
        new Date('2026-01-01'),
        new Date('2026-02-01'),
        'otra',
      ),
    ).rejects.toThrow('No tienes acceso');
    expect(prisma.clase.findMany).not.toHaveBeenCalled();
    await service.horasEnRango(
      'i',
      new Date('2026-01-01'),
      new Date('2026-02-01'),
      null,
    );
    expect(prisma.clase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ academiaId: 'a' }),
      }),
    );
  });
  it('permite borrar el correo opcional y rechaza un correo inválido', async () => {
    const dto = plainToInstance(UpdateInstructorDto, { email: '' });
    expect(await validate(dto, { whitelist: true })).toHaveLength(0);
    expect(dto.email).toBeNull();
    expect(
      await validate(
        plainToInstance(UpdateInstructorDto, { email: 'invalido' }),
      ),
    ).not.toHaveLength(0);
  });
});
