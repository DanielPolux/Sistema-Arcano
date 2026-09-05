import { FiltrosEvaluacionesDto } from './dto/filtros-evaluaciones.dto';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Rol } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import { EvaluacionesService } from './evaluaciones.service';
import { CreateEvaluacionDto } from './dto/create-evaluacion.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('evaluaciones')
export class EvaluacionesController {
  constructor(
    private service: EvaluacionesService,
    private prisma: PrismaService,
  ) {}

  // El instructor evalúa al marcar la clase como completada; admin/dueño pueden corregir cualquiera.
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR)
  @Post()
  async upsert(
    @Body() dto: CreateEvaluacionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const academiaId = user.rol === Rol.SUPER_ADMIN ? null : user.academiaId;

    let instructorIdRestriccion: string | undefined;
    if (user.rol === Rol.INSTRUCTOR) {
      const instructor = await this.prisma.instructor.findUnique({
        where: { usuarioId: user.sub },
      });
      if (!instructor)
        throw new ForbiddenException(
          'No hay un instructor vinculado a este usuario',
        );
      instructorIdRestriccion = instructor.id;
    }

    return this.service.upsert(academiaId, dto, instructorIdRestriccion, user);
  }

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR)
  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() filtros: FiltrosEvaluacionesDto,
  ) {
    const academiaId =
      user.rol === Rol.SUPER_ADMIN
        ? (filtros.academiaId ?? null)
        : user.academiaId;
    return this.service.findAll(academiaId, filtros, user);
  }
}
