import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEvaluacionDto } from './dto/create-evaluacion.dto';

const INCLUDE_RELACIONES = {
  clase: {
    select: {
      id: true,
      horaInicio: true,
      horaFin: true,
      tipoPractica: true,
      alumno: { select: { id: true, nombre: true } },
      instructor: { select: { id: true, nombre: true } },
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
  async upsert(academiaId: string | null, dto: CreateEvaluacionDto, instructorIdRestriccion?: string) {
    const clase = await this.prisma.clase.findUnique({ where: { id: dto.claseId } });
    if (!clase) throw new NotFoundException('Clase no encontrada');
    if (academiaId && clase.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta clase');
    }
    if (instructorIdRestriccion && clase.instructorId !== instructorIdRestriccion) {
      throw new ForbiddenException('Solo puedes evaluar tus propias clases');
    }

    return this.prisma.evaluacion.upsert({
      where: { claseId: dto.claseId },
      create: { claseId: dto.claseId, nivel: dto.nivel, observaciones: dto.observaciones },
      update: { nivel: dto.nivel, observaciones: dto.observaciones },
      include: INCLUDE_RELACIONES,
    });
  }

  findAll(academiaId: string | null, filtros?: { alumnoId?: string; instructorId?: string }) {
    return this.prisma.evaluacion.findMany({
      where: {
        clase: {
          academiaId: academiaId ?? undefined,
          alumnoId: filtros?.alumnoId,
          instructorId: filtros?.instructorId,
        },
      },
      include: INCLUDE_RELACIONES,
      orderBy: { createdAt: 'desc' },
    });
  }
}
