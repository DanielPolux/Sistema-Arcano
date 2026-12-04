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
let backingUp;
async function backup(label='manual') {
  if(backingUp) return backingUp;
  backingUp=(async()=>{
    const dir=path.join(data,'respaldos');fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,`arcano-${new Date().toISOString().replace(/[:.]/g,'-')}-${label}.dump`);
    const tmp=file+'.tmp';
    try {
      await pg('pg_dump',['-Fc','--no-owner','--no-acl','-f',tmp]);
      await pg('pg_restore',['--list',tmp]);
      fs.renameSync(tmp,file);
      // Keep the last 30 automatic copies; manual and pre-update backups are never pruned.
      const automatic=fs.readdirSync(dir).filter(n=>n.endsWith('-auto.dump')).sort().reverse();
      for(const name of automatic.slice(30)) fs.unlinkSync(path.join(dir,name));
      return file;
    } finally {fs.rmSync(tmp,{force:true});}
  })();
  try {return await backingUp;} finally {backingUp=undefined;}
}
module.exports={start,stop,backup,pg,exec};
