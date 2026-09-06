import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Rol } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { ProgramacionService } from './programacion.service';
import { programacionPdf } from './programacion-pdf';

@Controller('reportes/programacion')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
export class ProgramacionController {
  constructor(private service: ProgramacionService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  generar(
    @CurrentUser() user: JwtPayload,
    @Query('fecha') fecha: string,
    @Query('academiaId') academiaId?: string,
  ) {
    return this.service.generar(user, fecha, academiaId);
  }
  @Get(':id/pdf')
  @Header('Cache-Control', 'no-store')
  async pdf(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Query('instructorId') instructorId?: string,
  ) {
    const dato = this.service.obtener(user, id, instructorId);
    return new StreamableFile(await programacionPdf(dato), {
      type: 'application/pdf',
      disposition: `attachment; filename="Programacion-${dato.fecha}.pdf"`,
    });
  }
}
