import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EstadoPago, Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePagoDto } from './dto/create-pago.dto';

const INCLUDE_RELACIONES = {
  formaPago: { select: { id: true, nombre: true } },
  inscripcion: {
    select: {
      id: true,
      monto: true,
      alumno: { select: { id: true, nombre: true } },
      plan: { select: { id: true, nombre: true } },
    },
  },
} satisfies Prisma.PagoInclude;

// El cliente de una transacción de Prisma no es del mismo tipo que PrismaService, pero expone
// los mismos métodos de modelo — es lo que recibe el callback de $transaction().
type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

@Injectable()
export class PagosService {
  constructor(private prisma: PrismaService) {}

  /** Crea el pago y recalcula el estado de la inscripción en la misma transacción. */
  async registrar(academiaId: string, dto: CreatePagoDto) {
    return this.prisma.$transaction(async (tx) => {
      const inscripcion = await tx.inscripcion.findUnique({ where: { id: dto.inscripcionId } });
      if (!inscripcion || inscripcion.academiaId !== academiaId) {
        throw new BadRequestException('Inscripción inválida para esta academia');
      }
      const formaPago = await tx.formaPago.findUnique({ where: { id: dto.formaPagoId } });
      if (!formaPago || formaPago.academiaId !== academiaId) {
        throw new BadRequestException('Forma de pago inválida para esta academia');
      }

      const pago = await tx.pago.create({
        data: {
          academiaId,
          inscripcionId: dto.inscripcionId,
          formaPagoId: dto.formaPagoId,
          monto: dto.monto,
          fecha: dto.fecha ? new Date(dto.fecha) : undefined,
          notas: dto.notas,
        },
        include: INCLUDE_RELACIONES,
      });

      await this.recalcularEstadoPago(tx, dto.inscripcionId);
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

      const actualizado = await tx.pago.update({
        where: { id },
        data: { anulado: true },
        include: INCLUDE_RELACIONES,
      });
      await this.recalcularEstadoPago(tx, pago.inscripcionId);
      return actualizado;
    });
  }

  /** Historial de pagos, con filtros. Incluye los anulados (es un libro de auditoría). */
  findAll(
    academiaId: string | null,
    filtros?: { alumnoId?: string; inscripcionId?: string; formaPagoId?: string; desde?: Date; hasta?: Date },
  ) {
    return this.prisma.pago.findMany({
      where: {
        academiaId: academiaId ?? undefined,
        inscripcionId: filtros?.inscripcionId,
        formaPagoId: filtros?.formaPagoId,
        inscripcion: filtros?.alumnoId ? { alumnoId: filtros.alumnoId } : undefined,
        fecha: {
          gte: filtros?.desde,
          lte: filtros?.hasta,
        },
      },
      include: INCLUDE_RELACIONES,
      orderBy: { fecha: 'desc' },
    });
  }

  /** Resumen de una inscripción puntual: monto pactado, cuánto lleva pagado, y su historial. */
  async resumenPorInscripcion(inscripcionId: string, academiaId: string | null) {
    const inscripcion = await this.prisma.inscripcion.findUnique({ where: { id: inscripcionId } });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada');
    if (academiaId && inscripcion.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta inscripción');
    }

    const pagos = await this.prisma.pago.findMany({
      where: { inscripcionId },
      include: INCLUDE_RELACIONES,
      orderBy: { fecha: 'desc' },
    });

    const totalPagado = pagos.filter((p) => !p.anulado).reduce((acc, p) => acc + Number(p.monto), 0);

    return {
      montoContratado: Number(inscripcion.monto),
      totalPagado: Math.round(totalPagado * 100) / 100,
      saldoPendiente: Math.round((Number(inscripcion.monto) - totalPagado) * 100) / 100,
      estadoPago: inscripcion.estadoPago,
      pagos,
    };
  }

  /**
   * Único lugar que escribe Inscripcion.estadoPago/fechaPago — suma los Pago no anulados de la
   * inscripción contra su monto pactado. Se llama siempre dentro de la misma transacción que crea
   * o anula un pago, para que nunca queden desincronizados.
   */
  private async recalcularEstadoPago(tx: Tx, inscripcionId: string) {
    const inscripcion = await tx.inscripcion.findUniqueOrThrow({ where: { id: inscripcionId } });

    const agregado = await tx.pago.aggregate({
      where: { inscripcionId, anulado: false },
      _sum: { monto: true },
    });
    const totalPagado = Number(agregado._sum.monto ?? 0);
    const monto = Number(inscripcion.monto);

    const estadoPago = totalPagado <= 0 ? EstadoPago.PENDIENTE : totalPagado >= monto ? EstadoPago.PAGADO : EstadoPago.PARCIAL;

    const ultimoPago =
      totalPagado > 0
        ? await tx.pago.findFirst({ where: { inscripcionId, anulado: false }, orderBy: { fecha: 'desc' } })
        : null;

    await tx.inscripcion.update({
      where: { id: inscripcionId },
      data: { estadoPago, fechaPago: ultimoPago?.fecha ?? null },
    });
  }
}
