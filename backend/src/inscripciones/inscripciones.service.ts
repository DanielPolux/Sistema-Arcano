import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInscripcionDto } from './dto/create-inscripcion.dto';
import { UpdateInscripcionDto } from './dto/update-inscripcion.dto';

const INCLUDE_RELACIONES = {
  alumno: { select: { id: true, nombre: true } },
  plan: { select: { id: true, nombre: true, precio: true, horasViaPublica: true, horasCircuito: true } },
} satisfies Prisma.InscripcionInclude;

@Injectable()
export class InscripcionesService {
  constructor(private prisma: PrismaService) {}

  /** El alumno y el plan deben pertenecer a la misma academia que la inscripción. */
  private async validarPertenencia(academiaId: string, alumnoId: string, planId: string) {
    const [alumno, plan] = await Promise.all([
      this.prisma.alumno.findUnique({ where: { id: alumnoId } }),
      this.prisma.plan.findUnique({ where: { id: planId } }),
    ]);

    if (!alumno || alumno.academiaId !== academiaId) throw new BadRequestException('Alumno inválido para esta academia');
    if (!plan || plan.academiaId !== academiaId) throw new BadRequestException('Plan inválido para esta academia');
  }

  async create(dto: CreateInscripcionDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    await this.validarPertenencia(dto.academiaId, dto.alumnoId, dto.planId);

    return this.prisma.inscripcion.create({
      data: {
        academiaId: dto.academiaId,
        alumnoId: dto.alumnoId,
        planId: dto.planId,
        categoria: dto.categoria,
        fechaInicio: new Date(dto.fechaInicio),
        monto: dto.monto,
        formaPago: dto.formaPago,
        estadoPago: dto.estadoPago,
        fechaPago: dto.fechaPago ? new Date(dto.fechaPago) : undefined,
        notas: dto.notas,
      },
      include: INCLUDE_RELACIONES,
    });
  }

  findAll(academiaId: string | null, alumnoId?: string) {
    return this.prisma.inscripcion.findMany({
      where: { academiaId: academiaId ?? undefined, alumnoId },
      include: INCLUDE_RELACIONES,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const inscripcion = await this.prisma.inscripcion.findUnique({ where: { id }, include: INCLUDE_RELACIONES });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada');
    if (academiaId && inscripcion.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta inscripción');
    }
    return inscripcion;
  }

  async update(id: string, academiaId: string | null, dto: UpdateInscripcionDto) {
    const actual = await this.findOne(id, academiaId);

    if (dto.alumnoId || dto.planId) {
      await this.validarPertenencia(actual.academiaId, dto.alumnoId ?? actual.alumnoId, dto.planId ?? actual.planId);
    }

    return this.prisma.inscripcion.update({
      where: { id },
      data: {
        ...dto,
        fechaInicio: dto.fechaInicio ? new Date(dto.fechaInicio) : undefined,
        fechaPago: dto.fechaPago ? new Date(dto.fechaPago) : undefined,
      },
      include: INCLUDE_RELACIONES,
    });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.inscripcion.update({ where: { id }, data: { activo: false } });
  }
}
