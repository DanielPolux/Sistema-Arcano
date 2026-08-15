import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInscripcionDto } from './dto/create-inscripcion.dto';
import { UpdateInscripcionDto } from './dto/update-inscripcion.dto';

const INCLUDE_RELACIONES = {
  alumno: { select: { id: true, nombre: true } },
  plan: { select: { id: true, nombre: true, precio: true, horasViaPublica: true, horasCircuito: true } },
  categoria: { select: { id: true, nombre: true } },
  formaPago: { select: { id: true, nombre: true } },
} satisfies Prisma.InscripcionInclude;

type InscripcionConRelaciones = Prisma.InscripcionGetPayload<{ include: typeof INCLUDE_RELACIONES }>;

@Injectable()
export class InscripcionesService {
  constructor(private prisma: PrismaService) {}

  /** Alumno, plan, categoría y forma de pago deben pertenecer a la misma academia que la inscripción. */
  private async validarPertenencia(
    academiaId: string,
    partes: { alumnoId?: string; planId?: string; categoriaId?: string; formaPagoId?: string },
  ) {
    const [alumno, plan, categoria, formaPago] = await Promise.all([
      partes.alumnoId ? this.prisma.alumno.findUnique({ where: { id: partes.alumnoId } }) : null,
      partes.planId ? this.prisma.plan.findUnique({ where: { id: partes.planId } }) : null,
      partes.categoriaId ? this.prisma.categoriaLicencia.findUnique({ where: { id: partes.categoriaId } }) : null,
      partes.formaPagoId ? this.prisma.formaPago.findUnique({ where: { id: partes.formaPagoId } }) : null,
    ]);

    if (partes.alumnoId && (!alumno || alumno.academiaId !== academiaId)) {
      throw new BadRequestException('Alumno inválido para esta academia');
    }
    if (partes.planId && (!plan || plan.academiaId !== academiaId)) {
      throw new BadRequestException('Plan inválido para esta academia');
    }
    if (partes.categoriaId && (!categoria || categoria.academiaId !== academiaId)) {
      throw new BadRequestException('Categoría de licencia inválida para esta academia');
    }
    if (partes.formaPagoId && (!formaPago || formaPago.academiaId !== academiaId)) {
      throw new BadRequestException('Forma de pago inválida para esta academia');
    }
  }

  /** Agrega totalPagado/saldoPendiente (derivados de Pago, ver PagosService) a cada inscripción. */
  private async conSaldos(inscripciones: InscripcionConRelaciones[]) {
    if (inscripciones.length === 0) return [];

    const agregados = await this.prisma.pago.groupBy({
      by: ['inscripcionId'],
      where: { inscripcionId: { in: inscripciones.map((i) => i.id) }, anulado: false },
      _sum: { monto: true },
    });
    const pagadoPorInscripcion = new Map(agregados.map((a) => [a.inscripcionId, Number(a._sum.monto ?? 0)]));

    return inscripciones.map((i) => {
      const totalPagado = pagadoPorInscripcion.get(i.id) ?? 0;
      return {
        ...i,
        totalPagado: Math.round(totalPagado * 100) / 100,
        saldoPendiente: Math.round((Number(i.monto) - totalPagado) * 100) / 100,
      };
    });
  }

  async create(dto: CreateInscripcionDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    await this.validarPertenencia(dto.academiaId, {
      alumnoId: dto.alumnoId,
      planId: dto.planId,
      categoriaId: dto.categoriaId,
      formaPagoId: dto.formaPagoId,
    });

    const inscripcion = await this.prisma.inscripcion.create({
      data: {
        academiaId: dto.academiaId,
        alumnoId: dto.alumnoId,
        planId: dto.planId,
        categoriaId: dto.categoriaId,
        fechaInicio: new Date(dto.fechaInicio),
        monto: dto.monto,
        formaPagoId: dto.formaPagoId,
        notas: dto.notas,
      },
      include: INCLUDE_RELACIONES,
    });
    return (await this.conSaldos([inscripcion]))[0];
  }

  async findAll(academiaId: string | null, alumnoId?: string) {
    const inscripciones = await this.prisma.inscripcion.findMany({
      where: { academiaId: academiaId ?? undefined, alumnoId },
      include: INCLUDE_RELACIONES,
      orderBy: { createdAt: 'desc' },
    });
    return this.conSaldos(inscripciones);
  }

  async findOne(id: string, academiaId: string | null) {
    const inscripcion = await this.prisma.inscripcion.findUnique({ where: { id }, include: INCLUDE_RELACIONES });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada');
    if (academiaId && inscripcion.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta inscripción');
    }
    return (await this.conSaldos([inscripcion]))[0];
  }

  async update(id: string, academiaId: string | null, dto: UpdateInscripcionDto) {
    const actual = await this.findOne(id, academiaId);

    if (dto.alumnoId || dto.planId || dto.categoriaId || dto.formaPagoId) {
      await this.validarPertenencia(actual.academiaId, {
        alumnoId: dto.alumnoId,
        planId: dto.planId,
        categoriaId: dto.categoriaId,
        formaPagoId: dto.formaPagoId,
      });
    }

    const inscripcion = await this.prisma.inscripcion.update({
      where: { id },
      data: { ...dto, fechaInicio: dto.fechaInicio ? new Date(dto.fechaInicio) : undefined },
      include: INCLUDE_RELACIONES,
    });
    return (await this.conSaldos([inscripcion]))[0];
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.inscripcion.update({ where: { id }, data: { activo: false } });
  }
}
