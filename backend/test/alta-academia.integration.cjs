require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const { AcademiasService } = require('../dist/src/academias/academias.service');
const { AuthService } = require('../dist/src/auth/auth.service');
const { JwtService } = require('@nestjs/jwt');
const p = new PrismaClient();
const marca = 'QA alta ' + Date.now();
const email = `qa.alta.${Date.now()}@example.com`;
const dto = {
  nombre: marca,
  administrador: {
    nombre: 'Administrador QA',
    email,
    password: 'PruebaAcademia123',
  },
};
async function main() {
  try {
    const service = new AcademiasService(p);
    const resultado = await service.create(dto);
    assert.equal(resultado.administrador.rol, 'ADMIN_ACADEMIA');
    assert.equal(JSON.stringify(resultado).includes('password'), false);
    const usuario = await p.usuario.findUniqueOrThrow({ where: { email } });
    assert.equal(usuario.academiaId, resultado.id);
    assert.equal(
      await bcrypt.compare(dto.administrador.password, usuario.passwordHash),
      true,
    );
    const auth = new AuthService(
      p,
      new JwtService({ secret: 'solo-prueba-local' }),
    );
    const login = await auth.login(email, dto.administrador.password);
    assert.equal(login.usuario.academiaId, resultado.id);
    for (const modelo of [
      'alumno',
      'instructor',
      'vehiculo',
      'plan',
      'clase',
      'pago',
    ])
      assert.equal(
        await p[modelo].count({ where: { academiaId: resultado.id } }),
        0,
      );
    assert.equal(
      await p.categoriaLicencia.count({ where: { academiaId: resultado.id } }),
      3,
    );
    assert.equal(
      await p.formaPago.count({ where: { academiaId: resultado.id } }),
      5,
    );
    await assert.rejects(
      service.create({
        ...dto,
        nombre: marca + ' duplicada',
        administrador: { ...dto.administrador, email: email.toUpperCase() },
      }),
      /ya está registrado/,
    );
    assert.equal(
      await p.academia.count({ where: { nombre: marca + ' duplicada' } }),
      0,
    );
    // Error real dentro de la transacción, después de insertar academia y administrador.
    const falla = {
      usuario: p.usuario,
      $transaction: (fn) =>
        p.$transaction((tx) =>
          fn(
            new Proxy(tx, {
              get(target, key) {
                if (key === 'formaPago')
                  return {
                    createMany: async () => {
                      throw new Error('Fallo de catálogo QA');
                    },
                  };
                return target[key];
              },
            }),
          ),
        ),
    };
    await assert.rejects(
      new AcademiasService(falla).create({
        ...dto,
        nombre: marca + ' rollback',
        administrador: { ...dto.administrador, email: 'rollback.' + email },
      }),
      /Fallo de catálogo QA/,
    );
    assert.equal(
      await p.academia.count({ where: { nombre: marca + ' rollback' } }),
      0,
    );
    assert.equal(
      await p.usuario.count({ where: { email: 'rollback.' + email } }),
      0,
    );
    // Dos solicitudes simultáneas con el mismo correo no dejan una academia huérfana.
    const concurrentes = await Promise.allSettled(
      [1, 2].map((n) =>
        service.create({
          ...dto,
          nombre: marca + ' concurrente ' + n,
          administrador: {
            ...dto.administrador,
            email: 'concurrente.' + email,
          },
        }),
      ),
    );
    assert.equal(
      concurrentes.filter((r) => r.status === 'fulfilled').length,
      1,
    );
    assert.equal(
      await p.academia.count({
        where: { nombre: { startsWith: marca + ' concurrente' } },
      }),
      1,
    );
    console.log(
      'OK: academia vacía, administrador vinculado, login, hash, catálogos, correo duplicado, concurrencia y rollback.',
    );
  } finally {
    await p.$transaction(async (tx) => {
      const ids = (
        await tx.academia.findMany({
          where: { nombre: { startsWith: marca } },
          select: { id: true },
        })
      ).map((a) => a.id);
      await tx.usuario.deleteMany({ where: { academiaId: { in: ids } } });
      await tx.categoriaLicencia.deleteMany({
        where: { academiaId: { in: ids } },
      });
      await tx.formaPago.deleteMany({ where: { academiaId: { in: ids } } });
      await tx.academia.deleteMany({ where: { id: { in: ids } } });
    });
  }
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => p.$disconnect());
