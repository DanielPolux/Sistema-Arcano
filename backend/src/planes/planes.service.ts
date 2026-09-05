import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Plan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';

@Injectable()
export class PlanesService {
  constructor(private prisma: PrismaService) {}

  // Agrega el total de horas (no se guarda en BD, se deriva para no duplicar el dato).
  private conTotalHoras(plan: Plan) {
    return { ...plan, totalHoras: plan.horasViaPublica + plan.horasCircuito };
  }

  create(dto: CreatePlanDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.plan
      .create({
        data: {
          nombre: dto.nombre,
          descripcion: dto.descripcion,
          horasViaPublica: dto.horasViaPublica,
          horasCircuito: dto.horasCircuito,
          precio: dto.precio,
          serviciosIncluidos: dto.serviciosIncluidos ?? [],
          academiaId: dto.academiaId,
        },
      })
      .then((p) => this.conTotalHoras(p));
  }

  async findAll(academiaId: string | null) {
    const planes = await this.prisma.plan.findMany({
      where: academiaId ? { academiaId } : undefined,
      orderBy: { nombre: 'asc' },
    });
    return planes.map((p) => this.conTotalHoras(p));
  }

  async findOne(id: string, academiaId: string | null) {
    const plan = await this.prisma.plan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    if (academiaId && plan.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a este plan');
    }
    return this.conTotalHoras(plan);
  }

  async update(id: string, academiaId: string | null, dto: UpdatePlanDto) {
    const actual = await this.findOne(id, academiaId);
    const cambiaHoras =
      (dto.horasViaPublica !== undefined &&
        dto.horasViaPublica !== actual.horasViaPublica) ||
      (dto.horasCircuito !== undefined &&
        dto.horasCircuito !== actual.horasCircuito);
    if (
      cambiaHoras &&
      (await this.prisma.inscripcion.count({ where: { planId: id } }))
    ) {
      throw new BadRequestException(
        'Este plan ya tiene inscripciones. Crea un nuevo plan para ofrecer otras horas; las horas contratadas deben conservarse.',
      );
    }
    const plan = await this.prisma.plan.update({ where: { id }, data: dto });
    return this.conTotalHoras(plan);
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.plan.update({ where: { id }, data: { activo: false } });
  }
}
