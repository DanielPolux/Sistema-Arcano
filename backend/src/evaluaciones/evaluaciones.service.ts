import { guardarEvaluacion } from './guardar-evaluacion';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { FiltrosEvaluacionesDto } from './dto/filtros-evaluaciones.dto';
import { fechaPago } from '../pagos/fecha-pago';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEvaluacionDto } from './dto/create-evaluacion.dto';

const INCLUDE_RELACIONES = {
  revisiones: { orderBy: { fecha: 'desc' } },
  clase: {
    select: {
      id: true,
      inscripcionId: true,
      inscripcion: {
        select: { id: true, nombrePlan: true, fechaInicio: true },
      },
      horaInicio: true,
      horaFin: true,
      tipoPractica: true,
      alumno: { select: { id: true, nombre: true, documentoId: true } },
      instructor: { select: { id: true, nombre: true, usuarioId: true } },
    },
  },
} satisfies Prisma.EvaluacionInclude;

@Injectable()
export class EvaluacionesService {
  constructor(private prisma: PrismaService) {}

  /**
   * Crea la evaluación de una clase o, si ya tenía una, la corrige (upsert 1-a-1 con Clase).
   * `instructorIdRestriccion` limita a que un INSTRUCTOR solo evalúe sus propias clases.
   */
  async upsert(
    academiaId: string | null,
    dto: CreateEvaluacionDto,
    instructorIdRestriccion?: string,
    autor?: JwtPayload,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM clases WHERE id = ${dto.claseId} FOR UPDATE`;
      const clase = await tx.clase.findUnique({ where: { id: dto.claseId } });
      if (!clase) throw new NotFoundException('Clase no encontrada');
      if (academiaId && clase.academiaId !== academiaId) {
        throw new ForbiddenException('No tienes acceso a esta clase');
      }
      if (
        instructorIdRestriccion &&
        clase.instructorId !== instructorIdRestriccion
      ) {
        throw new ForbiddenException('Solo puedes evaluar tus propias clases');
      }

      if (clase.estado !== 'COMPLETADA')
        throw new BadRequestException(
          'Solo se pueden evaluar clases completadas',
        );
      await guardarEvaluacion(tx, dto, autor);
      return tx.evaluacion.findUniqueOrThrow({
        where: { claseId: dto.claseId },
        include: INCLUDE_RELACIONES,
      });
    });
  }

  async findAll(
    academiaId: string | null,
    filtros?: FiltrosEvaluacionesDto,
    autor?: JwtPayload,
  ) {
    if (filtros?.desde) fechaPago(filtros.desde);
    if (filtros?.hasta) fechaPago(filtros.hasta);
    if (filtros?.desde && filtros.hasta && filtros.desde > filtros.hasta)
      throw new BadRequestException(
        'La fecha inicial no puede ser posterior a la final',
      );
    const desde = filtros?.desde
      ? new Date(filtros.desde + 'T00:00:00-05:00')
      : undefined;
    const hasta = filtros?.hasta
      ? new Date(
          new Date(filtros.hasta + 'T00:00:00-05:00').getTime() + 86400000,
        )
      : undefined;
    const resultados = await this.prisma.evaluacion.findMany({
      where: {
        nivel: filtros?.nivel,
        clase: {
          estado: 'COMPLETADA',
          inscripcionId: filtros?.inscripcionId,
          horaInicio: { gte: desde, lt: hasta },
          alumno: filtros?.busqueda?.trim()
            ? {
                OR: [
                  {
                    nombre: {
                      contains: filtros.busqueda.trim(),
                      mode: 'insensitive',
                    },
                  },
                  {
                    documentoId: {
                      contains: filtros.busqueda.trim(),
                      mode: 'insensitive',
                    },
                  },
                ],
              }
            : undefined,
          academiaId: academiaId ?? undefined,
          alumnoId: filtros?.alumnoId,
          instructorId: filtros?.instructorId,
        },
      },
      include: INCLUDE_RELACIONES,
      orderBy: { clase: { horaInicio: 'desc' } },
    });
    return resultados.map((e) => ({
      ...e,
      puedeEditar:
        !!autor &&
        (autor.rol === 'SUPER_ADMIN' ||
          autor.rol === 'ADMIN_ACADEMIA' ||
          e.clase.instructor.usuarioId === autor.sub),
    }));
  }
}
