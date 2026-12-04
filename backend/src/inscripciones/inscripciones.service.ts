import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInscripcionDto } from './dto/create-inscripcion.dto';
import { UpdateInscripcionDto } from './dto/update-inscripcion.dto';
import { recalcularEstadoPago } from '../pagos/recalcular-estado-pago';
import { bloquearInscripcion } from '../pagos/bloquear-inscripcion';

const INCLUDE_RELACIONES = {
  clases: {
    select: {
      id: true,
      horaInicio: true,
      horaFin: true,
      estado: true,
      tipoPractica: true,
      evaluacion: true,
      instructor: { select: { nombre: true } },
    },
  },
  alumno: { select: { id: true, nombre: true } },
  plan: {
    select: {
      id: true,
      nombre: true,
      precio: true,
      horasViaPublica: true,
      horasCircuito: true,
    },
  },
  categoria: { select: { id: true, nombre: true } },
  formaPago: { select: { id: true, nombre: true } },
} satisfies Prisma.InscripcionInclude;

type InscripcionConRelaciones = Prisma.InscripcionGetPayload<{
  include: typeof INCLUDE_RELACIONES;
}>;

@Injectable()
export class InscripcionesService {
  constructor(private prisma: PrismaService) {}

  /** Alumno, plan, categoría y forma de pago deben pertenecer a la misma academia que la inscripción. */
  private async validarPertenencia(
    academiaId: string,
    partes: {
      alumnoId?: string;
      planId?: string;
      categoriaId?: string;
      formaPagoId?: string;
    },
  ) {
    const [alumno, plan, categoria, formaPago] = await Promise.all([
      partes.alumnoId
        ? this.prisma.alumno.findUnique({ where: { id: partes.alumnoId } })
        : null,
      partes.planId
        ? this.prisma.plan.findUnique({ where: { id: partes.planId } })
        : null,
      partes.categoriaId
        ? this.prisma.categoriaLicencia.findUnique({
            where: { id: partes.categoriaId },
          })
        : null,
      partes.formaPagoId
        ? this.prisma.formaPago.findUnique({
            where: { id: partes.formaPagoId },
          })
        : null,
    ]);

    if (partes.alumnoId && (!alumno || alumno.academiaId !== academiaId)) {
      throw new BadRequestException('Alumno inválido para esta academia');
    }
    if (
      partes.planId &&
      (!plan || !plan.activo || plan.academiaId !== academiaId)
    ) {
      throw new BadRequestException('Plan inválido para esta academia');
    }
    if (
      partes.categoriaId &&
      (!categoria || !categoria.activo || categoria.academiaId !== academiaId)
    ) {
      throw new BadRequestException(
        'Categoría de licencia inválida para esta academia',
      );
    }
    if (
      partes.formaPagoId &&
      (!formaPago || !formaPago.activo || formaPago.academiaId !== academiaId)
    ) {
      throw new BadRequestException(
        'Forma de pago inválida para esta academia',
      );
    }
  }

