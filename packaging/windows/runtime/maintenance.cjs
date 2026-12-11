const fs = require('node:fs');
const path = require('node:path');
const { root, data, config, env } = require('./config.cjs');
const db = require('./database.cjs');
async function stop() {
  let response;
  try {response=await fetch(`http://127.0.0.1:${config.port}/local/stop`,{method:'POST',headers:{'X-Arcano-Control':config.control},signal:AbortSignal.timeout(180000)});}
  catch(error) {if(error.cause?.code!=='ECONNREFUSED')throw error;}
  if(response) {if(!response.ok)throw Error('No se pudo detener con seguridad. Cierra las operaciones y vuelve a intentarlo.');return;}
  if(fs.existsSync(path.join(data,'postgres','PG_VERSION'))) {await db.start();await db.backup('antes-cierre');await db.stop();}
}
async function restore(file) {
  if(!file||path.extname(file).toLowerCase()!=='.dump'||!fs.statSync(file).isFile())throw Error('Selecciona un respaldo .dump válido.');
  // Full read before stopping anything: a truncated or damaged file is rejected up front.
  await db.verify(path.resolve(file));
  await stop();await db.start();await db.backup('antes-restaurar');
  const suffix=Date.now();const temporary=`arcano_restore_${suffix}`;const previous=`arcano_previous_${suffix}`;
  // Restore into a separate database. The original stays intact on every validation failure.
  let swapped=false;
  try {
    await db.pg('createdb',[temporary]);
    await db.pg('pg_restore',['--no-owner','--no-acl','--exit-on-error','--single-transaction','-d',temporary,path.resolve(file)],{timeout:db.LONG});
    const check=await db.pg('psql',['-d',temporary,'-v','ON_ERROR_STOP=1','-At','-c',"SELECT count(*) FROM usuarios WHERE rol='SUPER_ADMIN' AND activo=true"]);
    if(Number(check.stdout.trim())<1)throw Error('El respaldo no contiene un propietario activo de Sistema Arcano.');
    await db.exec(path.join(root,'node/node.exe'),[path.join(root,'backend/node_modules/prisma/build/index.js'),'migrate','deploy','--schema',path.join(root,'backend/prisma/schema.prisma')],{env:{...env,DATABASE_URL:env.DATABASE_URL.replace('/arcano?','/'+temporary+'?')},cwd:path.join(root,'backend'),windowsHide:true,timeout:db.LONG});
    await db.pg('psql',['-d','postgres','-v','ON_ERROR_STOP=1','-c',`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('arcano','${temporary}') AND pid <> pg_backend_pid();`]);
    await db.pg('psql',['-d','postgres','-v','ON_ERROR_STOP=1','-c',`BEGIN; ALTER DATABASE arcano RENAME TO ${previous}; ALTER DATABASE ${temporary} RENAME TO arcano; COMMIT;`]);
    swapped=true;
    // Previous database is retained in addition to the .dump for support-assisted recovery.
    console.log('Respaldo restaurado. La información anterior se conserva en '+previous+'.');
  } catch(error) {
    // A failed attempt must not leave a full copy of the database behind on every retry.
    // Dropped by name only: after a successful rename this name no longer exists.
    if(!swapped) await db.pg('dropdb',['--if-exists','--force',temporary]).catch(e=>console.error('No se pudo eliminar la base temporal '+temporary+': '+e.message));
    throw error;
  } finally {await db.stop();}
}
if(require.main===module) (async()=>{
  if(process.argv[2]==='stop')await stop();
  else if(process.argv[2]==='restore')await restore(process.argv[3]);
  else throw Error('Operación desconocida');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={stop,restore};
