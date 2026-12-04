import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Rol } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';

@Injectable()
export class UsuariosService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
  ) {}

  async create(dto: CreateUsuarioDto) {
    if (dto.rol !== Rol.SUPER_ADMIN && !dto.academiaId) {
      throw new BadRequestException('academiaId es requerido para este rol');
    }

    const passwordHash = await this.auth.hashPassword(dto.password);
    return this.prisma.usuario.create({
      data: {
        email: dto.email,
        nombre: dto.nombre,
        rol: dto.rol,
        passwordHash,
        academiaId: dto.rol === Rol.SUPER_ADMIN ? null : dto.academiaId,
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        rol: true,
        academiaId: true,
        activo: true,
      },
    });
  }

  // academiaId === null significa "sin filtrar" (solo SUPER_ADMIN llega así desde el controller)
  findAll(academiaId: string | null) {
    return this.prisma.usuario.findMany({
      where: academiaId ? { academiaId } : undefined,
      select: {
        id: true,
        email: true,
        nombre: true,
        rol: true,
        academiaId: true,
        activo: true,
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async findOne(id: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        nombre: true,
        rol: true,
        academiaId: true,
        activo: true,
      },
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado');
    return usuario;
  }

  async update(id: string, dto: UpdateUsuarioDto) {
    await this.findOne(id);
    return this.prisma.usuario.update({
      where: { id },
      data: dto,
      select: {
        id: true,
        email: true,
        nombre: true,
        rol: true,
        academiaId: true,
        activo: true,
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.usuario.update({
      where: { id },
      data: { activo: false },
    });
  }
}
