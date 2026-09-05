import {
  Body,
  Controller,
  Delete,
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
import { InstructoresService } from './instructores.service';
import { CreateInstructorDto } from './dto/create-instructor.dto';
import { UpdateInstructorDto } from './dto/update-instructor.dto';
import { CrearUsuarioInstructorDto } from './dto/crear-usuario-instructor.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('instructores')
export class InstructoresController {
  constructor(private service: InstructoresService) {}

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post()
  create(@Body() dto: CreateInstructorDto, @CurrentUser() user: JwtPayload) {
    if (user.rol === Rol.ADMIN_ACADEMIA) dto.academiaId = user.academiaId!;
    return this.service.create(dto);
  }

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

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR)
  @Get(':id/horas')
  horas(
    @Param('id') id: string,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.horasEnRango(
      id,
      new Date(desde),
      new Date(hasta),
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateInstructorDto,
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

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post(':id/usuario')
  crearUsuario(
    @Param('id') id: string,
    @Body() dto: CrearUsuarioInstructorDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.crearUsuario(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
      dto,
    );
  }

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Delete(':id/usuario')
  desvincularUsuario(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.desvincularUsuario(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }
}
