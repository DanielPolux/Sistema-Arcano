import { BadRequestException } from '@nestjs/common';
import { EstadoClase, Prisma, TipoAlumno } from '@prisma/client';

/**
 * Alumnos LIBRE: personas que piden 1-2 clases sueltas, sin inscripción ni cobro. Se registran
 * desde Horarios con solo nombre + celular; el celular es la clave para reconocerlos cuando
 * vuelven (no hay DNI obligatorio). Cada pedido es una SolicitudLibre con N clases: mientras le
 * queden pendientes, las siguientes clases se descuentan de la misma; cuando se agotan, un pedido
 * nuevo abre otra solicitud para el mismo alumno.
 */

type Db = Prisma.TransactionClient;

/** Solo dígitos — "987 654 321", "987-654-321" y "+51987654321" no deben crear tres alumnos. */
export function normalizarTelefono(telefono: string): string {
  const digitos = telefono.replace(/\D/g, '');
  // Prefijo de país de Perú: se ignora para que "+51 987..." y "987..." coincidan.
  return digitos.length === 11 && digitos.startsWith('51')
    ? digitos.slice(2)
    : digitos;
}

/**
 * El alumno LIBRE de esta academia con ese celular, o null. Se compara normalizado en memoria (y
 * no con un `where telefono =` directo) porque el teléfono se puede haber editado a mano desde
 * Alumnos con espacios o guiones; los alumnos libres de una academia son pocos.
 */
export async function buscarAlumnoLibre(
  db: Db,
  academiaId: string,
  telefono: string,
) {
  const buscado = normalizarTelefono(telefono);
  if (!buscado) return null;
  const candidatos = await db.alumno.findMany({
    where: { academiaId, tipo: TipoAlumno.LIBRE, telefono: { not: null } },
    select: { id: true, nombre: true, telefono: true },
    orderBy: { createdAt: 'asc' },
  });
  return (
    candidatos.find((a) => normalizarTelefono(a.telefono!) === buscado) ?? null
  );
}

const ESTADOS_QUE_OCUPAN_CUPO = [
  EstadoClase.PROGRAMADA,
  EstadoClase.COMPLETADA,
];

/** Clases que ya consumen cupo de la solicitud (las canceladas / no asistió no cuentan). */
async function clasesUsadas(
  db: Db,
  solicitudLibreId: string,
  excluirClaseId?: string,
) {
  return db.clase.count({
    where: {
      solicitudLibreId,
      estado: { in: ESTADOS_QUE_OCUPAN_CUPO },
      id: excluirClaseId ? { not: excluirClaseId } : undefined,
    },
  });
}

/**
 * La solicitud más reciente del alumno que todavía tiene clases por agendar, con su conteo — o
 * null si no tiene ninguna abierta (nunca pidió, o ya agendó todas las que pidió).
 */
export async function solicitudAbierta(db: Db, alumnoId: string) {
  const solicitudes = await db.solicitudLibre.findMany({
    where: { alumnoId },
    orderBy: { createdAt: 'desc' },
  });
  for (const s of solicitudes) {
    const usadas = await clasesUsadas(db, s.id);
    if (usadas < s.clasesSolicitadas)
      return {
        id: s.id,
        clasesSolicitadas: s.clasesSolicitadas,
        clasesUsadas: usadas,
        pendientes: s.clasesSolicitadas - usadas,
      };
  }
  return null;
}

async function bloquearSolicitud(db: Db, id: string) {
  await db.$queryRaw`SELECT id FROM solicitudes_libres WHERE id = ${id} FOR UPDATE`;
}

/**
 * Verifica que la solicitud tenga cupo para una clase más (excluyendo `excluirClaseId`, la propia
 * clase al editarla). Bloquea la fila para que dos altas simultáneas no se pasen del cupo — mismo
 * criterio que bloquearInscripcion para las horas de un plan.
 */
export async function validarCupoSolicitud(
  db: Db,
  solicitudLibreId: string,
  excluirClaseId?: string,
) {
  await bloquearSolicitud(db, solicitudLibreId);
  const solicitud = await db.solicitudLibre.findUniqueOrThrow({
    where: { id: solicitudLibreId },
  });
  const usadas = await clasesUsadas(db, solicitudLibreId, excluirClaseId);
  if (usadas >= solicitud.clasesSolicitadas)
    throw new BadRequestException(
      `El alumno libre ya tiene agendadas las ${solicitud.clasesSolicitadas} clase(s) que pidió`,
    );
}

/**
 * Resuelve, dentro de la transacción que crea la clase, a qué alumno y solicitud se asigna:
 * reutiliza al alumno libre si el celular ya existe (y su solicitud abierta, si tiene una), si no
 * lo crea; si no hay solicitud abierta, abre una nueva con `clasesSolicitadas`.
 */
export async function solicitudParaClase(
  db: Db,
  datos: {
    academiaId: string;
    nombre: string;
    telefono: string;
    clasesSolicitadas: number;
  },
): Promise<{ alumnoId: string; solicitudLibreId: string }> {
  const nombre = datos.nombre.trim();
  const telefono = normalizarTelefono(datos.telefono);
  if (!nombre)
    throw new BadRequestException('El nombre del alumno libre es obligatorio');
  if (telefono.length < 6)
    throw new BadRequestException('El celular del alumno libre no es válido');

  const existente = await buscarAlumnoLibre(db, datos.academiaId, telefono);
  const alumnoId =
    existente?.id ??
    (
      await db.alumno.create({
        data: {
          academiaId: datos.academiaId,
          nombre,
          telefono,
          tipo: TipoAlumno.LIBRE,
        },
      })
    ).id;

  const abierta = existente ? await solicitudAbierta(db, alumnoId) : null;
  const solicitudLibreId =
    abierta?.id ??
    (
      await db.solicitudLibre.create({
        data: {
          academiaId: datos.academiaId,
          alumnoId,
          clasesSolicitadas: datos.clasesSolicitadas,
        },
      })
    ).id;

  await validarCupoSolicitud(db, solicitudLibreId);
  return { alumnoId, solicitudLibreId };
}
