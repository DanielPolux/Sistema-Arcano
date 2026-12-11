const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { root, data, config, env } = require('./config.cjs');
const db = require('./database.cjs');
process.env.DATABASE_URL=env.DATABASE_URL;
process.env.PRISMA_QUERY_ENGINE_LIBRARY=env.PRISMA_QUERY_ENGINE_LIBRARY;
const { PrismaClient }=require(path.join(root,'backend/node_modules/@prisma/client'));
const bcrypt=require(path.join(root,'backend/node_modules/bcrypt'));
const { CATEGORIAS_LICENCIA_DEFECTO, FORMAS_PAGO_DEFECTO }=require(path.join(root,'backend/dist/src/catalogos/catalogos-defecto.js'));
const prisma=new PrismaClient();
let phase='starting', failure='', child, closing=false, setupBusy=false, lastBackupError='';
function log(message) { fs.appendFileSync(path.join(data,'sistema.log'),`${new Date().toISOString()} ${message}\n`); }
function json(res,status,body) {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
async function body(req) {let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>16384)throw Error('Formulario demasiado grande');}return JSON.parse(text);}
function page(res,name) {res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff'});res.end(fs.readFileSync(path.join(__dirname,name)));}
async function authorized(req) {
  if(phase!=='ready')return false;
  const response=await fetch(`http://127.0.0.1:${config.apiPort}/api/auth/me`,{method:'POST',headers:{authorization:req.headers.authorization||''},signal:AbortSignal.timeout(5000)});
  if(!response.ok)return false;
  const user=await response.json();
  return user.rol==='SUPER_ADMIN' || (user.rol==='ADMIN_ACADEMIA' && await prisma.academia.count()===1);
}
async function setup(input) {
  if(phase!=='setup'||setupBusy) throw Error('La configuración inicial ya no está disponible.');
  const fields=['academia','nombre','email','password','ownerName','ownerEmail','ownerPassword'];
  for(const key of fields) if(typeof input[key]!=='string'||!input[key].trim()||input[key].length>200)throw Error('Completa todos los campos.');
  for(const key of ['email','ownerEmail']) {input[key]=input[key].trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input[key]))throw Error('Indica correos válidos.');}
  if(input.email===input.ownerEmail) throw Error('Usa correos distintos para el administrador y el propietario.');
  for(const key of ['password','ownerPassword']) if(input[key].length<12||Buffer.byteLength(input[key])>72)throw Error('Las contraseñas deben tener al menos 12 caracteres y hasta 72 bytes.');
  setupBusy=true;
  try {
    const [passwordHash,ownerHash]=await Promise.all([bcrypt.hash(input.password,12),bcrypt.hash(input.ownerPassword,12)]);
    await prisma.$transaction(async tx=>{
      if(await tx.usuario.count() || await tx.academia.count())throw Error('La base de datos ya tiene una configuración.');
      const academy=await tx.academia.create({data:{nombre:input.academia.trim()}});
      await tx.usuario.create({data:{nombre:input.nombre.trim(),email:input.email,passwordHash,rol:'ADMIN_ACADEMIA',academiaId:academy.id}});
      await tx.usuario.create({data:{nombre:input.ownerName.trim(),email:input.ownerEmail,passwordHash:ownerHash,rol:'SUPER_ADMIN'}});
      await tx.categoriaLicencia.createMany({data:CATEGORIAS_LICENCIA_DEFECTO.map(c=>({...c,academiaId:academy.id}))});
      await tx.formaPago.createMany({data:FORMAS_PAGO_DEFECTO.map(c=>({...c,academiaId:academy.id}))});
    },{isolationLevel:'Serializable'});
    phase='starting';await startApi();await autoBackup();
  } finally {setupBusy=false;}
}
async function startApi() {
  if(closing)return;
  await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',()=>reject(Error('El puerto del servidor está ocupado por otro programa.')));probe.listen(config.apiPort,'127.0.0.1',()=>probe.close(resolve));});
  const output=fs.openSync(path.join(data,'backend.log'),'a');
  child=spawn(path.join(root,'node/node.exe'),[path.join(root,'backend/dist/src/main.js')],{cwd:path.join(root,'backend'),env,windowsHide:true,stdio:['ignore',output,output]});
  fs.closeSync(output);
  child.on('error',e=>{failure='No se pudo iniciar el servidor. Revisa los registros con soporte.';phase='error';log(e.message);});
  child.on('exit',code=>{if(!closing){phase='error';failure='El servidor se detuvo. Cierra y vuelve a abrir Sistema Arcano.';log(`Backend terminó: ${code}`);}});
  for(let attempt=0;attempt<60;attempt++) {
    if(child.exitCode!==null)throw Error('El servidor no pudo iniciar.');
    try {const r=await fetch(`http://127.0.0.1:${config.apiPort}/api`,{signal:AbortSignal.timeout(1000)});if(r.ok){phase='ready';return;}}catch{}
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error('El servidor tardó demasiado en iniciar.');
}
async function autoBackup() {
  const dir=path.join(data,'respaldos');const today=db.localDate();
  if(fs.existsSync(dir)&&fs.readdirSync(dir).some(n=>n.startsWith(`arcano-${today}`)&&n.endsWith('-auto.dump')))return;
  try {await db.backup('auto');lastBackupError='';}catch(e){lastBackupError='No se pudo crear el respaldo automático. Revisa el espacio disponible y contacta a soporte.';log('Respaldo falló: '+e.message);}
}
async function shutdown() {
  closing=true;phase='stopping';
  if(child && child.exitCode===null) {child.kill();await new Promise(r=>{child.once('exit',r);setTimeout(r,4000);});}
  await prisma.$disconnect();await db.stop();
}
const server=http.createServer(async(req,res)=>{
  try {
    // Loopback binding plus exact Host/Origin checks prevent LAN access, rebinding and cross-site setup.
    const origin=`http://127.0.0.1:${config.port}`;
    if(req.headers.host!==`127.0.0.1:${config.port}` || (req.headers.origin && req.headers.origin!==origin))return json(res,403,{message:'Origen no permitido'});
    const url=new URL(req.url,origin);
    if(url.pathname==='/local/status')return json(res,200,{phase,message:failure,backupWarning:lastBackupError});
    if(url.pathname==='/local/stop'&&req.method==='POST') {
      if(req.headers['x-arcano-control']!==config.control)return json(res,403,{message:'No autorizado'});
      if(phase==='starting'||setupBusy)return json(res,409,{message:'Espera a que termine el inicio o la configuración.'});
      try {if(phase==='ready')await db.backup('antes-cierre');await shutdown();json(res,200,{ok:true});server.close(()=>process.exit(0));}
      catch(e){json(res,500,{message:'No se pudo respaldar o detener. Operación cancelada.'});log(e.message);}return;
    }
    if(url.pathname==='/local/setup'&&req.method==='POST') {await setup(await body(req));return json(res,200,{ok:true});}
    if(url.pathname==='/local/backup'&&req.method==='POST') {
      if(!await authorized(req))return json(res,403,{message:'Ingresa con una cuenta administradora.'});
      // Own label with its own retention: downloads are meant for a USB, not to pile up here.
      const file=await db.backup('descarga');res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${path.basename(file)}"`,'Cache-Control':'no-store'});fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);return;
    }
    if(url.pathname==='/mantenimiento')return page(res,'maintenance.html');
    if(phase!=='ready')return page(res,'setup.html');
    if(url.pathname==='/api'||url.pathname.startsWith('/api/')) {
      const proxy=http.request({hostname:'127.0.0.1',port:config.apiPort,path:req.url,method:req.method,headers:{...req.headers,host:`127.0.0.1:${config.apiPort}`}},upstream=>{res.writeHead(upstream.statusCode,upstream.headers);upstream.pipe(res);});
      proxy.on('error',()=>{if(!res.headersSent)json(res,503,{message:'Servidor temporalmente no disponible'});else res.destroy();});req.pipe(proxy);return;
    }
    if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{message:'Método no permitido'});
    const web=path.join(root,'web');const target=path.resolve(web,'.'+decodeURIComponent(url.pathname));
    if(target!==web&&!target.startsWith(web+path.sep))return json(res,403,{message:'Ruta no permitida'});
    const file=fs.existsSync(target)&&fs.statSync(target).isFile()?target:path.join(web,'index.html');
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':path.extname(file)==='.html'?'no-store':'public, max-age=86400','X-Content-Type-Options':'nosniff'});fs.createReadStream(file).pipe(res);
  }catch(e){log('Operación local falló: '+e.message);if(!res.headersSent)json(res,400,{message:e.message});else res.destroy();}
});
server.on('error',e=>{log('Puerto local: '+e.message);process.exit(1);});
server.listen(config.port,'127.0.0.1',async()=>{
  try {
    await db.start();
    // Back up on schema changes, not on every launch. No online Prisma commands are used.
    const migrations=path.join(root,'backend/prisma/migrations');
    const hash=crypto.createHash('sha256');
    for(const name of fs.readdirSync(migrations).sort()) {const sql=path.join(migrations,name,'migration.sql');if(fs.existsSync(sql))hash.update(name).update(fs.readFileSync(sql));}
    const fingerprint=hash.digest('hex');const marker=path.join(data,'migrations.sha256');
    if(!fs.existsSync(marker)||fs.readFileSync(marker,'utf8')!==fingerprint)await db.backup('antes-migracion');
    await db.exec(path.join(root,'node/node.exe'),[path.join(root,'backend/node_modules/prisma/build/index.js'),'migrate','deploy','--schema',path.join(root,'backend/prisma/schema.prisma')],{cwd:path.join(root,'backend'),env,windowsHide:true,timeout:120000});
    fs.writeFileSync(marker,fingerprint);
    const users=await prisma.usuario.count();
    if(users) {await startApi();await autoBackup();}else phase='setup';
  }catch(e){log('Inicio falló: '+e.message);failure='No se pudo iniciar Sistema Arcano. Abre la carpeta de registros y contacta a soporte.';phase='error';}
});
setInterval(()=>{if(phase==='ready')autoBackup();},60*60*1000).unref();
