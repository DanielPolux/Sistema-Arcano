// End-to-end checks in an isolated installation and new database; never uses backend/.env.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const install=path.resolve(process.argv[2]||'.build/windows/payload');
const data=path.resolve(process.argv[3]||`.build/windows/qa-${Date.now()}`);
if(fs.existsSync(data))throw Error('Usa una carpeta QA nueva para no modificar datos existentes.');
fs.mkdirSync(data,{recursive:true});
const config={port:4340,apiPort:4341,pgPort:54339,password:crypto.randomBytes(32).toString('hex'),jwt:crypto.randomBytes(48).toString('hex'),control:crypto.randomBytes(32).toString('hex')};
fs.writeFileSync(path.join(data,'config.json'),JSON.stringify(config));
const env={...process.env,ARCANO_DATA:data};
const node=path.join(install,'node/node.exe');
const origin=`http://127.0.0.1:${config.port}`;
let server;
function start(){server=spawn(node,[path.join(install,'runtime/server.cjs')],{env,windowsHide:true,stdio:'ignore'});}
async function wait(phase){for(let i=0;i<240;i++){try{const s=await(await fetch(origin+'/local/status')).json();if(s.phase===phase)return;if(s.phase==='error')throw Error(fs.readFileSync(path.join(data,'sistema.log'),'utf8'));}catch(e){if(!e.message.includes('fetch failed'))throw e;}await new Promise(r=>setTimeout(r,500));}throw Error('Timeout '+phase);}
async function post(url,body,headers={}){return fetch(origin+url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});}
async function stop(){const r=await fetch(origin+'/local/stop',{method:'POST',headers:{'X-Arcano-Control':config.control}});assert.equal(r.status,200,await r.text());await new Promise(r=>setTimeout(r,500));}
(async()=>{
  start();await wait('setup');console.log('OK: cluster nuevo, migraciones offline y asistente');
  const foreignHost=await new Promise((resolve,reject)=>{require('node:http').get(origin+'/local/status',{headers:{Host:'evil.example'}},r=>{r.resume();resolve(r.statusCode);}).on('error',reject);});
  assert.equal(foreignHost,403);
  assert.equal((await post('/local/setup',{}, {Origin:'https://evil.example'})).status,403);
  const setup={academia:'Academia QA Offline',nombre:'Admin QA',email:'admin@qa.local',password:crypto.randomBytes(16).toString('hex'),ownerName:'Propietario QA',ownerEmail:'owner@qa.local',ownerPassword:crypto.randomBytes(16).toString('hex')};
  let response=await post('/local/setup',setup);assert.equal(response.status,200,await response.text());await wait('ready');
  assert.equal((await post('/local/setup',setup)).status,400);
  response=await post('/api/auth/login',{email:setup.email,password:setup.password});assert.equal(response.status,200);const auth=await response.json();const headers={Authorization:'Bearer '+auth.access_token};
  const get=async route=>{const r=await fetch(origin+'/api/'+route,{headers});assert.equal(r.status,200);return r.json();};
  assert.equal((await get('alumnos')).length,0);assert.equal((await get('planes')).length,0);assert.equal((await get('inscripciones')).length,0);
  const html=await(await fetch(origin+'/alumnos')).text();assert.match(html,/<app-root/);
  for(const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)){assert.ok(!/^https?:/.test(match[1]));assert.equal((await fetch(origin+'/'+match[1])).status,200);}
  console.log('OK: cuentas nuevas, sin datos demo, protección Host/Origin y recursos locales');
  response=await post('/api/alumnos',{nombre:'Alumno conservado'},headers);assert.equal(response.status,201,await response.text());
  const crear=async (ruta,datos)=>{const r=await post('/api/'+ruta,datos,headers);assert.equal(r.status,201,await r.clone().text());return r.json();};
  const alumno=(await get('alumnos'))[0];
  const forma=(await get('catalogos/formas-pago'))[0];
  const categoria=(await get('catalogos/categorias-licencia'))[0];
  const plan=await crear('planes',{nombre:'Plan QA',horasViaPublica:10,horasCircuito:0,precio:100,serviciosIncluidos:[]});
  const inscripcion=await crear('inscripciones',{alumnoId:alumno.id,planId:plan.id,categoriaId:categoria.id,formaPagoId:forma.id,fechaInicio:'2030-01-01',monto:100});
  const instructor=await crear('instructores',{nombre:'Instructor QA'});
  const vehiculo=await crear('vehiculos',{placa:'QA-101',instructorId:instructor.id});
  for(const hora of ['05','20']) await crear('horarios',{alumnoId:alumno.id,inscripcionId:inscripcion.id,instructorId:instructor.id,vehiculoId:vehiculo.id,horaInicio:`2030-01-10T${hora}:00:00-05:00`,horaFin:`2030-01-10T${String(Number(hora)+2).padStart(2,'0')}:00:00-05:00`,tipoPractica:'VIA_PUBLICA'});
  const programacion=await get('reportes/programacion?fecha=2030-01-10');assert.equal(programacion.clases.length,2);assert.equal(programacion.clases[1].fin,'22:00');
  let documento=await fetch(origin+`/api/reportes/programacion/${programacion.id}/pdf`,{headers});assert.equal(documento.status,200);assert.equal(Buffer.from(await documento.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
  const pago=await crear('pagos',{inscripcionId:inscripcion.id,formaPagoId:forma.id,monto:25,fecha:'2030-01-10'});
  documento=await fetch(origin+`/api/pagos/${pago.id}/comprobante`,{headers});assert.equal(documento.status,200);assert.equal(Buffer.from(await documento.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
  console.log('OK: horario 05:00–22:00, relación instructor/vehículo, programación PDF y comprobante de pago desde instalación');
  response=await fetch(origin+'/local/backup',{method:'POST'});assert.equal(response.status,403);
  response=await fetch(origin+'/local/backup',{method:'POST',headers});assert.equal(response.status,200, response.statusText);
  const backup=path.join(data,'prueba.dump');fs.writeFileSync(backup,Buffer.from(await response.arrayBuffer()));
  assert.equal(fs.readFileSync(backup).subarray(0,5).toString(),'PGDMP');
  response=await post('/api/alumnos',{nombre:'Alumno posterior'},headers);assert.equal(response.status,201,await response.text());assert.equal((await get('alumnos')).length,2);
  for(const tipo of ['cobros','saldos','planes','asistencia','progreso','instructores','vehiculos']) {
    const report=await get(`reportes/generar?tipo=${tipo}&desde=2026-01-01&hasta=2026-12-31`);
    for(const format of ['pdf','xlsx']){const r=await fetch(origin+`/api/reportes/descargar/${report.id}?formato=${format}`,{headers});assert.equal(r.status,200);assert.ok((await r.arrayBuffer()).byteLength>100);}
  }
  console.log('OK: respaldo autenticado y siete reportes con PDF/Excel sin servicios externos');
  await stop();start();await wait('ready');assert.equal((await get('alumnos')).length,2);console.log('OK: reinicio conserva datos');
  await stop();
  const invalid=path.join(data,'invalido.dump');fs.writeFileSync(invalid,'Esto no es un respaldo');
  await assert.rejects(exec(node,[path.join(install,'runtime/maintenance.cjs'),'restore',invalid],{env,windowsHide:true,timeout:30000}));
  start();await wait('ready');assert.equal((await get('alumnos')).length,2);await stop();
  console.log('OK: un respaldo inválido no modifica la información original');
  await exec(node,[path.join(install,'runtime/maintenance.cjs'),'restore',backup],{env,windowsHide:true,timeout:180000});
  start();await wait('ready');const restored=await get('alumnos');assert.equal(restored.length,1);assert.equal(restored[0].nombre,'Alumno conservado');
  console.log('OK: restauración real, validada con datos anteriores y posteriores');
  await stop();console.log('QA completo. Datos de prueba aislados: '+data);
})().catch(async e=>{console.error(e);try{await stop();}catch{server?.kill();}process.exitCode=1;});
