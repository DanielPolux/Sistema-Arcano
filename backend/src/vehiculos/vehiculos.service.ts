import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVehiculoDto } from './dto/create-vehiculo.dto';
import { UpdateVehiculoDto } from './dto/update-vehiculo.dto';

@Injectable()
export class VehiculosService {
  constructor(private prisma: PrismaService) {}

  private async validarInstructor(
    instructorId: string | null | undefined,
    academiaId: string,
  ) {
    if (!instructorId) return;
    const instructor = await this.prisma.instructor.findUnique({
      where: { id: instructorId },
    });
    if (
      !instructor ||
      instructor.academiaId !== academiaId ||
      !instructor.activo
    ) {
      throw new BadRequestException(
        'Selecciona un instructor activo de esta academia',
      );
    }
  }

  async create(dto: CreateVehiculoDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    await this.validarInstructor(dto.instructorId, dto.academiaId);
    return this.prisma.vehiculo.create({
      data: { ...dto, academiaId: dto.academiaId },
    });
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
    const actual = await this.findOne(id, academiaId);
    if (
      dto.instructorId !== undefined &&
      dto.instructorId !== actual.instructorId
    ) {
      await this.validarInstructor(dto.instructorId, actual.academiaId);
    }
    return this.prisma.vehiculo.update({ where: { id }, data: dto });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.vehiculo.update({
      where: { id },
      data: { activo: false },
    });
  }
}
