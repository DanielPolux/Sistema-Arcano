import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Rol } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { ReportesService } from './reportes.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
@Controller('reportes')
export class ReportesController {
  constructor(private service: ReportesService) {}

  @Get('resumen')
  resumen(@CurrentUser() user: JwtPayload, @Query('academiaId') academiaIdQuery?: string) {
    const academiaId = user.rol === Rol.SUPER_ADMIN ? (academiaIdQuery ?? null) : user.academiaId;
    return this.service.resumen(academiaId);
  }

  @Get('horas-instructores')
  horasPorInstructor(
    @CurrentUser() user: JwtPayload,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('instructorId') instructorId?: string,
    @Query('vehiculoId') vehiculoId?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId = user.rol === Rol.SUPER_ADMIN ? (academiaIdQuery ?? null) : user.academiaId;
    return this.service.horasPorInstructor(academiaId, new Date(desde), new Date(hasta), { instructorId, vehiculoId });
  }

  @Get('uso-vehiculos')
  usoPorVehiculo(
    @CurrentUser() user: JwtPayload,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('instructorId') instructorId?: string,
    @Query('vehiculoId') vehiculoId?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId = user.rol === Rol.SUPER_ADMIN ? (academiaIdQuery ?? null) : user.academiaId;
    return this.service.usoPorVehiculo(academiaId, new Date(desde), new Date(hasta), { instructorId, vehiculoId });
  }

  @Get('ocupacion-semanal')
  ocupacionSemanal(
    @CurrentUser() user: JwtPayload,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('instructorId') instructorId?: string,
    @Query('vehiculoId') vehiculoId?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId = user.rol === Rol.SUPER_ADMIN ? (academiaIdQuery ?? null) : user.academiaId;
    return this.service.ocupacionSemanal(academiaId, new Date(desde), new Date(hasta), { instructorId, vehiculoId });
  }
}
