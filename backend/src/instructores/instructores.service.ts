import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Rol } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { CreateInstructorDto } from './dto/create-instructor.dto';
import { UpdateInstructorDto } from './dto/update-instructor.dto';
import { CrearUsuarioInstructorDto } from './dto/crear-usuario-instructor.dto';

// Selección de usuario vinculado que se puede exponer al frontend (sin passwordHash).
const usuarioVinculadoSelect = { id: true, email: true, nombre: true, activo: true } as const;

@Injectable()
export class InstructoresService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
  ) {}

  create(dto: CreateInstructorDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.instructor.create({ data: { ...dto, academiaId: dto.academiaId } });
  }

  findAll(academiaId: string | null) {
    return this.prisma.instructor.findMany({
      where: academiaId ? { academiaId } : undefined,
      include: { usuario: { select: usuarioVinculadoSelect } },
      orderBy: { nombre: 'asc' },
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const instructor = await this.prisma.instructor.findUnique({
      where: { id },
      include: { usuario: { select: usuarioVinculadoSelect } },
    });
    if (!instructor) throw new NotFoundException('Instructor no encontrado');
    if (academiaId && instructor.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a este instructor');
    }
    return instructor;
  }

  async update(id: string, academiaId: string | null, dto: UpdateInstructorDto) {
    await this.findOne(id, academiaId);
    return this.prisma.instructor.update({ where: { id }, data: dto });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.instructor.update({ where: { id }, data: { activo: false } });
  }

  /** Crea el login (Usuario, rol INSTRUCTOR) de un instructor existente y lo vincula. */
  async crearUsuario(id: string, academiaId: string | null, dto: CrearUsuarioInstructorDto) {
    const instructor = await this.findOne(id, academiaId);
    if (instructor.usuarioId) {
      throw new BadRequestException('Este instructor ya tiene un usuario vinculado');
    }
    const existente = await this.prisma.usuario.findUnique({ where: { email: dto.email } });
    if (existente) throw new BadRequestException('Ya existe un usuario con ese email');

    const passwordHash = await this.auth.hashPassword(dto.password);
    const usuario = await this.prisma.usuario.create({
      data: {
        email: dto.email,
        nombre: dto.nombre?.trim() || instructor.nombre,
        rol: Rol.INSTRUCTOR,
        passwordHash,
        academiaId: instructor.academiaId,
      },
    });
    return this.prisma.instructor.update({
      where: { id },
      data: { usuarioId: usuario.id },
      include: { usuario: { select: usuarioVinculadoSelect } },
    });
  }

  /** Desvincula el usuario del instructor (no borra el Usuario, solo rompe el vínculo). */
  async desvincularUsuario(id: string, academiaId: string | null) {
    const instructor = await this.findOne(id, academiaId);
    if (!instructor.usuarioId) throw new BadRequestException('Este instructor no tiene usuario vinculado');
    return this.prisma.instructor.update({
      where: { id },
      data: { usuarioId: null },
      include: { usuario: { select: usuarioVinculadoSelect } },
    });
  }

  /** Horas acumuladas de clases COMPLETADAS en un rango de fechas, para el módulo de reportes. */
  async horasEnRango(instructorId: string, desde: Date, hasta: Date) {
    const clases = await this.prisma.clase.findMany({
      where: { instructorId, estado: 'COMPLETADA', horaInicio: { gte: desde, lte: hasta } },
    });
    const minutos = clases.reduce((acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000, 0);
    return { instructorId, clases: clases.length, horas: Math.round((minutos / 60) * 100) / 100 };
  }
}
