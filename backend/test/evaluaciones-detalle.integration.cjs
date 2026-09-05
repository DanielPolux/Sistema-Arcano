require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const {
  EvaluacionesService,
} = require('../dist/src/evaluaciones/evaluaciones.service');
const p = new PrismaClient();
async function main() {
  const academia = await p.academia.create({
    data: { nombre: 'QA evaluaciones ' + Date.now() },
  });
  const academiaId = academia.id;
  try {
    const alumno = await p.alumno.create({
      data: { academiaId, nombre: 'Alumno QA', documentoId: 'QA998877' },
    });
    const instructor = await p.instructor.create({
      data: { academiaId, nombre: 'Instructor QA' },
    });
    const crearClase = (horaInicio) =>
      p.clase.create({
        data: {
          academiaId,
          alumnoId: alumno.id,
          instructorId: instructor.id,
          horaInicio: new Date(horaInicio),
          horaFin: new Date(new Date(horaInicio).getTime() + 7200000),
          estado: 'COMPLETADA',
        },
      });
    const anterior = await crearClase('2030-01-01T04:30:00Z');
    const actual = await crearClase('2030-01-01T05:30:00Z');
    for (const clase of [anterior, actual])
      await p.evaluacion.create({
        data: {
          claseId: clase.id,
          nivel: 'INICIO',
          observaciones: 'Texto histórico intacto',
        },
      });
    const service = new EvaluacionesService(p);
    const autor = {
      sub: 'qa-autor',
      nombre: 'Administrador QA',
      rol: 'ADMIN_ACADEMIA',
      academiaId,
      email: 'qa@example.com',
    };
    const dto = {
      claseId: actual.id,
      nivel: 'DOMINADO',
      logros: 'Estaciona correctamente',
      porMejorar: 'Anticipar señales',
      proximaClase: 'Practicar circulación',
    };
    const actualizado = await service.upsert(academiaId, dto, undefined, autor);
    assert.equal(actualizado.observaciones, 'Texto histórico intacto');
    assert.equal(actualizado.revisiones.length, 1);
    assert.equal(actualizado.revisiones[0].autorId, autor.sub);
    assert.equal(actualizado.revisiones[0].anterior.nivel, 'INICIO');
    assert.equal(actualizado.revisiones[0].posterior.logros, dto.logros);
    await service.upsert(academiaId, dto, undefined, autor);
    assert.equal(
      await p.revisionEvaluacion.count({
        where: { evaluacionId: actualizado.id },
      }),
      1,
    );
    const filtrados = await service.findAll(
      academiaId,
      {
        desde: '2030-01-01',
        hasta: '2030-01-01',
        nivel: 'DOMINADO',
        instructorId: instructor.id,
        busqueda: 'QA998877',
      },
      autor,
    );
    assert.deepEqual(
      filtrados.map((e) => e.clase.id),
      [actual.id],
    );
    assert.equal(filtrados[0].puedeEditar, true);
    assert.equal(
      (await service.findAll(academiaId, { inscripcionId: 'otra-inscripcion' }))
        .length,
      0,
    );
    await assert.rejects(
      service.findAll(academiaId, { desde: '2030-01-02', hasta: '2030-01-01' }),
      /fecha/,
    );
    await assert.rejects(
      service.upsert(academiaId, dto, 'otro-instructor', autor),
      /propias clases/,
    );
    await assert.rejects(
      service.upsert('otra-academia', dto, undefined, autor),
      /acceso/,
    );
    const prismaFalla = {
      $transaction: (fn) =>
        p.$transaction((tx) =>
          fn(
            new Proxy(tx, {
              get(target, key) {
                if (key === 'revisionEvaluacion')
                  return {
                    create: async () => {
                      throw new Error('Fallo auditoría QA');
                    },
                  };
                return target[key];
              },
            }),
          ),
        ),
    };
    await assert.rejects(
      new EvaluacionesService(prismaFalla).upsert(
        academiaId,
        { ...dto, nivel: 'EN_PROGRESO' },
        undefined,
        autor,
      ),
      /Fallo auditoría QA/,
    );
    assert.equal(
      (await p.evaluacion.findUniqueOrThrow({ where: { id: actualizado.id } }))
        .nivel,
      'DOMINADO',
    );
    console.log(
      'OK: campos detallados, conservación de observaciones, auditoría antes/después, filtros y fechas de Lima, permisos y rollback.',
    );
  } finally {
    await p.$transaction(async (tx) => {
      await tx.evaluacion.deleteMany({ where: { clase: { academiaId } } });
      await tx.clase.deleteMany({ where: { academiaId } });
      await tx.instructor.deleteMany({ where: { academiaId } });
      await tx.alumno.deleteMany({ where: { academiaId } });
      await tx.academia.delete({ where: { id: academiaId } });
    });
  }
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => p.$disconnect());
