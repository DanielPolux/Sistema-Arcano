import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAcademiaDto } from './dto/create-academia.dto';
import { UpdateAcademiaDto } from './dto/update-academia.dto';
import { CategoriasLicenciaService } from '../catalogos/categorias-licencia.service';
import { FormasPagoService } from '../catalogos/formas-pago.service';

@Injectable()
export class AcademiasService {
  constructor(
    private prisma: PrismaService,
    private categoriasLicenciaService: CategoriasLicenciaService,
    private formasPagoService: FormasPagoService,
  ) {}

  async create(dto: CreateAcademiaDto) {
    const academia = await this.prisma.academia.create({ data: dto });
    // Sin esto, la academia recién creada no podría registrar ninguna inscripción
    // (categoria/formaPago son FK obligatorias) hasta que alguien cargue su catálogo a mano.
    await Promise.all([
      this.categoriasLicenciaService.sembrarDefecto(academia.id),
      this.formasPagoService.sembrarDefecto(academia.id),
    ]);
    return academia;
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
