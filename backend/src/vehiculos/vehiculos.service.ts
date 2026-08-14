import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVehiculoDto } from './dto/create-vehiculo.dto';
import { UpdateVehiculoDto } from './dto/update-vehiculo.dto';

@Injectable()
export class VehiculosService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateVehiculoDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.vehiculo.create({ data: { ...dto, academiaId: dto.academiaId } });
  }

  findAll(academiaId: string | null) {
    return this.prisma.vehiculo.findMany({
      where: academiaId ? { academiaId } : undefined,
      include: { instructor: { select: { id: true, nombre: true } } },
      orderBy: { placa: 'asc' },
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const vehiculo = await this.prisma.vehiculo.findUnique({
      where: { id },
      include: { instructor: { select: { id: true, nombre: true } } },
    });
    if (!vehiculo) throw new NotFoundException('Vehículo no encontrado');
    if (academiaId && vehiculo.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a este vehículo');
    }
    return vehiculo;
  }

  async update(id: string, academiaId: string | null, dto: UpdateVehiculoDto) {
    await this.findOne(id, academiaId);
    return this.prisma.vehiculo.update({ where: { id }, data: dto });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.vehiculo.update({ where: { id }, data: { activo: false } });
  }
}
