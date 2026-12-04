require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { ProgramacionService } = require('../dist/src/reportes/programacion.service');
const { programacionPdf } = require('../dist/src/reportes/programacion-pdf');
const { PagosService } = require('../dist/src/pagos/pagos.service');
const { comprobantePago } = require('../dist/src/pagos/comprobante-pago');
const p = new PrismaClient();
async function main() {
  const ids = [];
  const out = path.resolve(__dirname, '../../.build/programacion-qa');
  fs.mkdirSync(out, { recursive: true });
  try {
    for (let n=0;n<2;n++) ids.push((await p.academia.create({data:{nombre:`Academia de demostración ${n+1}`,direccion:'Av. Ejemplo 123',telefono:'900 000 000'}})).id);
    const academiaId = ids[0];
    const actor = {sub:'qa-programacion',email:'qa@example.com',nombre:'QA',rol:'ADMIN_ACADEMIA',academiaId};
    const alumno = await p.alumno.create({data:{academiaId,nombre:'Ángela Rodríguez Fernández',documentoId:'QA123456'}});
    const instructor = await p.instructor.create({data:{academiaId,nombre:'Jorge Ramírez'}});
    const instructor2 = await p.instructor.create({data:{academiaId,nombre:'Sixto Gonzales',activo:false}});
    await p.instructor.create({data:{academiaId,nombre:'María López'}});
    const vehiculo = await p.vehiculo.create({data:{academiaId,placa:'ABC-123'}});
    const plan = await p.plan.create({data:{academiaId,nombre:'Catálogo cambiado',precio:500,horasViaPublica:40,horasCircuito:0,serviciosIncluidos:[]}});
    const categoria = await p.categoriaLicencia.create({data:{academiaId,nombre:'A-I'}});
    const forma = await p.formaPago.create({data:{academiaId,nombre:'Efectivo'}});
    const inscribir = () => p.inscripcion.create({data:{academiaId,alumnoId:alumno.id,planId:plan.id,categoriaId:categoria.id,formaPagoId:forma.id,fechaInicio:new Date('2030-01-01'),monto:500,nombrePlan:'Plan de 10 horas',horasViaPublica:10,horasCircuito:0}});
    const anterior = await inscribir(), nueva = await inscribir();
    const clase = (fecha, estado, inscripcionId, instructorId=instructor.id) => p.clase.create({data:{academiaId,alumnoId:alumno.id,instructorId,vehiculoId:vehiculo.id,inscripcionId,estado,horaInicio:new Date(fecha),horaFin:new Date(new Date(fecha).getTime()+7200000)}});
    await clase('2030-01-02T05:00:00-05:00','COMPLETADA',anterior.id);
    await clase('2030-01-03T05:00:00-05:00','CANCELADA',anterior.id);
    await clase('2030-01-04T05:00:00-05:00','NO_ASISTIO',anterior.id);
    await clase('2030-01-05T05:00:00-05:00','PROGRAMADA',anterior.id);
    const c1 = await clase('2030-01-06T05:00:00-05:00','PROGRAMADA',anterior.id);
    const c2 = await clase('2030-01-06T20:00:00-05:00','PROGRAMADA',nueva.id,instructor2.id);
    await clase('2030-01-06T09:00:00-05:00','CANCELADA',anterior.id);
    await clase('2030-01-07T05:00:00-05:00','PROGRAMADA',nueva.id);
    const service = new ProgramacionService(p);
    const dato = await service.generar(actor, '2030-01-06', ids[1]);
    assert.equal(dato.academia,'Academia de demostración 1');
    assert.equal(dato.clases.length,2);
    assert.equal(dato.clases.find(c=>c.id===c1.id).numero,3);
    assert.equal(dato.clases.find(c=>c.id===c1.id).total,5);
    assert.equal(dato.clases.find(c=>c.id===c2.id).numero,1);
    assert.equal(dato.clases.find(c=>c.id===c2.id).fin,'22:00');
    assert.equal(dato.instructores.length,3);
    const individual = service.obtener(actor,dato.id,instructor.id);
    assert.equal(individual.clases.length,1);assert.equal(individual.instructores.length,1);
    assert.throws(()=>service.obtener({...actor,sub:'otro'},dato.id));
    assert.throws(()=>service.obtener({...actor,academiaId:ids[1]},dato.id));
    assert.throws(()=>service.obtener(actor,dato.id,'instructor-ajeno'));
    await assert.rejects(service.generar({...actor,rol:'INSTRUCTOR'},'2030-01-06'));
    await assert.rejects(service.generar({...actor,rol:'SUPER_ADMIN',academiaId:null},'2030-01-06'));
    await assert.rejects(service.generar(actor,'2030-02-30'));
    await p.clase.update({where:{id:c1.id},data:{estado:'CANCELADA'}});
    assert.equal(service.obtener(actor,dato.id).clases.length,2); // El PDF conserva la vista previa.
    const vacio = await service.generar(actor,'2030-02-01'); assert.equal(vacio.clases.length,0);
    for (const [nombre,d] of [['general',dato],['individual',individual],['vacio',vacio]]) fs.writeFileSync(path.join(out,`${nombre}.pdf`),await programacionPdf(d));
    // Jornada ocupada y textos extensos para revisión de paginación.
    const lleno = {...dato,clases:[]};
    for(const i of dato.instructores) for(const h of [5,7,9,11,14,16,18,20]) lleno.clases.push({...dato.clases[0],instructorId:i.id,inicio:String(h).padStart(2,'0')+':00',fin:String(h+2).padStart(2,'0')+':00'});
    fs.writeFileSync(path.join(out,'jornada-completa.pdf'),await programacionPdf(lleno));
    const pagoService = new PagosService(p);
    const pago = await pagoService.registrar(academiaId,{academiaId,inscripcionId:nueva.id,formaPagoId:forma.id,monto:125.50,fecha:'2030-01-06',notas:'Abono a cuenta del plan.'});
    await assert.rejects(pagoService.obtenerComprobante(pago.id,ids[1]));
    const comprobante = await pagoService.obtenerComprobante(pago.id,academiaId);
    assert.equal(comprobante.inscripcion.nombrePlan,'Plan de 10 horas');
    fs.writeFileSync(path.join(out,'pago.pdf'),await comprobantePago(comprobante));
    await pagoService.anular(pago.id,academiaId);
    const anulado = await pagoService.obtenerComprobante(pago.id,academiaId);assert.equal(anulado.anulado,true);
    fs.writeFileSync(path.join(out,'pago-anulado.pdf'),await comprobantePago(anulado));
    fs.writeFileSync(path.join(out,'pago-largo.pdf'),await comprobantePago({...comprobante,notas:'Prueba de texto largo y conservación del contenido. '.repeat(200)+'FIN DE NOTAS'}));
    fs.writeFileSync(path.join(out,'datos.json'),JSON.stringify(dato,null,2));
    console.log('OK: numeración por inscripción, renovación, exclusión de canceladas/ausencias, 05:00 y 22:00 Perú, aislamiento, snapshot, PDF general/individual/vacío, comprobante y anulación.');
    console.log('Archivos QA: '+out);
  } finally {
    if(ids.length) await p.$transaction(async tx => {
      for(const modelo of ['clase','pago','inscripcion','vehiculo','instructor','alumno','plan','categoriaLicencia','formaPago']) await tx[modelo].deleteMany({where:{academiaId:{in:ids}}});
      await tx.academia.deleteMany({where:{id:{in:ids}}});
    });
    await p.$disconnect();
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
