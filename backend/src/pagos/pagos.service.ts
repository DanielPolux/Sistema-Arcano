import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recalcularEstadoPago } from './recalcular-estado-pago';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePagoDto } from './dto/create-pago.dto';
import { bloquearInscripcion } from './bloquear-inscripcion';
import { fechaPago } from './fecha-pago';

const INCLUDE_RELACIONES = {
  formaPago: { select: { id: true, nombre: true } },
  inscripcion: {
    select: {
      id: true,
      monto: true,
      nombrePlan: true,
      alumno: { select: { id: true, nombre: true } },
      plan: { select: { id: true, nombre: true } },
    },
  },
} satisfies Prisma.PagoInclude;

@Injectable()
export class PagosService {
  constructor(private prisma: PrismaService) {}

  async obtenerComprobante(id: string, academiaId: string | null) {
    const pago = await this.prisma.pago.findFirst({
      where: { id, ...(academiaId ? { academiaId } : {}) },
      include: {
        academia: { select: { nombre: true, direccion: true, telefono: true } },
        formaPago: { select: { nombre: true } },
        inscripcion: {
          select: {
            nombrePlan: true,
            alumno: { select: { nombre: true, documentoId: true } },
          },
        },
      },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    return pago;
  }

  /** Crea el pago y recalcula el estado de la inscripción en la misma transacción. */
  async registrar(academiaId: string, dto: CreatePagoDto) {
    return this.prisma.$transaction(async (tx) => {
      await bloquearInscripcion(tx, dto.inscripcionId);
      const inscripcion = await tx.inscripcion.findUnique({
        where: { id: dto.inscripcionId },
      });
      if (!inscripcion || inscripcion.academiaId !== academiaId) {
        throw new BadRequestException(
          'Inscripción inválida para esta academia',
        );
      }
      const formaPago = await tx.formaPago.findUnique({
        where: { id: dto.formaPagoId },
      });
      if (
        !formaPago ||
        !formaPago.activo ||
        formaPago.academiaId !== academiaId
      ) {
        throw new BadRequestException(
          'Forma de pago inválida para esta academia',
        );
      }

      const abonos = await tx.pago.aggregate({
        where: { inscripcionId: dto.inscripcionId, anulado: false },
        _sum: { monto: true },
      });
      const saldo = new Prisma.Decimal(inscripcion.monto).minus(
        abonos._sum.monto ?? 0,
      );
      if (
        !Number.isFinite(dto.monto) ||
        dto.monto <= 0 ||
        new Prisma.Decimal(dto.monto).decimalPlaces() > 2
      ) {
        throw new BadRequestException(
          'El monto debe ser positivo y tener como máximo dos decimales',
        );
      }
      if (saldo.lessThan(dto.monto))
        throw new BadRequestException(
          `El monto supera el saldo pendiente de S/ ${saldo.toFixed(2)}`,
        );
      const pago = await tx.pago.create({
        data: {
          academiaId,
          inscripcionId: dto.inscripcionId,
          formaPagoId: dto.formaPagoId,
          monto: dto.monto,
          fecha: fechaPago(dto.fecha),
          notas: dto.notas,
        },
        include: INCLUDE_RELACIONES,
      });

      await recalcularEstadoPago(tx, dto.inscripcionId);
      return pago;
    });
  }

  /** Anula un pago (no lo borra — queda en el historial) y recalcula la inscripción. */
  async anular(id: string, academiaId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const pago = await tx.pago.findUnique({ where: { id } });
      if (!pago) throw new NotFoundException('Pago no encontrado');
      if (academiaId && pago.academiaId !== academiaId) {
        throw new ForbiddenException('No tienes acceso a este pago');
      }
      await bloquearInscripcion(tx, pago.inscripcionId);

      const actualizado = await tx.pago.update({
        where: { id },
        data: { anulado: true },
        include: INCLUDE_RELACIONES,
      });
      await recalcularEstadoPago(tx, pago.inscripcionId);
      return actualizado;
    });
  }

  /** Historial de pagos, con filtros. Incluye los anulados (es un libro de auditoría). */
  findAll(
    academiaId: string | null,
    filtros?: {
      alumnoId?: string;
      inscripcionId?: string;
      formaPagoId?: string;
      desde?: Date;
      hasta?: Date;
    },
  ) {
    return this.prisma.pago.findMany({
      where: {
        academiaId: academiaId ?? undefined,
        inscripcionId: filtros?.inscripcionId,
        formaPagoId: filtros?.formaPagoId,
        inscripcion: filtros?.alumnoId
          ? { alumnoId: filtros.alumnoId }
          : undefined,
        fecha: {
          gte: filtros?.desde,
          lt: filtros?.hasta
            ? new Date(filtros.hasta.getTime() + 86400000)
            : undefined,
        },
      },
      include: INCLUDE_RELACIONES,
      orderBy: { fecha: 'desc' },
    });
  }

  /** Resumen de una inscripción puntual: monto pactado, cuánto lleva pagado, y su historial. */
  async resumenPorInscripcion(
    inscripcionId: string,
    academiaId: string | null,
  ) {
    const inscripcion = await this.prisma.inscripcion.findUnique({
      where: { id: inscripcionId },
    });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada');
    if (academiaId && inscripcion.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta inscripción');
    }

    const pagos = await this.prisma.pago.findMany({
      where: { inscripcionId },
      include: INCLUDE_RELACIONES,
      orderBy: { fecha: 'desc' },
    });

    const totalPagado = pagos
      .filter((p) => !p.anulado)
      .reduce((acc, p) => acc + Number(p.monto), 0);

    return {
      montoContratado: Number(inscripcion.monto),
      totalPagado: Math.round(totalPagado * 100) / 100,
      saldoPendiente:
        Math.round((Number(inscripcion.monto) - totalPagado) * 100) / 100,
      estadoPago: inscripcion.estadoPago,
      pagos,
    };
  }
}
