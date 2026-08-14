/*
  Warnings:

  - You are about to drop the column `firmaDataUrl` on the `inscripciones` table. All the data in the column will be lost.
  - You are about to drop the column `instructorId` on the `inscripciones` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "inscripciones" DROP CONSTRAINT "inscripciones_instructorId_fkey";

-- AlterTable
ALTER TABLE "inscripciones" DROP COLUMN "firmaDataUrl",
DROP COLUMN "instructorId";
