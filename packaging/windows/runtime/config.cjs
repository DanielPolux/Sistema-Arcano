const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const data = path.resolve(process.env.ARCANO_DATA || path.join(process.env.LOCALAPPDATA, 'SistemaArcano', 'datos'));
fs.mkdirSync(data, { recursive: true });
const file = path.join(data, 'config.json');
if (!fs.existsSync(file)) {
  const config = { port: 4310, apiPort: 4311, pgPort: 54329, password: crypto.randomBytes(32).toString('hex'), jwt: crypto.randomBytes(48).toString('hex'), control: crypto.randomBytes(32).toString('hex') };
  fs.writeFileSync(file, JSON.stringify(config), { flag: 'wx', mode: 0o600 });
}
const config = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const key of ['port', 'apiPort', 'pgPort']) if (!Number.isInteger(config[key]) || config[key]<1024 || config[key]>65535) throw Error('Puerto local inválido');
const databaseUrl = `postgresql://arcano:${encodeURIComponent(config.password)}@127.0.0.1:${config.pgPort}/arcano?schema=public`;
const env = { ...process.env, NODE_ENV:'production', DATABASE_URL:databaseUrl, JWT_SECRET:config.jwt, HOST:'127.0.0.1', PORT:String(config.apiPort), FRONTEND_URL:`http://127.0.0.1:${config.port}`, PGHOST:'127.0.0.1', PGPORT:String(config.pgPort), PGUSER:'arcano', PGPASSWORD:config.password, PGDATABASE:'arcano', PRISMA_HIDE_UPDATE_MESSAGE:'1', CHECKPOINT_DISABLE:'1' };
env.PRISMA_SCHEMA_ENGINE_BINARY=path.join(root,'backend/node_modules/@prisma/engines/schema-engine-windows.exe');
env.PRISMA_QUERY_ENGINE_LIBRARY=path.join(root,'backend/node_modules/.prisma/client/query_engine-windows.dll.node');
// Fail locally if a release is incomplete instead of attempting an internet download.
env.PRISMA_ENGINES_MIRROR='http://127.0.0.1:9';
for(const file of [env.PRISMA_SCHEMA_ENGINE_BINARY,env.PRISMA_QUERY_ENGINE_LIBRARY]) if(!fs.existsSync(file))throw Error('Instalación incompleta: falta un motor de base de datos. Ejecuta nuevamente el instalador.');
module.exports = { root, data, config, env };
