import { AlumnosService } from './alumnos.service';
import { PrismaService } from '../prisma/prisma.service';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateAlumnoDto } from './dto/update-alumno.dto';

describe('Consistencia de alumnos', () => {
  const alumno = { id: 'a', academiaId: 'academia', nombre: 'Prueba' };
  function setup() {
    const prisma = {
      alumno: {
        findMany: jest.fn().mockResolvedValue([alumno]),
        findUnique: jest.fn().mockResolvedValue(alumno),
        update: jest.fn().mockResolvedValue(alumno),
        create: jest.fn().mockResolvedValue(alumno),
      },
      inscripcion: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      clase: { findMany: jest.fn().mockResolvedValue([]) },
      solicitudLibre: { findMany: jest.fn().mockResolvedValue([]) },
      plan: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ academiaId: 'academia', activo: false }),
      },
      categoriaLicencia: {
        findUnique: jest.fn().mockResolvedValue({ academiaId: 'academia' }),
      },
      formaPago: {
        findUnique: jest.fn().mockResolvedValue({ academiaId: 'academia' }),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    return {
      prisma,
      service: new AlumnosService(prisma as unknown as PrismaService),
    };
  }
  it('suma todos los planes y distingue horas realizadas de reservadas', async () => {
    const { prisma, service } = setup();
    prisma.inscripcion.findMany.mockResolvedValue([
      { alumnoId: 'a', horasViaPublica: 8, horasCircuito: 2 },
      { alumnoId: 'a', horasViaPublica: 4, horasCircuito: 2 },
    ]);
    prisma.clase.findMany.mockResolvedValue(
      ['COMPLETADA', 'PROGRAMADA'].map((estado) => ({
        alumnoId: 'a',
        estado,
        horaInicio: new Date('2026-01-01T10:00:00Z'),
        horaFin: new Date('2026-01-01T12:00:00Z'),
      })),
    );
    expect((await service.findAll('academia'))[0]).toMatchObject({
      horasContratadas: 16,
      horasComprometidas: 4,
      horasRealizadas: 2,
      horasDisponibles: 12,
      estado: 'ACTIVO',
    });
  });
  it('un alumno libre está activo mientras le queden clases pedidas o tenga una programada', async () => {
    const { prisma, service } = setup();
    prisma.alumno.findMany.mockResolvedValue([{ ...alumno, tipo: 'LIBRE' }]);
    // Pidió 2: una completada → le queda 1 por agendar.
    prisma.solicitudLibre.findMany.mockResolvedValue([
      {
        alumnoId: 'a',
        clasesSolicitadas: 2,
        clases: [{ estado: 'COMPLETADA' }, { estado: 'CANCELADA' }],
      },
    ]);
    expect((await service.findAll('academia'))[0]).toMatchObject({
      estado: 'ACTIVO',
      clasesLibresPendientes: 1,
      horasContratadas: 0,
    });

    // Pidió 1 y ya la dictó: nada pendiente ni programado → inactivo.
    prisma.solicitudLibre.findMany.mockResolvedValue([
      {
        alumnoId: 'a',
        clasesSolicitadas: 1,
        clases: [{ estado: 'COMPLETADA' }],
      },
    ]);
    expect((await service.findAll('academia'))[0]).toMatchObject({
      estado: 'INACTIVO',
      clasesLibresPendientes: 0,
    });
  });
  it('borra campos opcionales con null y conserva los omitidos', async () => {
    const { prisma, service } = setup();
    const dto = plainToInstance(UpdateAlumnoDto, {
      email: '',
      fechaNacimiento: '',
      telefono: null,
      documentoId: null,
      direccion: null,
      observaciones: null,
    });
    expect(await validate(dto)).toHaveLength(0);
    await service.update('a', 'academia', dto);
    expect(prisma.alumno.update).toHaveBeenLastCalledWith({
      where: { id: 'a' },
      data: expect.objectContaining({
        email: null,
        fechaNacimiento: null,
        telefono: null,
        documentoId: null,
        direccion: null,
        observaciones: null,
      }),
    });
    await service.update('a', 'academia', { nombre: 'Otro nombre' });
    expect(prisma.alumno.update).toHaveBeenLastCalledWith({
      where: { id: 'a' },
      data: { nombre: 'Otro nombre', fechaNacimiento: undefined },
    });
  });
  it('rechaza un plan desactivado en el registro combinado', async () => {
    const { prisma, service } = setup();
    await expect(
      service.crearConInscripcion('academia', {
        alumno: { nombre: 'Prueba' },
        inscripcion: {
          planId: 'p',
          categoriaId: 'c',
          formaPagoId: 'f',
          monto: 100,
          fechaInicio: '2026-09-05',
        },
      }),
    ).rejects.toThrow('Plan inválido');
    expect(prisma.inscripcion.create).not.toHaveBeenCalled();
  });
});
