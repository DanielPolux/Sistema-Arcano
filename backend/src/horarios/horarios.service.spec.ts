// Los mocks manuales de Prisma abajo son deliberadamente `any` (jest.fn() sin tipar) — más simple
// que replicar los tipos de Prisma.ClaseFindManyArgs, etc. para un test unitario.

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { EstadoClase, NivelEvaluacion } from '@prisma/client';
import { HorariosService } from './horarios.service';
import { PrismaService } from '../prisma/prisma.service';

// Lunes y domingo fijos de referencia (evita que los tests dependan del día en que corren).
const LUNES = (hora: number, minuto = 0) => new Date(2026, 7, 17, hora, minuto); // 17/08/2026 es lunes
const DOMINGO = (hora: number, minuto = 0) =>
  new Date(2026, 7, 16, hora, minuto); // 16/08/2026 es domingo

// Espejo de HORAS_INICIO_VALIDAS en horarios.service.ts (no se exporta, así que se repite acá):
// cada hora en punto entre 05:00 y 23:00 (sin refrigerio: también 11, 12 y 13).
const TODAS_LAS_HORAS = [
  5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
];

function crearPrismaMock() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(),
    evaluacion: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ id: 'eval-1', nivel: 'DOMINADO' }),
    },
    revisionEvaluacion: { create: jest.fn() },
    clase: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      groupBy: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    alumno: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    solicitudLibre: {
      findMany: jest.fn().mockResolvedValue([]),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
    },
    inscripcion: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'insc', horasViaPublica: 10, horasCircuito: 0 },
        ]),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: 'insc',
        academiaId: 'academia-1',
        alumnoId: 'alumno-1',
        estado: 'ACTIVA',
        activo: true,
        fechaInicio: new Date('2026-01-01'),
        horasViaPublica: 100,
        horasCircuito: 100,
      }),
    },
    instructor: { findMany: jest.fn() },
  };
}

type PrismaMock = ReturnType<typeof crearPrismaMock>;

