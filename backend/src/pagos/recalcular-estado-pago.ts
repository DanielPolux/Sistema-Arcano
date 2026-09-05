import { EstadoPago, Prisma } from '@prisma/client';

/** Recalcula dentro de la transacción que cambia un pago o el monto contratado. */
export async function recalcularEstadoPago(
  tx: Prisma.TransactionClient,
  inscripcionId: string,
) {
  const inscripcion = await tx.inscripcion.findUniqueOrThrow({
    where: { id: inscripcionId },
  });
  const agregado = await tx.pago.aggregate({
    where: { inscripcionId, anulado: false },
    _sum: { monto: true },
  });
  const totalPagado = Number(agregado._sum.monto ?? 0);
  const monto = Number(inscripcion.monto);
  const estadoPago =
    totalPagado <= 0
      ? EstadoPago.PENDIENTE
      : totalPagado >= monto
        ? EstadoPago.PAGADO
        : EstadoPago.PARCIAL;
  const ultimoPago =
    totalPagado > 0
      ? await tx.pago.findFirst({
          where: { inscripcionId, anulado: false },
          orderBy: { fecha: 'desc' },
        })
      : null;
  await tx.inscripcion.update({
    where: { id: inscripcionId },
    data: { estadoPago, fechaPago: ultimoPago?.fecha ?? null },
  });
}
