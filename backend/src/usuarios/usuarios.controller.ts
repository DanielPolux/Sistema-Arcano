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
import { UsuariosService } from './usuarios.service';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
@Controller('usuarios')
export class UsuariosController {
  constructor(private service: UsuariosService) {}

  @Post()
  create(@Body() dto: CreateUsuarioDto, @CurrentUser() user: JwtPayload) {
    // Un admin de academia solo puede crear usuarios dentro de su propia academia
    if (user.rol === Rol.ADMIN_ACADEMIA) dto.academiaId = user.academiaId!;
    return this.service.create(dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('academiaId') academiaId?: string,
  ) {
    if (user.rol === Rol.ADMIN_ACADEMIA)
      return this.service.findAll(user.academiaId);
    return this.service.findAll(academiaId ?? null);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateUsuarioDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
