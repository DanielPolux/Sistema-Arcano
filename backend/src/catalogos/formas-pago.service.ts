import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateFormaPagoDto } from './dto/create-forma-pago.dto';
import { UpdateFormaPagoDto } from './dto/update-forma-pago.dto';
import { FORMAS_PAGO_DEFECTO } from './catalogos-defecto';

@Injectable()
export class FormasPagoService {
  constructor(private prisma: PrismaService) {}

  /** Siembra el catálogo por defecto para una academia recién creada. */
  sembrarDefecto(academiaId: string) {
    return this.prisma.formaPago.createMany({
      data: FORMAS_PAGO_DEFECTO.map((f) => ({ ...f, academiaId })),
    });
  }

  create(dto: CreateFormaPagoDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.formaPago.create({
      data: { ...dto, academiaId: dto.academiaId },
    });
  }

  findAll(academiaId: string | null) {
    return this.prisma.formaPago.findMany({
      where: academiaId ? { academiaId } : undefined,
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const formaPago = await this.prisma.formaPago.findUnique({ where: { id } });
    if (!formaPago) throw new NotFoundException('Forma de pago no encontrada');
    if (academiaId && formaPago.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta forma de pago');
    }
    return formaPago;
  }

  async update(id: string, academiaId: string | null, dto: UpdateFormaPagoDto) {
    await this.findOne(id, academiaId);
    return this.prisma.formaPago.update({ where: { id }, data: dto });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.formaPago.update({
      where: { id },
      data: { activo: false },
    });
  }
}