describe('HorariosService', () => {
  let service: HorariosService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = crearPrismaMock();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    prisma.clase.findUniqueOrThrow.mockImplementation(() =>
      prisma.clase.findUnique(),
    );
    service = new HorariosService(prisma as unknown as PrismaService);
    // "Ahora" fijo, antes de LUNES/DOMINGO — mantiene deterministas los tests que no les importa
    // la hora (la mayoría) ahora que validarHorarioLaboral rechaza fechas pasadas. Los tests que sí
    // necesitan un "ahora" específico (huecosDisponibles) lo pisan con su propio setSystemTime.
    jest.useFakeTimers().setSystemTime(new Date(2026, 7, 10));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('create', () => {
    const dtoBase = {
      alumnoId: 'alumno-1',
      instructorId: 'instructor-1',
      vehiculoId: 'vehiculo-1',
      academiaId: 'academia-1',
    };

    it('rechaza si falta academiaId', async () => {
      await expect(
        service.create({
          ...dtoBase,
          academiaId: undefined,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rechaza si horaInicio no es antes que horaFin', async () => {
      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(11).toISOString(),
          horaFin: LUNES(9).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('acepta una clase con fecha pasada (regularización)', async () => {
      jest.setSystemTime(LUNES(15));
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });

      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
        }),
      ).resolves.toBeDefined();
    });

    it('regulariza una clase pasada como completada guardando su evaluación', async () => {
      jest.setSystemTime(LUNES(15));
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({
        id: 'clase-1',
        inscripcionId: 'insc',
      });
      prisma.clase.findUnique.mockResolvedValue({ id: 'clase-1' });

      await service.create({
        ...dtoBase,
        horaInicio: LUNES(9).toISOString(),
        horaFin: LUNES(11).toISOString(),
        estado: EstadoClase.COMPLETADA,
        evaluacion: { nivel: NivelEvaluacion.DOMINADO },
      });

      expect(prisma.clase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ estado: EstadoClase.COMPLETADA }),
        }),
      );
      expect(prisma.evaluacion.upsert).toHaveBeenCalled();
    });

    it('no crea como completada una clase que todavía no empieza, ni completada sin evaluación', async () => {
      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
          estado: EstadoClase.COMPLETADA,
          evaluacion: { nivel: NivelEvaluacion.DOMINADO },
        }),
      ).rejects.toThrow(/ya empezó/);

      jest.setSystemTime(LUNES(15));
      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
          estado: EstadoClase.COMPLETADA,
        }),
      ).rejects.toThrow(/requiere una evaluación/);
      expect(prisma.clase.create).not.toHaveBeenCalled();
    });

    it('acepta clases en domingo (la academia trabaja los 7 días)', async () => {
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });

      await expect(
        service.create({
          ...dtoBase,
          horaInicio: DOMINGO(9).toISOString(),
          horaFin: DOMINGO(11).toISOString(),
        }),
      ).resolves.toBeDefined();
    });

    it('acepta clases de 13:00 a 15:00 (ya no hay refrigerio)', async () => {
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });

      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(13).toISOString(),
          horaFin: LUNES(15).toISOString(),
        }),
      ).resolves.toBeDefined();
    });

    it('rechaza una hora de inicio fuera del horario laboral', async () => {
      // 04:00: antes de la apertura
      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(4).toISOString(),
          horaFin: LUNES(6).toISOString(),
        }),
      ).rejects.toThrow(/2 horas fijas/);

      // 21:00: no alcanza a terminar antes del cierre (22:00)
      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(22).toISOString(),
          horaFin: LUNES(24).toISOString(),
        }),
      ).rejects.toThrow(/2 horas fijas/);
    });

    it('rechaza una duración distinta de 2 horas aunque la hora de inicio sea válida', async () => {
      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(10).toISOString(),
        }),
      ).rejects.toThrow(/2 horas fijas/);
    });

    it('rechaza si el instructor ya tiene una clase traslapada', async () => {
      prisma.clase.findFirst.mockImplementation((args: any) =>
        Promise.resolve('instructorId' in args.where ? { id: 'choque' } : null),
      );

      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
        }),
      ).rejects.toThrow('El instructor ya tiene una clase en ese horario');
    });

    it('rechaza si el alumno ya tiene una clase traslapada', async () => {
      prisma.clase.findFirst.mockImplementation((args: any) =>
        Promise.resolve('alumnoId' in args.where ? { id: 'choque' } : null),
      );

      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
        }),
      ).rejects.toThrow('El alumno ya tiene una clase en ese horario');
    });

    it('rechaza si el vehículo ya está asignado en ese horario', async () => {
      prisma.clase.findFirst.mockImplementation((args: any) =>
        Promise.resolve('vehiculoId' in args.where ? { id: 'choque' } : null),
      );

      await expect(
        service.create({
          ...dtoBase,
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
        }),
      ).rejects.toThrow('El vehículo ya está asignado en ese horario');
    });

    it('no valida traslape de vehículo si no se manda vehiculoId', async () => {
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });

      await service.create({
        ...dtoBase,
        vehiculoId: undefined,
        horaInicio: LUNES(9).toISOString(),
        horaFin: LUNES(11).toISOString(),
      });

      // Solo instructor + alumno, nunca se consulta traslape de vehículo.
      expect(prisma.clase.findFirst).toHaveBeenCalledTimes(2);
    });

    it('crea la clase cuando todo es válido', async () => {
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });

      const horaInicio = LUNES(9);
      const horaFin = LUNES(11);
      await service.create({
        ...dtoBase,
        horaInicio: horaInicio.toISOString(),
        horaFin: horaFin.toISOString(),
      });

      expect(prisma.clase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            academiaId: 'academia-1',
            alumnoId: 'alumno-1',
            instructorId: 'instructor-1',
            vehiculoId: 'vehiculo-1',
            horaInicio,
            horaFin,
          }),
        }),
      );
    });
  });

  describe('create — alumno libre', () => {
    const base = {
      instructorId: 'instructor-1',
      academiaId: 'academia-1',
      horaInicio: LUNES(9).toISOString(),
      horaFin: LUNES(11).toISOString(),
    };
    const libre = {
      nombre: 'Juan Pérez',
      telefono: '987 654 321',
      clasesSolicitadas: 2,
    };

    beforeEach(() => {
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });
    });

    it('exige un alumno registrado o uno libre, no ambos ni ninguno', async () => {
      await expect(service.create({ ...base })).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.create({ ...base, alumnoId: 'alumno-1', alumnoLibre: libre }),
      ).rejects.toThrow(BadRequestException);
    });

    it('con un celular nuevo crea el alumno LIBRE y su solicitud, sin tocar inscripciones', async () => {
      prisma.alumno.create.mockResolvedValue({ id: 'libre-1' });
      prisma.solicitudLibre.create.mockResolvedValue({ id: 'sol-1' });
      prisma.solicitudLibre.findUniqueOrThrow.mockResolvedValue({
        id: 'sol-1',
        clasesSolicitadas: 2,
      });

      await service.create({ ...base, alumnoLibre: libre });

      expect(prisma.alumno.create).toHaveBeenCalledWith({
        data: {
          academiaId: 'academia-1',
          nombre: 'Juan Pérez',
          telefono: '987654321',
          tipo: 'LIBRE',
        },
      });
      expect(prisma.solicitudLibre.create).toHaveBeenCalledWith({
        data: {
          academiaId: 'academia-1',
          alumnoId: 'libre-1',
          clasesSolicitadas: 2,
        },
      });
      expect(prisma.inscripcion.findMany).not.toHaveBeenCalled();
      expect(prisma.clase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            alumnoId: 'libre-1',
            solicitudLibreId: 'sol-1',
            inscripcionId: null,
          }),
        }),
      );
    });

    it('reconoce al alumno libre que vuelve por su celular (aunque venga con otro formato) y descuenta de su solicitud abierta', async () => {
      prisma.alumno.findMany.mockResolvedValue([
        { id: 'libre-1', nombre: 'Juan Pérez', telefono: '987654321' },
      ]);
      prisma.solicitudLibre.findMany.mockResolvedValue([
        { id: 'sol-1', clasesSolicitadas: 2 },
      ]);
      prisma.solicitudLibre.findUniqueOrThrow.mockResolvedValue({
        id: 'sol-1',
        clasesSolicitadas: 2,
      });
      prisma.clase.count.mockResolvedValue(1); // ya tiene 1 de 2 agendada

      await service.create({
        ...base,
        alumnoLibre: {
          ...libre,
          telefono: '+51 987-654-321',
          clasesSolicitadas: 5,
        },
      });

      expect(prisma.alumno.create).not.toHaveBeenCalled();
      expect(prisma.solicitudLibre.create).not.toHaveBeenCalled();
      // También pasa por el control de traslape del alumno, ya que existe.
      expect(prisma.clase.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ alumnoId: 'libre-1' }),
        }),
      );
      expect(prisma.clase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            alumnoId: 'libre-1',
            solicitudLibreId: 'sol-1',
          }),
        }),
      );
    });

    it('si ya agendó todas las clases que pidió, abre una solicitud nueva', async () => {
      prisma.alumno.findMany.mockResolvedValue([
        { id: 'libre-1', nombre: 'Juan Pérez', telefono: '987654321' },
      ]);
      prisma.solicitudLibre.findMany.mockResolvedValue([
        { id: 'sol-vieja', clasesSolicitadas: 1 },
      ]);
      prisma.clase.count.mockImplementation(({ where }) =>
        Promise.resolve(where.solicitudLibreId === 'sol-vieja' ? 1 : 0),
      );
      prisma.solicitudLibre.create.mockResolvedValue({ id: 'sol-nueva' });
      prisma.solicitudLibre.findUniqueOrThrow.mockResolvedValue({
        id: 'sol-nueva',
        clasesSolicitadas: 2,
      });

      await service.create({ ...base, alumnoLibre: libre });

      expect(prisma.solicitudLibre.create).toHaveBeenCalledWith({
        data: {
          academiaId: 'academia-1',
          alumnoId: 'libre-1',
          clasesSolicitadas: 2,
        },
      });
      expect(prisma.clase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ solicitudLibreId: 'sol-nueva' }),
        }),
      );
    });

    it('rechaza un celular inválido', async () => {
      await expect(
        service.create({ ...base, alumnoLibre: { ...libre, telefono: '12' } }),
      ).rejects.toThrow('celular');
      expect(prisma.clase.create).not.toHaveBeenCalled();
    });

    it('al reactivar una clase libre cancelada, rechaza si la solicitud ya no tiene cupo', async () => {
      prisma.clase.findUnique.mockResolvedValue({
        id: 'clase-1',
        academiaId: 'academia-1',
        alumnoId: 'libre-1',
        instructorId: 'instructor-1',
        solicitudLibreId: 'sol-1',
        inscripcionId: null,
        estado: EstadoClase.CANCELADA,
        horaInicio: LUNES(9),
        horaFin: LUNES(11),
      });
      prisma.solicitudLibre.findUniqueOrThrow.mockResolvedValue({
        id: 'sol-1',
        clasesSolicitadas: 1,
      });
      prisma.clase.count.mockResolvedValue(1); // su única clase ya se reagendó en otra

      await expect(
        service.update('clase-1', 'academia-1', {
          estado: EstadoClase.PROGRAMADA,
        }),
      ).rejects.toThrow('ya tiene agendadas');
      expect(prisma.clase.update).not.toHaveBeenCalled();
    });
  });

  describe('huecosDisponibles', () => {
    const academiaId = 'academia-1';
    const alumnoId = 'alumno-1';

    function mockHorasDisponibles(
      horasContratadas: number,
      clasesDelAlumnoParaHoras: any[] = [],
    ) {
      prisma.inscripcion.findMany.mockResolvedValue(
        horasContratadas > 0
          ? [{ horasViaPublica: horasContratadas, horasCircuito: 0 }]
          : [],
      );
      // clase.findMany se usa tanto para las horas ya usadas del alumno como para las clases del día;
      // se distingue porque solo el segundo caso filtra por academiaId.
      prisma.clase.findMany.mockImplementation((args: any) =>
        Promise.resolve(
          'academiaId' in args.where ? [] : clasesDelAlumnoParaHoras,
        ),
      );
    }

    it('retorna vacío si se pide una duración distinta de 2 horas (toda clase dura 2 horas fijas)', async () => {
      mockHorasDisponibles(10);

      const huecos = await service.huecosDisponibles(
        academiaId,
        alumnoId,
        LUNES(0),
        60,
      );
      expect(huecos).toEqual([]);
    });

    it('retorna vacío si el alumno no tiene horas disponibles', async () => {
      mockHorasDisponibles(0);

      const huecos = await service.huecosDisponibles(
        academiaId,
        alumnoId,
        LUNES(0),
        120,
      );
      expect(huecos).toEqual([]);
    });

    it('ofrece huecos en domingo (la academia trabaja los 7 días)', async () => {
      mockHorasDisponibles(10);
      prisma.instructor.findMany.mockResolvedValue([{ id: 'instructor-1' }]);

      // "ahora" muy en el pasado para no filtrar huecos por estar vencidos.
      jest.useFakeTimers().setSystemTime(new Date(2020, 0, 1));

      const huecos = await service.huecosDisponibles(
        academiaId,
        alumnoId,
        DOMINGO(0),
        120,
      );
      expect(huecos.length).toBe(TODAS_LAS_HORAS.length);
    });

    it('excluye horarios donde el alumno ya tiene clase y cuenta instructores libres', async () => {
      mockHorasDisponibles(10);
      // clasesDelDia: el alumno ya tiene clase 9-11; hay 2 instructores activos, uno ocupado toda la mañana.
      prisma.clase.findMany.mockImplementation((args: any) => {
        if ('academiaId' in args.where) {
          return Promise.resolve([
            {
              instructorId: null,
              alumnoId,
              horaInicio: LUNES(9),
              horaFin: LUNES(11),
            },
            {
              instructorId: 'instructor-2',
              alumnoId: 'otro-alumno',
              horaInicio: LUNES(7),
              horaFin: LUNES(18),
            },
          ]);
        }
        return Promise.resolve([]);
      });
      prisma.instructor.findMany.mockResolvedValue([
        { id: 'instructor-1' },
        { id: 'instructor-2' },
      ]);

      // "ahora" muy en el pasado para no filtrar huecos por estar vencidos.
      jest.useFakeTimers().setSystemTime(new Date(2020, 0, 1));

      const huecos = await service.huecosDisponibles(
        academiaId,
        alumnoId,
        LUNES(0),
        120,
      );

      // Ningún hueco debería solapar 9-11 con el alumno.
      expect(
        huecos.some(
          (h) =>
            h.horaInicio.getTime() < LUNES(11).getTime() &&
            h.horaFin.getTime() > LUNES(9).getTime(),
        ),
      ).toBe(false);
      // Fuera de esa franja, solo instructor-1 está libre (instructor-2 ocupado todo el día) → 1 disponible.
      const huecoFueraDeChoque = huecos.find(
        (h) => h.horaInicio.getTime() === LUNES(7).getTime(),
      );
      expect(huecoFueraDeChoque?.instructoresDisponibles).toBe(1);
    });

    it('no ofrece horarios que ya pasaron', async () => {
      mockHorasDisponibles(10);
      prisma.instructor.findMany.mockResolvedValue([{ id: 'instructor-1' }]);

      // "ahora" = mediodía del lunes de referencia: todo lo antes de las 12pm debe quedar excluido.
      jest.useFakeTimers().setSystemTime(LUNES(12));

      const huecos = await service.huecosDisponibles(
        academiaId,
        alumnoId,
        LUNES(0),
        120,
      );

      expect(
        huecos.every((h) => h.horaInicio.getTime() >= LUNES(12).getTime()),
      ).toBe(true);
      expect(huecos.length).toBeGreaterThan(0);
    });
  });

  describe('agendarRapido', () => {
    const academiaId = 'academia-1';
    const dtoBase = {
      alumnoId: 'alumno-1',
      horaInicio: LUNES(9).toISOString(),
      horaFin: LUNES(11).toISOString(),
    };

    function mockSinChoqueDeAlumno() {
      prisma.clase.findFirst.mockResolvedValue(null);
    }

    it('rechaza si el alumno no tiene plan contratado vigente', async () => {
      prisma.inscripcion.findMany.mockResolvedValue([]);
      prisma.clase.findMany.mockResolvedValue([]);

      await expect(service.agendarRapido(academiaId, dtoBase)).rejects.toThrow(
        'El alumno no tiene un plan contratado vigente',
      );
    });

    it('rechaza una fecha/hora que ya pasó', async () => {
      jest.setSystemTime(LUNES(10)); // "ahora" después del inicio propuesto (9am)

      await expect(service.agendarRapido(academiaId, dtoBase)).rejects.toThrow(
        /ya pasó/,
      );
    });

    it('rechaza si no le quedan suficientes horas disponibles', async () => {
      prisma.inscripcion.findMany.mockResolvedValue([
        { horasViaPublica: 1, horasCircuito: 0 },
      ]);
      // Ya usó 1 hora de su 1 hora contratada → 0 disponibles, pide 2 horas.
      prisma.clase.findMany.mockResolvedValue([
        { horaInicio: LUNES(7), horaFin: LUNES(8) },
      ]);

      await expect(service.agendarRapido(academiaId, dtoBase)).rejects.toThrow(
        /no tiene suficientes horas/,
      );
    });

    it('rechaza si el alumno ya tiene una clase en ese horario', async () => {
      prisma.inscripcion.findMany.mockResolvedValue([
        { horasViaPublica: 10, horasCircuito: 0 },
      ]);
      prisma.clase.findMany.mockImplementation((args: any) =>
        Promise.resolve('instructorId' in args.where ? [] : []),
      );
      prisma.clase.findFirst.mockResolvedValue({ id: 'choque' });

      await expect(service.agendarRapido(academiaId, dtoBase)).rejects.toThrow(
        'El alumno ya tiene una clase en ese horario',
      );
    });

    it('rechaza si no hay instructores activos', async () => {
      prisma.inscripcion.findMany.mockResolvedValue([
        { horasViaPublica: 10, horasCircuito: 0 },
      ]);
      prisma.clase.findMany.mockResolvedValue([]);
      mockSinChoqueDeAlumno();
      prisma.instructor.findMany.mockResolvedValue([]);

      await expect(service.agendarRapido(academiaId, dtoBase)).rejects.toThrow(
        'No hay instructores activos en esta academia',
      );
    });

    it('rechaza si todos los instructores están ocupados en ese horario', async () => {
      prisma.inscripcion.findMany.mockResolvedValue([
        { horasViaPublica: 10, horasCircuito: 0 },
      ]);
      mockSinChoqueDeAlumno();
      prisma.instructor.findMany.mockResolvedValue([{ id: 'instructor-1' }]);
      prisma.clase.findMany.mockImplementation((args: any) =>
        Promise.resolve(
          'instructorId' in args.where
            ? [{ instructorId: 'instructor-1' }]
            : [],
        ),
      );

      await expect(service.agendarRapido(academiaId, dtoBase)).rejects.toThrow(
        'No hay instructores disponibles en ese horario',
      );
    });

    it('asigna al instructor libre con menos clases esa semana (balanceo de carga)', async () => {
      prisma.inscripcion.findMany.mockResolvedValue([
        { horasViaPublica: 10, horasCircuito: 0 },
      ]);
      mockSinChoqueDeAlumno();
      prisma.instructor.findMany.mockResolvedValue([
        { id: 'instructor-1' },
        { id: 'instructor-2' },
      ]);
      prisma.clase.findMany.mockImplementation(
        (args: any) => Promise.resolve('instructorId' in args.where ? [] : []), // ambos libres en ese horario
      );
      prisma.clase.groupBy.mockResolvedValue([
        { instructorId: 'instructor-1', _count: { _all: 5 } },
        { instructorId: 'instructor-2', _count: { _all: 1 } },
      ]);
      prisma.clase.create.mockResolvedValue({ id: 'clase-1' });

      await service.agendarRapido(academiaId, dtoBase);

      expect(prisma.clase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ instructorId: 'instructor-2' }),
        }),
      );
    });
  });

  describe('update', () => {
    const academiaId = 'academia-1';
    const claseActual = {
      id: 'clase-1',
      academiaId,
      alumnoId: 'alumno-1',
      instructorId: 'instructor-1',
      vehiculoId: 'vehiculo-1',
      horaInicio: LUNES(9),
      horaFin: LUNES(11),
    };

    describe('completar / marcar inasistencia', () => {
      const programada = {
        ...claseActual,
        estado: EstadoClase.PROGRAMADA,
        inscripcionId: null,
        solicitudLibreId: null,
        evaluacion: null,
      };

      it.each([EstadoClase.COMPLETADA, EstadoClase.NO_ASISTIO])(
        'rechaza marcar %s una clase que todavía no empieza',
        async (estado) => {
          jest.setSystemTime(LUNES(8)); // la clase es a las 9am
          prisma.clase.findUnique.mockResolvedValue(programada);
          await expect(
            service.update('clase-1', academiaId, {
              estado,
              evaluacion:
                estado === EstadoClase.COMPLETADA
                  ? { nivel: 'EN_PROGRESO' as const }
                  : undefined,
            }),
          ).rejects.toThrow('todavía no empieza');
          expect(prisma.clase.update).not.toHaveBeenCalled();
        },
      );

      it('permite marcar inasistencia una vez que la clase ya empezó', async () => {
        jest.setSystemTime(LUNES(9, 30));
        prisma.clase.findUnique.mockResolvedValue(programada);
        prisma.clase.update.mockResolvedValue(programada);
        await service.update('clase-1', academiaId, {
          estado: EstadoClase.NO_ASISTIO,
        });
        expect(prisma.clase.update).toHaveBeenCalled();
      });

      it('no bloquea editar notas de una clase ya completada con horario futuro (dato legado)', async () => {
        jest.setSystemTime(LUNES(8));
        prisma.clase.findUnique.mockResolvedValue({
          ...programada,
          estado: EstadoClase.COMPLETADA,
          evaluacion: { id: 'e' },
        });
        prisma.clase.update.mockResolvedValue(programada);
        await service.update('clase-1', academiaId, { notas: 'corregida' });
        expect(prisma.clase.update).toHaveBeenCalled();
      });
    });

    it('lanza NotFoundException si la clase no existe', async () => {
      prisma.clase.findUnique.mockResolvedValue(null);
      await expect(
        service.update('inexistente', academiaId, {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza ForbiddenException si la clase es de otra academia', async () => {
      prisma.clase.findUnique.mockResolvedValue(claseActual);
      await expect(
        service.update('clase-1', 'otra-academia', {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('no revalida traslapes si el horario no cambia', async () => {
      prisma.clase.findUnique.mockResolvedValue(claseActual);
      prisma.clase.update.mockResolvedValue({
        ...claseActual,
        notas: 'actualizada',
      });

      await service.update('clase-1', academiaId, { notas: 'actualizada' });

      expect(prisma.clase.findFirst).not.toHaveBeenCalled();
      expect(prisma.clase.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'clase-1' },
          data: expect.objectContaining({ notas: 'actualizada' }),
        }),
      );
    });

    it('revalida traslapes (excluyendo la propia clase) si el horario cambia', async () => {
      prisma.clase.findUnique.mockResolvedValue(claseActual);
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.update.mockResolvedValue(claseActual);

      const nuevoInicio = LUNES(14).toISOString();
      const nuevoFin = LUNES(16).toISOString();
      await service.update('clase-1', academiaId, {
        horaInicio: nuevoInicio,
        horaFin: nuevoFin,
      });

      expect(prisma.clase.findFirst).toHaveBeenCalledTimes(3); // instructor + alumno + vehículo
      for (const llamada of prisma.clase.findFirst.mock.calls) {
        expect(llamada[0].where.id).toEqual({ not: 'clase-1' });
      }
    });

    it('rechaza si el nuevo horario se traslapa con otra clase', async () => {
      prisma.clase.findUnique.mockResolvedValue(claseActual);
      prisma.clase.findFirst.mockImplementation((args: any) =>
        Promise.resolve('instructorId' in args.where ? { id: 'choque' } : null),
      );

      await expect(
        service.update('clase-1', academiaId, {
          horaInicio: LUNES(14).toISOString(),
          horaFin: LUNES(16).toISOString(),
        }),
      ).rejects.toThrow('El instructor ya tiene una clase en ese horario');
      expect(prisma.clase.update).not.toHaveBeenCalled();
    });

    it('permite editar (sin mover el horario) una clase con horario "legado" que ya no calza con las horas válidas', async () => {
      // Clase histórica de 04:00 a 07:00, fuera del horario y duración actuales.
      // Debe poder seguir editándose mientras no se reprograme.
      const claseLegado = {
        ...claseActual,
        horaInicio: LUNES(4),
        horaFin: LUNES(7),
      };
      prisma.clase.findUnique.mockResolvedValue(claseLegado);
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.update.mockResolvedValue({
        ...claseLegado,
        notas: 'corregido',
      });

      await expect(
        service.update('clase-1', academiaId, {
          horaInicio: LUNES(4).toISOString(),
          horaFin: LUNES(7).toISOString(),
          notas: 'corregido',
        }),
      ).resolves.toBeDefined();

      expect(prisma.clase.update).toHaveBeenCalled();
    });

    it('permite editar una clase ya pasada si el horario reenviado no cambia', async () => {
      // El modal de edición reenvía siempre horaInicio/horaFin, aunque el usuario solo haya
      // tocado las notas — no debe rechazarse solo porque la clase ya pasó (sí revalida
      // traslapes igual, como con cualquier otro horario reenviado; ver test de arriba).
      jest.setSystemTime(LUNES(15)); // "ahora" después de la clase (9-11am)
      prisma.clase.findUnique.mockResolvedValue(claseActual);
      prisma.clase.findFirst.mockResolvedValue(null);
      prisma.clase.update.mockResolvedValue({
        ...claseActual,
        notas: 'corregido',
      });

      await expect(
        service.update('clase-1', academiaId, {
          horaInicio: LUNES(9).toISOString(),
          horaFin: LUNES(11).toISOString(),
          notas: 'corregido',
        }),
      ).resolves.toBeDefined();

      expect(prisma.clase.update).toHaveBeenCalled();
    });

    it('permite mover una clase a otro horario que también ya pasó (regularización)', async () => {
      jest.setSystemTime(LUNES(15)); // "ahora" después de la clase original (9-11am)
      prisma.clase.findUnique.mockResolvedValue(claseActual);

      await expect(
        service.update('clase-1', academiaId, {
          horaInicio: LUNES(11).toISOString(), // otro bloque válido, antes de "ahora" (3pm)
          horaFin: LUNES(13).toISOString(),
        }),
      ).resolves.toBeDefined();
      expect(prisma.clase.update).toHaveBeenCalled();
    });
  });

  describe('findSemana — numeración "clase N de M"', () => {
    const plan = { horasViaPublica: 8, horasCircuito: 2 }; // 10h = 5 clases de 2h
    const clase = (id: string, extra: object) => ({
      id,
      estado: EstadoClase.PROGRAMADA,
      inscripcionId: null,
      solicitudLibreId: null,
      inscripcion: null,
      solicitudLibre: null,
      ...extra,
    });

    it('respeta el número y el total fijados a mano, y las clases siguientes continúan desde ahí', async () => {
      prisma.clase.findMany
        .mockResolvedValueOnce(
          ['c1', 'c2', 'c3', 'c4'].map((id) =>
            clase(id, { inscripcionId: 'insc', inscripcion: plan }),
          ),
        )
        .mockResolvedValueOnce([
          { id: 'c1', inscripcionId: 'insc', solicitudLibreId: null },
          {
            id: 'c2',
            inscripcionId: 'insc',
            solicitudLibreId: null,
            numeroManual: 7,
            totalManual: 12,
          },
          { id: 'c3', inscripcionId: 'insc', solicitudLibreId: null },
          { id: 'c4', inscripcionId: 'insc', solicitudLibreId: null },
        ]);

      const r = await service.findSemana('academia-1', LUNES(0), LUNES(23));
      expect(
        Object.fromEntries(
          r.map((c) => [c.id, [c.numeroClase, c.totalClases]]),
        ),
      ).toEqual({ c1: [1, 5], c2: [7, 12], c3: [8, 12], c4: [9, 12] });
    });

    it('numera por plan o pedido libre, contando todas sus clases (no solo las de la semana)', async () => {
      prisma.clase.findMany
        // 1) clases de la semana visible
        .mockResolvedValueOnce([
          clase('c3', { inscripcionId: 'insc', inscripcion: plan }),
          clase('c5', { inscripcionId: 'insc', inscripcion: plan }),
          clase('l1', {
            solicitudLibreId: 'sol',
            solicitudLibre: { clasesSolicitadas: 2 },
          }),
          clase('cancelada', {
            inscripcionId: 'insc',
            inscripcion: plan,
            estado: EstadoClase.CANCELADA,
          }),
        ])
        // 2) todas las clases vigentes de esos planes/pedidos, en orden de fecha
        .mockResolvedValueOnce(
          ['c1', 'c2', 'c3', 'c4', 'c5']
            .map((id) => ({
              id,
              inscripcionId: 'insc',
              solicitudLibreId: null,
            }))
            .concat([
              { id: 'l1', inscripcionId: null, solicitudLibreId: 'sol' },
            ] as never),
        );

      const r = await service.findSemana('academia-1', LUNES(0), LUNES(23));
      const porId = Object.fromEntries(
        r.map((c) => [c.id, [c.numeroClase, c.totalClases]]),
      );

      expect(porId).toEqual({
        c3: [3, 5],
        c5: [5, 5],
        l1: [1, 2],
        cancelada: [null, null],
      });
      // Solo PROGRAMADA/COMPLETADA ocupan un número
      expect(prisma.clase.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            estado: { in: [EstadoClase.PROGRAMADA, EstadoClase.COMPLETADA] },
          }),
        }),
      );
    });
  });

  describe('remove', () => {
    it('cancela la clase en vez de borrarla', async () => {
      prisma.clase.findUnique.mockResolvedValue({
        id: 'clase-1',
        academiaId: 'academia-1',
      });
      prisma.clase.update.mockResolvedValue({
        id: 'clase-1',
        estado: EstadoClase.CANCELADA,
      });

      await service.remove('clase-1', 'academia-1');

      expect(prisma.clase.update).toHaveBeenCalledWith({
        where: { id: 'clase-1' },
        data: { estado: EstadoClase.CANCELADA },
      });
    });
  });

  describe('bloquesLibres', () => {
    const academiaId = 'academia-1';

    // Como las horas de inicio ahora están cada 1 hora (no cada 2 como los bloques fijos de
    // antes), una sola clase de 2 horas se solapa con hasta 3 horas de inicio candidatas (la
    // que coincide exacto, y una a cada lado) — no solo con la que arranca igual que ella.
    const sinHoras = (excluidas: number[]) =>
      TODAS_LAS_HORAS.filter((h) => !excluidas.includes(h));

    it('en domingo devuelve las mismas horas igual que cualquier otro día', async () => {
      prisma.clase.findMany.mockResolvedValue([]);
      const bloques = await service.bloquesLibres(academiaId, DOMINGO(0), {});
      expect(bloques).toEqual(TODAS_LAS_HORAS);
    });

    it('sin filtros ni clases ese día, devuelve todas las horas válidas', async () => {
      prisma.clase.findMany.mockResolvedValue([]);
      const bloques = await service.bloquesLibres(academiaId, LUNES(0), {});
      expect(bloques).toEqual(TODAS_LAS_HORAS);
    });

    it('excluye las horas que se solapan si el instructor elegido ya tiene clase ahí, pero no le importa a otro instructor', async () => {
      prisma.clase.findMany.mockResolvedValue([
        {
          alumnoId: 'otro-alumno',
          instructorId: 'instructor-1',
          vehiculoId: null,
          horaInicio: LUNES(9),
          horaFin: LUNES(11),
        },
      ]);

      const paraInstructor1 = await service.bloquesLibres(
        academiaId,
        LUNES(0),
        { instructorId: 'instructor-1' },
      );
      expect(paraInstructor1).toEqual(sinHoras([8, 9, 10]));

      const paraInstructor2 = await service.bloquesLibres(
        academiaId,
        LUNES(0),
        { instructorId: 'instructor-2' },
      );
      expect(paraInstructor2).toEqual(TODAS_LAS_HORAS);
    });

    it('excluye las horas que se solapan si el alumno elegido ya tiene clase ahí, sin importar el instructor', async () => {
      prisma.clase.findMany.mockResolvedValue([
        {
          alumnoId: 'alumno-1',
          instructorId: 'instructor-9',
          vehiculoId: null,
          horaInicio: LUNES(14),
          horaFin: LUNES(16),
        },
      ]);

      const bloques = await service.bloquesLibres(academiaId, LUNES(0), {
        alumnoId: 'alumno-1',
        instructorId: 'instructor-1',
      });
      // 13:00 también choca (13-15 se cruza con 14-16) ahora que no hay refrigerio.
      expect(bloques).toEqual(sinHoras([13, 14, 15]));
    });

    it('excluye las horas que se solapan si el vehículo elegido ya está asignado ahí', async () => {
      prisma.clase.findMany.mockResolvedValue([
        {
          alumnoId: 'otro',
          instructorId: 'otro',
          vehiculoId: 'vehiculo-1',
          horaInicio: LUNES(16),
          horaFin: LUNES(18),
        },
      ]);

      const bloques = await service.bloquesLibres(academiaId, LUNES(0), {
        vehiculoId: 'vehiculo-1',
      });
      expect(bloques).toEqual(sinHoras([15, 16, 17]));
    });

    it('no excluye las horas que no se traslapan con la clase existente', async () => {
      prisma.clase.findMany.mockResolvedValue([
        {
          alumnoId: 'alumno-1',
          instructorId: 'instructor-1',
          vehiculoId: null,
          horaInicio: LUNES(9),
          horaFin: LUNES(11),
        },
      ]);

      const bloques = await service.bloquesLibres(academiaId, LUNES(0), {
        alumnoId: 'alumno-1',
        instructorId: 'instructor-1',
      });
      // 6 y 7 (terminan antes de las 9) y 11 en adelante (empiezan cuando la clase ya terminó)
      // siguen libres; solo 8, 9 y 10 se solapan con la clase 9-11.
      expect(bloques).toEqual(sinHoras([8, 9, 10]));
    });

    it('con excluirClaseId, la propia clase no cuenta como choque (permite editar sin perder su horario)', async () => {
      prisma.clase.findMany.mockImplementation((args: any) => {
        // Simula que Prisma ya filtró la clase excluida (igual que la query real).
        if (args.where.id?.not === 'clase-1') return Promise.resolve([]);
        return Promise.resolve([
          {
            alumnoId: 'alumno-1',
            instructorId: 'instructor-1',
            vehiculoId: null,
            horaInicio: LUNES(9),
            horaFin: LUNES(11),
          },
        ]);
      });

      const bloques = await service.bloquesLibres(
        academiaId,
        LUNES(0),
        { alumnoId: 'alumno-1', instructorId: 'instructor-1' },
        'clase-1',
      );
      expect(bloques).toEqual(TODAS_LAS_HORAS);
      expect(prisma.clase.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { not: 'clase-1' } }),
        }),
      );
    });

    it('también ofrece horas que ya pasaron (para regularizar clases)', async () => {
      prisma.clase.findMany.mockResolvedValue([]);
      jest.setSystemTime(LUNES(12));

      const bloques = await service.bloquesLibres(academiaId, LUNES(0), {});
      expect(bloques).toEqual(TODAS_LAS_HORAS);
    });
  });
});
