const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { root, data, config, env } = require('./config.cjs');
const exec = promisify(execFile);
const pgData = path.join(data, 'postgres');
async function pg(tool, args, extra = {}) {
  if(tool==='pg_ctl') {
    // pg_ctl starts a persistent child on Windows. Inherited pipes keep execFile's
    // callback waiting after pg_ctl exits; use files and wait for the exit event.
    const fd=fs.openSync(path.join(data,'postgres-control.log'),'a');
    try {return await new Promise((resolve,reject)=>{
      const child=spawn(path.join(root,'postgres','bin','pg_ctl.exe'),args,{env,windowsHide:true,stdio:['ignore',fd,fd]});
      const timer=setTimeout(()=>{child.kill();reject(Error('PostgreSQL tardó demasiado. Revisa postgres-control.log.'));},90000);
      child.once('error',e=>{clearTimeout(timer);reject(e);});
      child.once('exit',code=>{clearTimeout(timer);code===0?resolve({stdout:'',stderr:''}):reject(Error(`PostgreSQL (${args[0]}) no terminó correctamente. Revisa postgres-control.log.`));});
    });}finally{fs.closeSync(fd);}
  }
  return exec(path.join(root,'postgres','bin',tool+'.exe'),args,{env,windowsHide:true,maxBuffer:8*1024*1024,timeout:120000,...extra});
}
async function start() {
  if (!fs.existsSync(path.join(pgData,'PG_VERSION'))) {
    // Never initialize over a partial/unknown cluster: preserve it for recovery.
    if(fs.existsSync(pgData) && fs.readdirSync(pgData).length) throw Error('La inicialización anterior no terminó. Contacta a soporte; los archivos se conservaron.');
    const passwordFile=path.join(data,'init-password.tmp');
    fs.writeFileSync(passwordFile,config.password,{mode:0o600});
    try { await pg('initdb',['-D',pgData,'-U','arcano','--pwfile='+passwordFile,'--auth=scram-sha-256','--encoding=UTF8','--locale=C']); }
    finally {fs.rmSync(passwordFile,{force:true});}
    fs.appendFileSync(path.join(pgData,'postgresql.conf'),`\nlisten_addresses = '127.0.0.1'\nport = ${config.pgPort}\ntimezone = 'America/Lima'\nlog_timezone = 'America/Lima'\n`);
  }
  if(fs.readFileSync(path.join(pgData,'PG_VERSION'),'utf8').trim()!=='17') throw Error('La versión de PostgreSQL requiere migración por soporte.');
  try {await pg('pg_ctl',['status','-D',pgData]);}
  catch {await pg('pg_ctl',['start','-D',pgData,'-l',path.join(data,'postgres.log'),'-w','-t','60']);}
  const result=await pg('psql',['-d','postgres','-At','-c',"SELECT 1 FROM pg_database WHERE datname='arcano'"]);
  if(result.stdout.trim()!=='1') await pg('createdb',['arcano']);
}
async function stop() {
  try {await pg('pg_ctl',['status','-D',pgData]);} catch {return;}
  await pg('pg_ctl',['stop','-D',pgData,'-m','fast','-w','-t','60']);
}
// Dump/restore of a large database can exceed the 2-minute default of pg().
const LONG=30*60*1000;
// Copies kept per label. Labels not listed (antes-*) are never pruned.
const RETENTION={auto:30,descarga:5};
// Local time, not toISOString(): in Perú (UTC-5) the UTC day starts at 19:00.
function stamp(d=new Date()) {
  const p=(n,l=2)=>String(n).padStart(l,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(),3)}`;
}
function localDate(d=new Date()) {return stamp(d).slice(0,10);}
// Reads every data block, not only the table of contents (pg_restore --list accepts a
// truncated file). Output goes to stdout and is discarded, so no extra disk is used.
function verify(file) {
  return new Promise((resolve,reject)=>{
    const child=spawn(path.join(root,'postgres','bin','pg_restore.exe'),['-f','-',file],{env,windowsHide:true,stdio:['ignore','ignore','pipe']});
    let stderr='';child.stderr.on('data',c=>{if(stderr.length<4096)stderr+=c;});
    const timer=setTimeout(()=>{child.kill();reject(Error('La verificación del respaldo tardó demasiado.'));},LONG);
    child.once('error',e=>{clearTimeout(timer);reject(e);});
    child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(Error('El respaldo está dañado o incompleto. '+stderr.trim()));});
  });
}
function prune(dir,label) {
  const keep=RETENTION[label];if(!keep)return;
  // Order by modification time so older UTC-named files sort correctly next to local-named ones.
  const files=fs.readdirSync(dir).filter(n=>n.endsWith(`-${label}.dump`))
    .map(n=>({n,t:fs.statSync(path.join(dir,n)).mtimeMs})).sort((a,b)=>b.t-a.t);
  // A copy still being downloaded is locked on Windows; it is removed on the next run.
  for(const {n} of files.slice(keep)) try {fs.unlinkSync(path.join(dir,n));} catch {}
}
async function createBackup(label) {
  const dir=path.join(data,'respaldos');fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,`arcano-${stamp()}-${label}.dump`);
  const tmp=file+'.tmp';
  try {
    await pg('pg_dump',['-Fc','--no-owner','--no-acl','-f',tmp],{timeout:LONG});
    await verify(tmp);
    fs.renameSync(tmp,file);
  } finally {fs.rmSync(tmp,{force:true});}
  prune(dir,label);
  return file;
}
// Requests with the same label share one dump; a different label waits its turn and
// gets its own file (a download never receives the automatic copy by mistake).
const running=new Map();let queue=Promise.resolve();
function backup(label='manual') {
  if(running.has(label)) return running.get(label);
  const job=queue.then(()=>createBackup(label));
  queue=job.catch(()=>{});
  running.set(label,job);
  job.then(()=>running.delete(label),()=>running.delete(label));
  return job;
}
module.exports={start,stop,backup,verify,localDate,pg,exec,LONG};
