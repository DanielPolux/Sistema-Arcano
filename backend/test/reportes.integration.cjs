require('dotenv').config({quiet:true});
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const ExcelJS=require('exceljs');
const {PrismaClient}=require('@prisma/client');
const {GeneradorReportesService}=require('../dist/src/reportes/generador-reportes.service');
const {ReportesService}=require('../dist/src/reportes/reportes.service');
const {reporteExcel,reportePdf}=require('../dist/src/reportes/exportar-reporte');
const p=new PrismaClient();
async function main(){
  const academias=await Promise.all([1,2].map(n=>p.academia.create({data:{nombre:`QA reportes ${Date.now()} ${n}`}})));
  const academiaId=academias[0].id;
  const actor={sub:'qa-admin-reportes',rol:'ADMIN_ACADEMIA',nombre:'Administrador QA',email:'qa@example.com',academiaId};
  try {
    const alumno=await p.alumno.create({data:{academiaId,nombre:'=SUM(1,2)',documentoId:'QA876543'}});
    const otroAlumno=await p.alumno.create({data:{academiaId:academias[1].id,nombre:'Otra academia'}});
    const instructor=await p.instructor.create({data:{academiaId,nombre:'Instructor histórico',activo:false}});
    const vehiculo=await p.vehiculo.create({data:{academiaId,placa:'QA-001',activo:false}});
    const plan=await p.plan.create({data:{academiaId,nombre:'Catálogo modificado',horasViaPublica:100,horasCircuito:20,precio:500,serviciosIncluidos:[]}});
    const categoria=await p.categoriaLicencia.create({data:{academiaId,nombre:'QA'}});
    const forma=await p.formaPago.create({data:{academiaId,nombre:'Efectivo QA'}});
    const crearInscripcion=(estado,monto)=>p.inscripcion.create({data:{academiaId,alumnoId:alumno.id,planId:plan.id,categoriaId:categoria.id,formaPagoId:forma.id,estado,activo:estado==='ACTIVA',monto,fechaInicio:new Date('2030-01-01'),nombrePlan:'Plan histórico',horasViaPublica:4,horasCircuito:0}});
    const finalizada=await crearInscripcion('FINALIZADA',100),activa=await crearInscripcion('ACTIVA',200),cancelada=await crearInscripcion('CANCELADA',50);
    await p.pago.createMany({data:[{academiaId,inscripcionId:finalizada.id,formaPagoId:forma.id,monto:40,fecha:new Date('2030-01-31')},{academiaId,inscripcionId:finalizada.id,formaPagoId:forma.id,monto:60,fecha:new Date('2030-01-15'),anulado:true},{academiaId,inscripcionId:activa.id,formaPagoId:forma.id,monto:25,fecha:new Date('2030-02-01')}]});
    const crearClase=(horaInicio,estado='COMPLETADA')=>p.clase.create({data:{academiaId,alumnoId:alumno.id,instructorId:instructor.id,vehiculoId:vehiculo.id,inscripcionId:activa.id,estado,horaInicio:new Date(horaInicio),horaFin:new Date(new Date(horaInicio).getTime()+7200000)}});
    const clase=await crearClase('2030-02-01T04:30:00Z'); // 31 enero 23:30 Perú: debe incluirse.
    await crearClase('2030-02-01T05:00:00Z'); // 1 febrero: excluida.
    await crearClase('2030-01-12T14:00:00Z','CANCELADA');
    await p.evaluacion.create({data:{claseId:clase.id,nivel:'EN_PROGRESO',logros:'Control del vehículo y señalización',porMejorar:'Anticipación',proximaClase:'Estacionamiento',observaciones:'Observación histórica'}});
    const service=new GeneradorReportesService(p),reportes={};
    const base={desde:'2030-01-01',hasta:'2030-01-31'};
    for(const tipo of ['cobros','saldos','planes','asistencia','progreso','instructores','vehiculos']) reportes[tipo]=await service.generar({...base,tipo,academiaId:academias[1].id},actor);
    assert.equal(reportes.cobros.academia,academias[0].nombre); // query ajena ignorada para admin.
    assert.equal(reportes.cobros.filas.length,2);assert.equal(reportes.cobros.totales[0].valor,40);assert.equal(reportes.cobros.totales[1].valor,60);
    assert.equal(reportes.saldos.filas.length,3);assert.equal(reportes.saldos.totales[1].valor,285); // 60+175+50: saldo actual, incluye pago de febrero.
    assert.equal(reportes.planes.filas[0].contratadas,4);assert.equal(reportes.planes.filas[0].plan,'Plan histórico');
    assert.equal(reportes.asistencia.filas.length,2);assert.equal(reportes.progreso.filas.length,1);
    assert.equal(reportes.instructores.filas[0].estado,'Inactivo');assert.equal(reportes.instructores.filas[0].horas,2);
    assert.equal(reportes.vehiculos.filas[0].horas,2);
    const otroActor={...actor,sub:'otro-admin',academiaId:academias[1].id};
    assert.throws(()=>service.obtener(reportes.cobros.id,otroActor),/acceso/);
    await assert.rejects(service.generar({...base,tipo:'cobros'}, {...actor,rol:'INSTRUCTOR'}),/acceso/);
    await assert.rejects(service.generar({...base,tipo:'progreso',desde:'2030-02-30'},actor));
    await assert.rejects(service.generar({...base,tipo:'progreso',hasta:'2029-01-01'},actor));
    const vacio=await service.generar({...base,tipo:'cobros',busqueda:'sin-coincidencias'},actor);assert.equal(vacio.filas.length,0);
    const consolidado=await service.generar({...base,tipo:'cobros'}, {...actor,rol:'SUPER_ADMIN',academiaId:null});assert.equal(consolidado.academia,'Todas las academias');
    await p.pago.create({data:{academiaId,inscripcionId:cancelada.id,formaPagoId:forma.id,monto:10,fecha:new Date('2030-01-10')}});
    assert.equal(service.obtener(reportes.cobros.id,actor).totales[0].valor,40); // exportar conserva la vista previa.
    const excel=await reporteExcel(reportes.cobros);const libro=new ExcelJS.Workbook();await libro.xlsx.load(excel);
    assert.equal(libro.getWorksheet('Datos').getCell('C2').value,'=SUM(1,2)');assert.equal(libro.getWorksheet('Datos').getCell('C2').type,ExcelJS.ValueType.String);
    assert.equal(libro.getWorksheet('Datos').rowCount,3);
    const out=path.join(os.tmpdir(),'arcano-reportes-qa');fs.mkdirSync(out,{recursive:true});
    for(const tipo of Object.keys(reportes)){const pdf=await reportePdf(reportes[tipo]);assert.equal(pdf.subarray(0,5).toString(),'%PDF-');fs.writeFileSync(path.join(out,tipo+'.pdf'),pdf);}
    fs.writeFileSync(path.join(out,'cobros.xlsx'),excel);
    const largo={...reportes.progreso,filas:Array.from({length:75},(_,i)=>({...reportes.progreso.filas[0],logros:`Registro ${i+1}. `+'Práctica de señalización y control del vehículo. '.repeat(35),observaciones:'FIN DEL TEXTO '+i}))};
    fs.writeFileSync(path.join(out,'progreso-largo.pdf'),await reportePdf(largo));
    fs.writeFileSync(path.join(out,'vacio.pdf'),await reportePdf(vacio));
    const dashboard=new ReportesService(p);const resumen=await dashboard.resumen(academiaId);assert.equal(resumen.ingresos.pagado,75);assert.equal(resumen.ingresos.pendiente,275);assert.equal(resumen.horas.contratadas,4);
    const h=await dashboard.horasPorInstructor(academiaId,new Date('2030-01-01T05:00:00Z'),new Date('2030-02-01T04:59:59Z'));assert.equal(h[0].horas,2);
    console.log('OK: siete reportes, anulados, deudas finalizadas/canceladas, horas históricas, fechas Perú, permisos, consolidado, snapshot, XLSX literal y PDF.');console.log('Archivos QA:',out);
  } finally {
    const ids=academias.map(a=>a.id);
    await p.$transaction(async tx=>{await tx.evaluacion.deleteMany({where:{clase:{academiaId:{in:ids}}}});await tx.clase.deleteMany({where:{academiaId:{in:ids}}});await tx.pago.deleteMany({where:{academiaId:{in:ids}}});await tx.inscripcion.deleteMany({where:{academiaId:{in:ids}}});await tx.vehiculo.deleteMany({where:{academiaId:{in:ids}}});await tx.instructor.deleteMany({where:{academiaId:{in:ids}}});await tx.alumno.deleteMany({where:{academiaId:{in:ids}}});await tx.plan.deleteMany({where:{academiaId:{in:ids}}});await tx.categoriaLicencia.deleteMany({where:{academiaId:{in:ids}}});await tx.formaPago.deleteMany({where:{academiaId:{in:ids}}});await tx.academia.deleteMany({where:{id:{in:ids}}});});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>p.$disconnect());
