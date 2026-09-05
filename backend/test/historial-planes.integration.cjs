// Ejecutar después de npm run build. Crea y elimina únicamente su academia de prueba.
require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const {
  InscripcionesService,
} = require('../dist/src/inscripciones/inscripciones.service');
const { HorariosService } = require('../dist/src/horarios/horarios.service');
const { PagosService } = require('../dist/src/pagos/pagos.service');
const {
  EvaluacionesService,
} = require('../dist/src/evaluaciones/evaluaciones.service');
const { AlumnosService } = require('../dist/src/alumnos/alumnos.service');
const p = new PrismaClient();
async function main() {
  const academia = await p.academia.create({
    data: { nombre: 'QA historial ' + Date.now() },
  });
  const academiaId = academia.id;
  try {
    const alumno = await p.alumno.create({
      data: {
        academiaId,
        nombre: 'Alumno Renovacion QA',
        documentoId: 'QA987654',
      },
    });
    const instructor = await p.instructor.create({
      data: { academiaId, nombre: 'Instructor QA' },
    });
    const plan = await p.plan.create({
      data: {
        academiaId,
        nombre: 'Plan original',
        horasViaPublica: 2,
        horasCircuito: 0,
        precio: 100,
        serviciosIncluidos: [],
      },
    });
    const categoria = await p.categoriaLicencia.create({
      data: { academiaId, nombre: 'QA' },
    });
    const forma = await p.formaPago.create({
      data: { academiaId, nombre: 'QA' },
    });
    const inscripciones = new InscripcionesService(p),
      horarios = new HorariosService(p),
      pagos = new PagosService(p),
      evaluaciones = new EvaluacionesService(p),
      alumnos = new AlumnosService(p);
    const dto = {
      academiaId,
      alumnoId: alumno.id,
      planId: plan.id,
      categoriaId: categoria.id,
      formaPagoId: forma.id,
      fechaInicio: '2030-01-01',
      monto: 100,
    };
    const anterior = await inscripciones.create(dto);
    const claseDto = {
      academiaId,
      alumnoId: alumno.id,
      instructorId: instructor.id,
      inscripcionId: anterior.id,
      horaInicio: '2030-01-07T09:00:00-05:00',
      horaFin: '2030-01-07T11:00:00-05:00',
    };
    const clase = await horarios.create(claseDto);
    await assert.rejects(
      inscripciones.update(anterior.id, academiaId, { estado: 'FINALIZADA' }),
      /programadas/,
    );
    await pagos.registrar(academiaId, {
      inscripcionId: anterior.id,
      formaPagoId: forma.id,
      monto: 50,
      fecha: '2030-01-01',
    });
    await horarios.update(clase.id, academiaId, {
      estado: 'COMPLETADA',
      evaluacion: { nivel: 'DOMINADO', observaciones: 'Historial intacto' },
    });
    assert.equal(
      (await inscripciones.findOne(anterior.id, academiaId)).estado,
      'FINALIZADA',
    );
    await p.plan.update({
      where: { id: plan.id },
      data: { nombre: 'Refuerzo', horasViaPublica: 4 },
    });
    const nueva = await inscripciones.create(dto);
    assert.equal(nueva.horasRealizadas, 0);
    assert.equal(nueva.horasDisponibles, 4);
    assert.equal(nueva.totalPagado, 0);
    const historial = await inscripciones.findOne(anterior.id, academiaId);
    assert.equal(historial.nombrePlan, 'Plan original');
    assert.equal(historial.horasViaPublica, 2);
    assert.equal(historial.saldoPendiente, 50);
    const resumen = await alumnos.findOne(alumno.id, academiaId);
    assert.equal(resumen.horasDisponibles, 4);
    assert.equal(resumen.horasRealizadas, 0);
    for (const busqueda of ['renovacion', 'QA987654']) {
      const resultados = await evaluaciones.findAll(academiaId, { busqueda });
      assert.equal(resultados.length, 1);
      assert.equal(resultados[0].clase.inscripcionId, anterior.id);
    }
    assert.equal(
      (await evaluaciones.findAll('otra-academia', { busqueda: 'QA987654' }))
        .length,
      0,
    );
    assert.equal(
      (await evaluaciones.findAll(academiaId, { busqueda: 'sin-coincidencia' }))
        .length,
      0,
    );
    // Tres reservas concurrentes de 2h: solo caben dos en un plan de 4h.
    const reservas = await Promise.allSettled(
      [8, 9, 10].map((d) =>
        horarios.create({
          ...claseDto,
          inscripcionId: nueva.id,
          horaInicio: `2030-01-${String(d).padStart(2, '0')}T09:00:00-05:00`,
          horaFin: `2030-01-${String(d).padStart(2, '0')}T11:00:00-05:00`,
        }),
      ),
    );
    assert.equal(reservas.filter((r) => r.status === 'fulfilled').length, 2);
    const reservada = reservas.find((r) => r.status === 'fulfilled').value;
    await assert.rejects(
      horarios.update(reservada.id, academiaId, {
        estado: 'COMPLETADA',
        evaluacion: { nivel: 'INVALIDO' },
      }),
    );
    assert.equal(
      (await p.clase.findUniqueOrThrow({ where: { id: reservada.id } })).estado,
      'PROGRAMADA',
    );
    await pagos.registrar(academiaId, {
      inscripcionId: anterior.id,
      formaPagoId: forma.id,
      monto: 50,
    });
    assert.equal(
      (await inscripciones.findOne(anterior.id, academiaId)).estadoPago,
      'PAGADO',
    );
    assert.equal(
      (await inscripciones.findOne(nueva.id, academiaId)).totalPagado,
      0,
    );
    console.log(
      'OK: renovación, historial, cierre automático, deuda anterior, búsqueda por nombre/DNI, aislamiento, concurrencia y rollback.',
    );
  } finally {
    await p.$transaction(async (tx) => {
      await tx.evaluacion.deleteMany({ where: { clase: { academiaId } } });
      await tx.clase.deleteMany({ where: { academiaId } });
      await tx.pago.deleteMany({ where: { academiaId } });
      await tx.inscripcion.deleteMany({ where: { academiaId } });
      await tx.alumno.deleteMany({ where: { academiaId } });
      await tx.instructor.deleteMany({ where: { academiaId } });
      await tx.plan.deleteMany({ where: { academiaId } });
      await tx.categoriaLicencia.deleteMany({ where: { academiaId } });
      await tx.formaPago.deleteMany({ where: { academiaId } });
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
