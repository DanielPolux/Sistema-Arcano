import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInstructorDto } from './dto/create-instructor.dto';
import { UpdateInstructorDto } from './dto/update-instructor.dto';

@Injectable()
export class InstructoresService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateInstructorDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.instructor.create({ data: { ...dto, academiaId: dto.academiaId } });
  }

  findAll(academiaId: string | null) {
    return this.prisma.instructor.findMany({
      where: academiaId ? { academiaId } : undefined,
      orderBy: { nombre: 'asc' },
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const instructor = await this.prisma.instructor.findUnique({ where: { id } });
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

  /** Horas acumuladas de clases COMPLETADAS en un rango de fechas, para el módulo de reportes. */
  async horasEnRango(instructorId: string, desde: Date, hasta: Date) {
    const clases = await this.prisma.clase.findMany({
      where: { instructorId, estado: 'COMPLETADA', horaInicio: { gte: desde, lte: hasta } },
    });
    const minutos = clases.reduce((acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000, 0);
    return { instructorId, clases: clases.length, horas: Math.round((minutos / 60) * 100) / 100 };
  }
}