  /** Agrega totalPagado/saldoPendiente (derivados de Pago, ver PagosService) a cada inscripción. */
  private async conSaldos(inscripciones: InscripcionConRelaciones[]) {
    if (inscripciones.length === 0) return [];

    const agregados = await this.prisma.pago.groupBy({
      by: ['inscripcionId'],
      where: {
        inscripcionId: { in: inscripciones.map((i) => i.id) },
        anulado: false,
      },
      _sum: { monto: true },
    });
    const pagadoPorInscripcion = new Map(
      agregados.map((a) => [a.inscripcionId, Number(a._sum.monto ?? 0)]),
    );

    return inscripciones.map((i) => {
      const totalPagado = pagadoPorInscripcion.get(i.id) ?? 0;
      return {
        ...i,
        plan: {
          ...i.plan,
          nombre: i.nombrePlan,
          horasViaPublica: i.horasViaPublica,
          horasCircuito: i.horasCircuito,
        },
        horasRealizadas: (i.clases ?? [])
          .filter((c) => c.estado === 'COMPLETADA')
          .reduce(
            (n, c) =>
              n + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
            0,
          ),
        horasDisponibles: Math.max(
          0,
          i.horasViaPublica +
            i.horasCircuito -
            (i.clases ?? [])
              .filter((c) => ['COMPLETADA', 'PROGRAMADA'].includes(c.estado))
              .reduce(
                (n, c) =>
                  n + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
                0,
              ),
        ),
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

    const plan = await this.prisma.plan.findUniqueOrThrow({
      where: { id: dto.planId },
    });
    const inscripcion = await this.prisma.inscripcion.create({
      data: {
        academiaId: dto.academiaId,
        alumnoId: dto.alumnoId,
        planId: dto.planId,
        nombrePlan: plan.nombre,
        horasViaPublica: plan.horasViaPublica,
        horasCircuito: plan.horasCircuito,
        categoriaId: dto.categoriaId,
        fechaInicio: new Date(dto.fechaInicio),
        monto: dto.monto,
        formaPagoId: dto.formaPagoId,
        notas: dto.notas,
      },
      include: INCLUDE_RELACIONES,
    });
    // Un alumno LIBRE (clases sueltas desde Horarios) que contrata un plan pasa a ser REGULAR;
    // conserva su historial de clases libres.
    await this.prisma.alumno.updateMany({
      where: { id: dto.alumnoId, tipo: 'LIBRE' },
      data: { tipo: 'REGULAR' },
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
    const inscripcion = await this.prisma.inscripcion.findUnique({
      where: { id },
      include: INCLUDE_RELACIONES,
    });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada');
    if (academiaId && inscripcion.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta inscripción');
    }
    return (await this.conSaldos([inscripcion]))[0];
  }

  async update(
    id: string,
    academiaId: string | null,
    dto: UpdateInscripcionDto,
  ) {
    const actual = await this.findOne(id, academiaId);

    if (dto.alumnoId || dto.planId || dto.categoriaId || dto.formaPagoId) {
      await this.validarPertenencia(actual.academiaId, {
        alumnoId: dto.alumnoId,
        planId: dto.planId,
        categoriaId: dto.categoriaId,
        formaPagoId: dto.formaPagoId,
      });
    }

    const inscripcion = await this.prisma.$transaction(async (tx) => {
      await bloquearInscripcion(tx, id);
      const vigente = await tx.inscripcion.findUniqueOrThrow({ where: { id } });
      if (dto.planId && dto.planId !== vigente.planId)
        throw new BadRequestException(
          'Para contratar otro plan crea una nueva inscripción',
        );
      if (
        dto.alumnoId &&
        dto.alumnoId !== vigente.alumnoId &&
        (await tx.clase.count({ where: { inscripcionId: id } }))
      )
        throw new BadRequestException(
          'No se puede cambiar el alumno con clases registradas',
        );
      if (
        dto.estado &&
        dto.estado !== 'ACTIVA' &&
        (await tx.clase.count({
          where: { inscripcionId: id, estado: 'PROGRAMADA' },
        }))
      )
        throw new BadRequestException(
          'Completa o cancela las clases programadas antes de cerrar la inscripción',
        );
      if (
        dto.alumnoId !== undefined &&
        dto.alumnoId !== vigente.alumnoId &&
        (await tx.pago.count({ where: { inscripcionId: id } }))
      ) {
        throw new BadRequestException(
          'No se puede cambiar el alumno de una inscripción con historial de pagos',
        );
      }
      if (dto.monto !== undefined) {
        const abonos = await tx.pago.aggregate({
          where: { inscripcionId: id, anulado: false },
          _sum: { monto: true },
        });
        if (new Prisma.Decimal(dto.monto).lessThan(abonos._sum.monto ?? 0)) {
          throw new BadRequestException(
            'El monto contratado no puede ser menor que el total pagado',
          );
        }
      }
      await tx.inscripcion.update({
        where: { id },
        data: {
          ...dto,
          activo: dto.estado ? dto.estado === 'ACTIVA' : undefined,
          fechaInicio: dto.fechaInicio ? new Date(dto.fechaInicio) : undefined,
        },
      });
      if (dto.monto !== undefined) await recalcularEstadoPago(tx, id);
      return tx.inscripcion.findUniqueOrThrow({
        where: { id },
        include: INCLUDE_RELACIONES,
      });
    });
    return (await this.conSaldos([inscripcion]))[0];
  }

  async remove(id: string, academiaId: string | null) {
    return this.update(id, academiaId, { estado: 'CANCELADA' });
  }
}
