// Read-only check of the records used by smoke.cjs after an installer update.
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(process.argv[2]);
const {env}=require(path.join(root,'runtime/config.cjs'));
process.env.DATABASE_URL=env.DATABASE_URL;
process.env.PRISMA_QUERY_ENGINE_LIBRARY=env.PRISMA_QUERY_ENGINE_LIBRARY;
const db=require(path.join(root,'runtime/database.cjs'));
const {PrismaClient}=require(path.join(root,'backend/node_modules/@prisma/client'));
const prisma=new PrismaClient();
(async()=>{try{await db.start();const students=await prisma.alumno.findMany();assert.equal(students.length,1);assert.equal(students[0].nombre,'Alumno conservado');assert.equal(await prisma.usuario.count(),2);console.log('OK: actualización conserva el alumno y ambas cuentas');}finally{await prisma.$disconnect();await db.stop();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
