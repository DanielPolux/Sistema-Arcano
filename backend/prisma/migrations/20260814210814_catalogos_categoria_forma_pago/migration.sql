-- Categoría de licencia y forma de pago pasan de enum fijo a catálogo editable por academia
-- (ver nota en schema.prisma junto a los modelos CategoriaLicencia/FormaPago). Esta migración
-- crea las tablas, siembra una fila por cada valor de enum existente en cada academia, remapea
-- las inscripciones existentes a la fila correspondiente y recién ahí elimina las columnas y los
-- tipos enum viejos.

-- 1. Tablas nuevas
CREATE TABLE "categorias_licencia" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "academiaId" TEXT NOT NULL,

    CONSTRAINT "categorias_licencia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "formas_pago" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "academiaId" TEXT NOT NULL,

    CONSTRAINT "formas_pago_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "categorias_licencia_academiaId_idx" ON "categorias_licencia"("academiaId");
CREATE INDEX "formas_pago_academiaId_idx" ON "formas_pago"("academiaId");

ALTER TABLE "categorias_licencia" ADD CONSTRAINT "categorias_licencia_academiaId_fkey" FOREIGN KEY ("academiaId") REFERENCES "academias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "formas_pago" ADD CONSTRAINT "formas_pago_academiaId_fkey" FOREIGN KEY ("academiaId") REFERENCES "academias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. Sembrar un catálogo por academia, con los mismos valores que tenía el enum
INSERT INTO "categorias_licencia" ("id", "nombre", "orden", "academiaId", "updatedAt")
SELECT gen_random_uuid()::text, v.nombre, v.orden, a.id, CURRENT_TIMESTAMP
FROM "academias" a
CROSS JOIN (VALUES ('A-I', 1), ('A-IIb', 2), ('Recategorización', 3)) AS v(nombre, orden);

INSERT INTO "formas_pago" ("id", "nombre", "orden", "academiaId", "updatedAt")
SELECT gen_random_uuid()::text, v.nombre, v.orden, a.id, CURRENT_TIMESTAMP
FROM "academias" a
CROSS JOIN (VALUES ('Efectivo', 1), ('Transferencia', 2), ('Tarjeta', 3), ('Yape', 4), ('Plin', 5)) AS v(nombre, orden);

-- 3. Columnas FK nuevas en inscripciones (nullable por ahora, para poder remapear primero)
ALTER TABLE "inscripciones" ADD COLUMN "categoriaId" TEXT;
ALTER TABLE "inscripciones" ADD COLUMN "formaPagoId" TEXT;

-- 4. Remapear cada inscripción a la fila del catálogo de su misma academia con el nombre equivalente
UPDATE "inscripciones" i
SET "categoriaId" = cl."id"
FROM "categorias_licencia" cl
WHERE cl."academiaId" = i."academiaId"
  AND cl."nombre" = (CASE i."categoria"
    WHEN 'A_I' THEN 'A-I'
    WHEN 'A_IIB' THEN 'A-IIb'
    WHEN 'RECATEGORIZACION' THEN 'Recategorización'
  END);

UPDATE "inscripciones" i
SET "formaPagoId" = fp."id"
FROM "formas_pago" fp
WHERE fp."academiaId" = i."academiaId"
  AND fp."nombre" = (CASE i."formaPago"
    WHEN 'EFECTIVO' THEN 'Efectivo'
    WHEN 'TRANSFERENCIA' THEN 'Transferencia'
    WHEN 'TARJETA' THEN 'Tarjeta'
    WHEN 'YAPE' THEN 'Yape'
    WHEN 'PLIN' THEN 'Plin'
  END);

-- 5. Ya remapeadas, las columnas nuevas quedan NOT NULL y las viejas (enum) se eliminan
ALTER TABLE "inscripciones" ALTER COLUMN "categoriaId" SET NOT NULL;
ALTER TABLE "inscripciones" ALTER COLUMN "formaPagoId" SET NOT NULL;

ALTER TABLE "inscripciones" DROP COLUMN "categoria";
ALTER TABLE "inscripciones" DROP COLUMN "formaPago";

DROP TYPE "CategoriaLicencia";
DROP TYPE "FormaPago";

-- 6. Índices y FKs de las columnas nuevas
CREATE INDEX "inscripciones_categoriaId_idx" ON "inscripciones"("categoriaId");
CREATE INDEX "inscripciones_formaPagoId_idx" ON "inscripciones"("formaPagoId");

ALTER TABLE "inscripciones" ADD CONSTRAINT "inscripciones_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "categorias_licencia"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inscripciones" ADD CONSTRAINT "inscripciones_formaPagoId_fkey" FOREIGN KEY ("formaPagoId") REFERENCES "formas_pago"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
