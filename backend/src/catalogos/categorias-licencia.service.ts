import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoriaLicenciaDto } from './dto/create-categoria-licencia.dto';
import { UpdateCategoriaLicenciaDto } from './dto/update-categoria-licencia.dto';
import { CATEGORIAS_LICENCIA_DEFECTO } from './catalogos-defecto';

@Injectable()
export class CategoriasLicenciaService {
  constructor(private prisma: PrismaService) {}

  /** Siembra el catálogo por defecto para una academia recién creada. */
  sembrarDefecto(academiaId: string) {
    return this.prisma.categoriaLicencia.createMany({
      data: CATEGORIAS_LICENCIA_DEFECTO.map((c) => ({ ...c, academiaId })),
    });
  }

  create(dto: CreateCategoriaLicenciaDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    return this.prisma.categoriaLicencia.create({
      data: { ...dto, academiaId: dto.academiaId },
    });
  }

  findAll(academiaId: string | null) {
    return this.prisma.categoriaLicencia.findMany({
      where: academiaId ? { academiaId } : undefined,
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const categoria = await this.prisma.categoriaLicencia.findUnique({
      where: { id },
    });
    if (!categoria)
      throw new NotFoundException('Categoría de licencia no encontrada');
    if (academiaId && categoria.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta categoría');
    }
    return categoria;
  }

  async update(
    id: string,
    academiaId: string | null,
    dto: UpdateCategoriaLicenciaDto,
  ) {
    await this.findOne(id, academiaId);
    return this.prisma.categoriaLicencia.update({ where: { id }, data: dto });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    return this.prisma.categoriaLicencia.update({
      where: { id },
      data: { activo: false },
    });
  }
}
