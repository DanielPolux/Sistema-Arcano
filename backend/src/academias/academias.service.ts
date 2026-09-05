import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAcademiaDto } from './dto/create-academia.dto';
import { UpdateAcademiaDto } from './dto/update-academia.dto';
import {
  CATEGORIAS_LICENCIA_DEFECTO,
  FORMAS_PAGO_DEFECTO,
} from '../catalogos/catalogos-defecto';

@Injectable()
export class AcademiasService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateAcademiaDto) {
    const { administrador, ...datosAcademia } = dto;
    if (
      !administrador ||
      Buffer.byteLength(administrador.password ?? '', 'utf8') > 72
    )
      throw new BadRequestException(
        'Indica un administrador y una contraseña de hasta 72 bytes',
      );
    const email = administrador.email.trim().toLowerCase();
    const existente = await this.prisma.usuario.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existente)
      throw new ConflictException(
        'El correo del administrador ya está registrado',
      );
    const passwordHash = await bcrypt.hash(administrador.password, 10);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const academia = await tx.academia.create({ data: datosAcademia });
        const usuario = await tx.usuario.create({
          data: {
            nombre: administrador.nombre.trim(),
            email,
            passwordHash,
            rol: 'ADMIN_ACADEMIA',
            academiaId: academia.id,
          },
          select: { id: true, nombre: true, email: true, rol: true },
        });
        await tx.categoriaLicencia.createMany({
          data: CATEGORIAS_LICENCIA_DEFECTO.map((c) => ({
            ...c,
            academiaId: academia.id,
          })),
        });
        await tx.formaPago.createMany({
          data: FORMAS_PAGO_DEFECTO.map((f) => ({
            ...f,
            academiaId: academia.id,
          })),
        });
        return { ...academia, administrador: usuario };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'El correo del administrador ya está registrado',
        );
      throw error;
    }
  }

  findAll() {
    return this.prisma.academia.findMany({ orderBy: { nombre: 'asc' } });
  }

  async findOne(id: string) {
    const academia = await this.prisma.academia.findUnique({ where: { id } });
    if (!academia) throw new NotFoundException('Academia no encontrada');
    return academia;
  }

  async update(id: string, dto: UpdateAcademiaDto) {
    await this.findOne(id);
    return this.prisma.academia.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    // Baja lógica en lugar de borrar para no perder historial de clases/alumnos
    return this.prisma.academia.update({
      where: { id },
      data: { activo: false },
    });
  }
}
