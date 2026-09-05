import { Prisma } from '@prisma/client';
import { CreateEvaluacionDto } from './dto/create-evaluacion.dto';
import type { JwtPayload } from '../common/jwt-payload.interface';

/** El llamador bloquea la clase y valida permisos; auditoría y evaluación comparten transacción. */
export async function guardarEvaluacion(
  tx: Prisma.TransactionClient,
  dto: CreateEvaluacionDto,
  autor?: JwtPayload,
) {
  const anterior = await tx.evaluacion.findUnique({
    where: { claseId: dto.claseId },
  });
  const { claseId, ...datos } = dto;
  const posterior = await tx.evaluacion.upsert({
    where: { claseId },
    create: { claseId, ...datos },
    update: datos,
  });
  const valores = (e: typeof posterior) => ({
    nivel: e.nivel,
    observaciones: e.observaciones,
    logros: e.logros,
    porMejorar: e.porMejorar,
    proximaClase: e.proximaClase,
  });
  const antes = anterior ? valores(anterior) : null;
  const despues = valores(posterior);
  if (JSON.stringify(antes) !== JSON.stringify(despues))
    await tx.revisionEvaluacion.create({
      data: {
        evaluacionId: posterior.id,
        autorId: autor?.sub,
        autorNombre: autor?.nombre ?? 'Sistema',
        anterior: antes ?? Prisma.DbNull,
        posterior: despues,
      },
    });
  return posterior;
}
