import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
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
import { AlumnosService } from './alumnos.service';
import { CreateAlumnoDto } from './dto/create-alumno.dto';
import { UpdateAlumnoDto } from './dto/update-alumno.dto';
import { CreateAlumnoConInscripcionDto } from './dto/create-alumno-con-inscripcion.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('alumnos')
export class AlumnosController {
  constructor(private service: AlumnosService) {}

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post()
  create(@Body() dto: CreateAlumnoDto, @CurrentUser() user: JwtPayload) {
    if (user.rol === Rol.ADMIN_ACADEMIA) dto.academiaId = user.academiaId!;
    return this.service.create(dto);
  }

  // Registro combinado desde el modal "+ Nuevo alumno": alumno + (opcional) su primera inscripción.
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post('con-inscripcion')
  crearConInscripcion(
    @Body() dto: CreateAlumnoConInscripcionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    if (user.rol === Rol.ADMIN_ACADEMIA)
      dto.alumno.academiaId = user.academiaId!;
    const academiaId = dto.alumno.academiaId;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    return this.service.crearConInscripcion(academiaId, dto);
  }

  // Instructores también pueden consultar la lista/ficha de alumnos de su academia
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR)
  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('academiaId') academiaId?: string,
  ) {
    if (user.rol === Rol.SUPER_ADMIN)
      return this.service.findAll(academiaId ?? null);
    return this.service.findAll(user.academiaId);
  }

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR)
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAlumnoDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.update(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
      dto,
    );
  }

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }
}
