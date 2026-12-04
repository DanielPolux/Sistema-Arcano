import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Alumno, EstadoClase, TipoAlumno } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAlumnoDto } from './dto/create-alumno.dto';
import { UpdateAlumnoDto } from './dto/update-alumno.dto';
import { CreateAlumnoConInscripcionDto } from './dto/create-alumno-con-inscripcion.dto';

export type EstadoAlumno = 'ACTIVO' | 'INACTIVO';

@Injectable()
export class AlumnosService {
  constructor(private prisma: PrismaService) {}

  /**
   * Decora cada alumno con `estado` (ACTIVO/INACTIVO), derivado igual que
   * `HorariosService.calcularHorasDisponibles` (mismo criterio de "horas disponibles" que decide
   * si se puede agendar): ACTIVO si tiene al menos una inscripción activa Y todavía le quedan
   * horas contratadas por dictar; INACTIVO si no tiene ninguna inscripción activa (nunca se
   * matriculó o su plan quedó desactivado) o si ya usó todas las horas contratadas (culminó el
   * plan). No se guarda en la tabla — se recalcula en cada lectura a partir de Inscripcion/Clase,
   * mismo espíritu que el resto de los campos derivados del sistema (ver saldoPendiente en
   * InscripcionesService.conSaldos).
   *
   * Alumnos LIBRE (sin inscripción, ver horarios/solicitud-libre.ts): ACTIVO mientras tengan una
   * clase PROGRAMADA o clases pedidas todavía sin agendar; sus horas de plan son siempre 0.
   */
  private async conEstado<T extends Alumno>(
    alumnos: T[],
  ): Promise<
    (T & {
      estado: EstadoAlumno;
      horasContratadas: number;
      horasComprometidas: number;
      horasRealizadas: number;
      horasDisponibles: number;
      clasesLibresPendientes: number;
    })[]
  > {
    if (alumnos.length === 0) return [];
    const alumnoIds = alumnos.map((a) => a.id);

    const [inscripcionesActivas, clases, solicitudesLibres] = await Promise.all(
      [
        this.prisma.inscripcion.findMany({
          where: { alumnoId: { in: alumnoIds }, activo: true },
          select: {
            alumnoId: true,
            horasViaPublica: true,
            horasCircuito: true,
          },
        }),
        this.prisma.clase.findMany({
          where: {
            alumnoId: { in: alumnoIds },
            estado: { in: [EstadoClase.COMPLETADA, EstadoClase.PROGRAMADA] },
            inscripcion: { estado: 'ACTIVA', activo: true },
          },
          select: {
            alumnoId: true,
            horaInicio: true,
            horaFin: true,
            estado: true,
          },
        }),
        this.prisma.solicitudLibre.findMany({
          where: { alumnoId: { in: alumnoIds } },
          select: {
            alumnoId: true,
            clasesSolicitadas: true,
            clases: { select: { estado: true } },
          },
        }),
      ],
    );

    // Por alumno libre: clases pedidas aún sin agendar, y si tiene alguna programada.
    const pendientesLibres = new Map<string, number>();
    const conClaseProgramada = new Set<string>();
    for (const s of solicitudesLibres) {
      const usadas = s.clases.filter(
        (c) =>
          c.estado === EstadoClase.PROGRAMADA ||
          c.estado === EstadoClase.COMPLETADA,
      ).length;
      pendientesLibres.set(
        s.alumnoId,
        (pendientesLibres.get(s.alumnoId) ?? 0) +
          Math.max(0, s.clasesSolicitadas - usadas),
      );
      if (s.clases.some((c) => c.estado === EstadoClase.PROGRAMADA))
        conClaseProgramada.add(s.alumnoId);
    }

    const contratadasPorAlumno = new Map<string, number>();
    for (const i of inscripcionesActivas) {
      const horas = i.horasViaPublica + i.horasCircuito;
      contratadasPorAlumno.set(
        i.alumnoId,
        (contratadasPorAlumno.get(i.alumnoId) ?? 0) + horas,
      );
    }

    const usadasPorAlumno = new Map<string, number>();
    const realizadasPorAlumno = new Map<string, number>();
    for (const c of clases) {
      const horas = (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000;
      usadasPorAlumno.set(
        c.alumnoId,
        (usadasPorAlumno.get(c.alumnoId) ?? 0) + horas,
      );
      if (c.estado === EstadoClase.COMPLETADA)
        realizadasPorAlumno.set(
          c.alumnoId,
          (realizadasPorAlumno.get(c.alumnoId) ?? 0) + horas,
        );
    }

    return alumnos.map((a) => {
      const contratadas = contratadasPorAlumno.get(a.id) ?? 0;
      const disponibles = contratadas - (usadasPorAlumno.get(a.id) ?? 0);
      const pendientes = pendientesLibres.get(a.id) ?? 0;
      const estado: EstadoAlumno =
        a.tipo === TipoAlumno.LIBRE
          ? pendientes > 0 || conClaseProgramada.has(a.id)
            ? 'ACTIVO'
            : 'INACTIVO'
          : contratadas > 0 && disponibles > 0
            ? 'ACTIVO'
            : 'INACTIVO';
      return {
        ...a,
        estado,
        horasContratadas: contratadas,
        horasComprometidas: usadasPorAlumno.get(a.id) ?? 0,
        horasRealizadas: realizadasPorAlumno.get(a.id) ?? 0,
        horasDisponibles: Math.max(0, disponibles),
        clasesLibresPendientes: pendientes,
      };
    });
  }

  /**
   * Registro combinado (ver README/mockup "Ficha de inscripción"): crea el Alumno y, si se
   * completó la sección de inscripción, la Inscripcion junto con él, en una sola transacción —
   * si algo falla (p. ej. un plan que ya no pertenece a esta academia) no queda un alumno a medias.
   */
  async crearConInscripcion(
    academiaId: string,
    dto: CreateAlumnoConInscripcionDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const alumno = await tx.alumno.create({
        data: {
          ...dto.alumno,
          academiaId,
          fechaNacimiento: dto.alumno.fechaNacimiento
            ? new Date(dto.alumno.fechaNacimiento)
            : undefined,
        },
      });

      if (!dto.inscripcion) {
        return { alumno, inscripcion: null };
      }

      const { planId, categoriaId, formaPagoId } = dto.inscripcion;
      const [plan, categoria, formaPago] = await Promise.all([
        tx.plan.findUnique({ where: { id: planId } }),
        tx.categoriaLicencia.findUnique({ where: { id: categoriaId } }),
        tx.formaPago.findUnique({ where: { id: formaPagoId } }),
      ]);
      if (!plan || !plan.activo || plan.academiaId !== academiaId)
        throw new BadRequestException('Plan inválido para esta academia');
      if (
        !categoria ||
        !categoria.activo ||
        categoria.academiaId !== academiaId
      ) {
        throw new BadRequestException(
          'Categoría de licencia inválida para esta academia',
        );
      }
      if (
        !formaPago ||
        !formaPago.activo ||
        formaPago.academiaId !== academiaId
      ) {
        throw new BadRequestException(
          'Forma de pago inválida para esta academia',
        );
      }

      const inscripcion = await tx.inscripcion.create({
        data: {
          academiaId,
          alumnoId: alumno.id,
          planId,
          nombrePlan: plan.nombre,
          horasViaPublica: plan.horasViaPublica,
          horasCircuito: plan.horasCircuito,
          categoriaId,
          formaPagoId,
          fechaInicio: new Date(dto.inscripcion.fechaInicio),
          monto: dto.inscripcion.monto,
          notas: dto.inscripcion.notas,
        },
        include: {
          plan: { select: { id: true, nombre: true } },
          categoria: { select: { id: true, nombre: true } },
          formaPago: { select: { id: true, nombre: true } },
        },
      });

      return { alumno, inscripcion };
    });
  }

  create(dto: CreateAlumnoDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.alumno.create({
      data: {
        ...dto,
        academiaId: dto.academiaId,
        fechaNacimiento: dto.fechaNacimiento
          ? new Date(dto.fechaNacimiento)
          : undefined,
      },
    });
  }

  // academiaId === null solo lo puede pedir SUPER_ADMIN (ver todas las academias)
  async findAll(academiaId: string | null) {
    const alumnos = await this.prisma.alumno.findMany({
      where: academiaId ? { academiaId } : undefined,
      orderBy: { nombre: 'asc' },
    });
    return this.conEstado(alumnos);
  }

  async findOne(id: string, academiaId: string | null) {
    const alumno = await this.prisma.alumno.findUnique({ where: { id } });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    if (academiaId && alumno.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a este alumno');
    }
    return (await this.conEstado([alumno]))[0];
  }

  async update(id: string, academiaId: string | null, dto: UpdateAlumnoDto) {
    await this.findOne(id, academiaId);
    return this.prisma.alumno.update({
      where: { id },
      data: {
        ...dto,
        fechaNacimiento:
          dto.fechaNacimiento === undefined
            ? undefined
            : dto.fechaNacimiento
              ? new Date(dto.fechaNacimiento)
              : null,
      },
    });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.alumno.update({
      where: { id },
      data: { activo: false },
    });
  }
}
