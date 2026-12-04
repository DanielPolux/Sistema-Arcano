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
import { CategoriasLicenciaService } from './categorias-licencia.service';
import { CreateCategoriaLicenciaDto } from './dto/create-categoria-licencia.dto';
import { UpdateCategoriaLicenciaDto } from './dto/update-categoria-licencia.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
@Controller('catalogos/categorias-licencia')
export class CategoriasLicenciaController {
  constructor(private service: CategoriasLicenciaService) {}

  @Post()
  create(
    @Body() dto: CreateCategoriaLicenciaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    if (user.rol === Rol.ADMIN_ACADEMIA) dto.academiaId = user.academiaId!;
    return this.service.create(dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('academiaId') academiaId?: string,
  ) {
    if (user.rol === Rol.SUPER_ADMIN)
      return this.service.findAll(academiaId ?? null);
    return this.service.findAll(user.academiaId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoriaLicenciaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.update(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
      dto,
    );
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }
}
