import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAlumnoDto } from './dto/create-alumno.dto';
import { UpdateAlumnoDto } from './dto/update-alumno.dto';
import { CreateAlumnoConInscripcionDto } from './dto/create-alumno-con-inscripcion.dto';

@Injectable()
export class AlumnosService {
  constructor(private prisma: PrismaService) {}

  /**
   * Registro combinado (ver README/mockup "Ficha de inscripción"): crea el Alumno y, si se
   * completó la sección de inscripción, la Inscripcion junto con él, en una sola transacción —
   * si algo falla (p. ej. un plan que ya no pertenece a esta academia) no queda un alumno a medias.
   */
  async crearConInscripcion(academiaId: string, dto: CreateAlumnoConInscripcionDto) {
    return this.prisma.$transaction(async (tx) => {
      const alumno = await tx.alumno.create({
        data: {
          ...dto.alumno,
          academiaId,
          fechaNacimiento: dto.alumno.fechaNacimiento ? new Date(dto.alumno.fechaNacimiento) : undefined,
        },
      });

      if (!dto.inscripcion) {
        return { alumno, inscripcion: null };
      }

      const { planId, categoriaId, formaPagoId } = dto.inscripcion;
      const [plan, categoria, formaPago] = await Promise.all([
        tx.plan.findUnique({ where: { id: planId } }),
        tx.categoriaLicencia.findUnique({ where: { id: categoriaId } }),
        tx.formaPago.findUnique({ where: { id: formaPagoId } }),
      ]);
      if (!plan || plan.academiaId !== academiaId) throw new BadRequestException('Plan inválido para esta academia');
      if (!categoria || categoria.academiaId !== academiaId) {
        throw new BadRequestException('Categoría de licencia inválida para esta academia');
      }
      if (!formaPago || formaPago.academiaId !== academiaId) {
        throw new BadRequestException('Forma de pago inválida para esta academia');
      }

      const inscripcion = await tx.inscripcion.create({
        data: {
          academiaId,
          alumnoId: alumno.id,
          planId,
          categoriaId,
          formaPagoId,
          fechaInicio: new Date(dto.inscripcion.fechaInicio),
          monto: dto.inscripcion.monto,
          estadoPago: dto.inscripcion.estadoPago,
          fechaPago: dto.inscripcion.fechaPago ? new Date(dto.inscripcion.fechaPago) : undefined,
          notas: dto.inscripcion.notas,
        },
        include: {
          plan: { select: { id: true, nombre: true } },
          categoria: { select: { id: true, nombre: true } },
          formaPago: { select: { id: true, nombre: true } },
        },
      });

      return { alumno, inscripcion };
    });
  }

  create(dto: CreateAlumnoDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.alumno.create({
      data: {
        ...dto,
        academiaId: dto.academiaId,
        fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : undefined,
      },
    });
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
    return this.prisma.alumno.update({
      where: { id },
      data: { ...dto, fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : undefined },
    });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.alumno.update({ where: { id }, data: { activo: false } });
  }
}
