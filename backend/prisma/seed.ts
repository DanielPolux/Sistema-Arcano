import { PrismaClient, Rol } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { CATEGORIAS_LICENCIA_DEFECTO, FORMAS_PAGO_DEFECTO } from '../src/catalogos/catalogos-defecto';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('admin123', 10);

  // Super admin (dueño): sin academiaId, ve todas las academias
  await prisma.usuario.upsert({
    where: { email: 'dueno@arcano.com' },
    update: {},
    create: {
      email: 'dueno@arcano.com',
      nombre: 'Dueño Arcano',
      rol: Rol.SUPER_ADMIN,
      passwordHash,
    },
  });

  // Academia demo + su admin
  const academia = await prisma.academia.upsert({
    where: { id: 'academia-demo' },
    update: {},
    create: {
      id: 'academia-demo',
      nombre: 'Autoescuela Demo',
      direccion: 'Av. Principal 123',
    },
  });

  await prisma.usuario.upsert({
    where: { email: 'admin@arcano.com' },
    update: {},
    create: {
      email: 'admin@arcano.com',
      nombre: 'Admin Demo',
      rol: Rol.ADMIN_ACADEMIA,
      passwordHash,
      academiaId: academia.id,
    },
  });

  // Catálogos de la academia demo (idempotente: solo siembra si todavía no tiene nada)
  if ((await prisma.categoriaLicencia.count({ where: { academiaId: academia.id } })) === 0) {
    await prisma.categoriaLicencia.createMany({
      data: CATEGORIAS_LICENCIA_DEFECTO.map((c) => ({ ...c, academiaId: academia.id })),
    });
  }
  if ((await prisma.formaPago.count({ where: { academiaId: academia.id } })) === 0) {
    await prisma.formaPago.createMany({
      data: FORMAS_PAGO_DEFECTO.map((f) => ({ ...f, academiaId: academia.id })),
    });
  }

  console.log('Seed listo. Usuarios de prueba (password: admin123):');
  console.log('  - dueno@arcano.com   (SUPER_ADMIN)');
  console.log('  - admin@arcano.com   (ADMIN_ACADEMIA, academia-demo)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
