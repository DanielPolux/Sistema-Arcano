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
import { VehiculosService } from './vehiculos.service';
import { CreateVehiculoDto } from './dto/create-vehiculo.dto';
import { UpdateVehiculoDto } from './dto/update-vehiculo.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('vehiculos')
export class VehiculosController {
  constructor(private service: VehiculosService) {}

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post()
  create(@Body() dto: CreateVehiculoDto, @CurrentUser() user: JwtPayload) {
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

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateVehiculoDto,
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
