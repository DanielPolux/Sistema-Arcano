import { Prisma } from '@prisma/client';

/** Serializa los cambios de saldo e identidad de una inscripción. */
export async function bloquearInscripcion(
  tx: Prisma.TransactionClient,
  id: string,
) {
  await tx.$queryRaw`SELECT id FROM inscripciones WHERE id = ${id} FOR UPDATE`;
}
