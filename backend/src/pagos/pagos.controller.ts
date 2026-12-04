import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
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
import { PagosService } from './pagos.service';
import { CreatePagoDto } from './dto/create-pago.dto';
import { fechaPago } from './fecha-pago';
import { BadRequestException } from '@nestjs/common';
import { Header, StreamableFile } from '@nestjs/common';
import { comprobantePago } from './comprobante-pago';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
@Controller('pagos')
export class PagosController {
  constructor(private service: PagosService) {}

  @Get(':id/comprobante')
  @Header('Cache-Control', 'no-store')
  async comprobante(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    if (user.rol !== Rol.SUPER_ADMIN && !user.academiaId)
      throw new ForbiddenException('Academia requerida');
    const pago = await this.service.obtenerComprobante(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
    return new StreamableFile(await comprobantePago(pago), {
      type: 'application/pdf',
      disposition: `attachment; filename="Pago-${pago.id}.pdf"`,
    });
  }

  @Post()
  registrar(@Body() dto: CreatePagoDto, @CurrentUser() user: JwtPayload) {
    if (user.rol === Rol.ADMIN_ACADEMIA) dto.academiaId = user.academiaId!;
    const academiaId = dto.academiaId;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    return this.service.registrar(academiaId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('alumnoId') alumnoId?: string,
    @Query('inscripcionId') inscripcionId?: string,
    @Query('formaPagoId') formaPagoId?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId =
      user.rol === Rol.SUPER_ADMIN
        ? (academiaIdQuery ?? null)
        : user.academiaId;
    const inicio = desde ? fechaPago(desde) : undefined;
    const fin = hasta ? fechaPago(hasta) : undefined;
    if (inicio && fin && inicio > fin)
      throw new BadRequestException('Desde debe ser anterior o igual a Hasta');
    return this.service.findAll(academiaId, {
      alumnoId,
      inscripcionId,
      formaPagoId,
      desde: inicio,
      hasta: fin,
    });
  }

  @Get('inscripcion/:inscripcionId')
  resumenPorInscripcion(
    @Param('inscripcionId') inscripcionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.resumenPorInscripcion(
      inscripcionId,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }

  @Delete(':id')
  anular(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.anular(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }
}
