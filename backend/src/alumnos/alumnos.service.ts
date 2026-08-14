import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAlumnoDto } from './dto/create-alumno.dto';
import { UpdateAlumnoDto } from './dto/update-alumno.dto';

@Injectable()
export class AlumnosService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateAlumnoDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.alumno.create({ data: { ...dto, academiaId: dto.academiaId } });
  }

  // academiaId === null solo lo puede pedir SUPER_ADMIN (ver todas las academias)
  findAll(academiaId: string | null) {
    return this.prisma.alumno.findMany({
      where: academiaId ? { academiaId } : undefined,
      orderBy: { nombre: 'asc' },
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const alumno = await this.prisma.alumno.findUnique({ where: { id } });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    if (academiaId && alumno.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a este alumno');
    }
    return alumno;
  }

  async update(id: string, academiaId: string | null, dto: UpdateAlumnoDto) {
    await this.findOne(id, academiaId);
    return this.prisma.alumno.update({ where: { id }, data: dto });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.alumno.update({ where: { id }, data: { activo: false } });
  }
}
