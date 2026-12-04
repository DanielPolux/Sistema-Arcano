import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { IsIn } from 'class-validator';
import { Rol } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { GenerarReporteDto } from './dto/generar-reporte.dto';
import { GeneradorReportesService } from './generador-reportes.service';
import { reporteExcel, reportePdf } from './exportar-reporte';
class DescargarReporteDto {
  @IsIn(['xlsx', 'pdf']) formato: 'xlsx' | 'pdf';
}

@Controller('reportes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
export class GenerarReportesController {
  constructor(private service: GeneradorReportesService) {}
  @Get('generar')
  @Header('Cache-Control', 'no-store')
  generar(@Query() dto: GenerarReporteDto, @CurrentUser() user: JwtPayload) {
    return this.service.generar(dto, user);
  }
  @Get('descargar/:id')
  async descargar(
    @Param('id') id: string,
    @Query() dto: DescargarReporteDto,
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
  ) {
    const reporte = this.service.obtener(id, user);
    const contenido =
      dto.formato === 'xlsx'
        ? await reporteExcel(reporte)
        : await reportePdf(reporte);
    res.setHeader(
      'Content-Type',
      dto.formato === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/pdf',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="reporte-${reporte.tipo}-${reporte.generado.slice(0, 10)}.${dto.formato}"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(contenido);
  }
}
