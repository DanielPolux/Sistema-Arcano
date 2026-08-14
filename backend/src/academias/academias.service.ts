import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAcademiaDto } from './dto/create-academia.dto';
import { UpdateAcademiaDto } from './dto/update-academia.dto';

@Injectable()
export class AcademiasService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateAcademiaDto) {
    return this.prisma.academia.create({ data: dto });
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
    return this.prisma.academia.update({ where: { id }, data: { activo: false } });
  }
}
