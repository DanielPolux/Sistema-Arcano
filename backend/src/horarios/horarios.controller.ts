import {
  BadRequestException,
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
import { PrismaService } from '../prisma/prisma.service';
import { HorariosService } from './horarios.service';
import { CreateClaseDto } from './dto/create-clase.dto';
import { UpdateClaseDto } from './dto/update-clase.dto';
import { AgendarRapidoDto } from './dto/agendar-rapido.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('horarios')
export class HorariosController {
  constructor(
    private service: HorariosService,
    private prisma: PrismaService,
  ) {}

  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post()
  create(@Body() dto: CreateClaseDto, @CurrentUser() user: JwtPayload) {
    if (user.rol === Rol.ADMIN_ACADEMIA) dto.academiaId = user.academiaId!;
    return this.service.create(dto);
  }

  // Agendado rápido desde la ficha del alumno: sin elegir instructor, se auto-asigna
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Post('agendar-rapido')
  agendarRapido(
    @Body() dto: AgendarRapidoDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const academiaId =
      user.rol === Rol.ADMIN_ACADEMIA ? user.academiaId! : dto.academiaId;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    return this.service.agendarRapido(academiaId, dto);
  }

  // Bloques libres de N minutos para un alumno en un día — alimenta el agendado rápido
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Get('huecos')
  huecos(
    @CurrentUser() user: JwtPayload,
    @Query('alumnoId') alumnoId: string,
    @Query('fecha') fecha: string,
    @Query('duracionMinutos') duracionMinutos = '120',
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId =
      user.rol === Rol.ADMIN_ACADEMIA ? user.academiaId! : academiaIdQuery;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    return this.service.huecosDisponibles(
      academiaId,
      alumnoId,
      new Date(fecha),
      Number(duracionMinutos),
    );
  }

  // Alimenta el <select> de horario del formulario de alta/edición: de las horas de inicio
  // válidas, cuáles están libres para el alumno/instructor/vehículo ya elegidos ese día.
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Get('bloques-libres')
  bloquesLibres(
    @CurrentUser() user: JwtPayload,
    @Query('fecha') fecha: string,
    @Query('alumnoId') alumnoId?: string,
    @Query('instructorId') instructorId?: string,
    @Query('vehiculoId') vehiculoId?: string,
    @Query('excluirClaseId') excluirClaseId?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId =
      user.rol === Rol.ADMIN_ACADEMIA ? user.academiaId! : academiaIdQuery;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    return this.service.bloquesLibres(
      academiaId,
      new Date(fecha),
      { alumnoId, instructorId, vehiculoId },
      excluirClaseId,
    );
  }

  // Alimenta los selectores de instructor y vehículo del formulario: cuáles ya están ocupados en el
  // bloque de 2h que empieza en `horaInicio` (ISO), para mostrar solo los libres.
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Get('recursos-ocupados')
  recursosOcupados(
    @CurrentUser() user: JwtPayload,
    @Query('horaInicio') horaInicio: string,
    @Query('excluirClaseId') excluirClaseId?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId =
      user.rol === Rol.ADMIN_ACADEMIA ? user.academiaId! : academiaIdQuery;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    const inicio = new Date(horaInicio);
    if (Number.isNaN(inicio.getTime()))
      throw new BadRequestException('horaInicio inválida');
    return this.service.recursosOcupados(academiaId, inicio, excluirClaseId);
  }

  // Formulario de Horarios, check "Alumno libre": al escribir el celular, si ya existe ese alumno
  // libre devuelve su nombre y su pedido abierto (cuántas clases le quedan por agendar).
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA)
  @Get('alumno-libre')
  alumnoLibre(
    @CurrentUser() user: JwtPayload,
    @Query('telefono') telefono = '',
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    const academiaId =
      user.rol === Rol.ADMIN_ACADEMIA ? user.academiaId! : academiaIdQuery;
    if (!academiaId) throw new ForbiddenException('academiaId requerido');
    return this.service.alumnoLibrePorTelefono(academiaId, telefono);
  }

  // Vista principal del calendario semanal (grilla de los 7 días, 6am-8pm) que consume el frontend
  @Get('semana')
  async findSemana(
    @CurrentUser() user: JwtPayload,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('instructorId') instructorId?: string,
    @Query('alumnoId') alumnoId?: string,
    @Query('academiaId') academiaIdQuery?: string,
  ) {
    let academiaId: string | null =
      user.rol === Rol.SUPER_ADMIN
        ? (academiaIdQuery ?? null)
        : user.academiaId;
    let alumnoFiltro = alumnoId;

    // Un alumno solo puede ver su propio horario, nunca el de otros
    if (user.rol === Rol.ALUMNO) {
      const alumno = await this.prisma.alumno.findUnique({
        where: { usuarioId: user.sub },
      });
      if (!alumno)
        throw new ForbiddenException(
          'No hay un alumno vinculado a este usuario',
        );
      alumnoFiltro = alumno.id;
    }

    return this.service.findSemana(
      academiaId,
      new Date(desde),
      new Date(hasta),
      {
        instructorId,
        alumnoId: alumnoFiltro,
      },
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
    );
  }

  // Admin agenda/reprograma; instructor puede marcar asistencia (estado) de sus propias clases
  @Roles(Rol.SUPER_ADMIN, Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR)
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateClaseDto,
    @CurrentUser() user: JwtPayload,
  ) {
    let instructorId: string | undefined;
    if (user.rol === Rol.INSTRUCTOR) {
      const instructor = await this.prisma.instructor.findUnique({
        where: { usuarioId: user.sub },
      });
      if (
        !instructor ||
        Object.keys(dto).some(
          (k) => !['estado', 'notas', 'evaluacion'].includes(k),
        )
      ) {
        throw new ForbiddenException(
          'Solo puedes registrar asistencia y evaluación de tus clases',
        );
      }
      instructorId = instructor.id;
    }
    return this.service.update(
      id,
      user.rol === Rol.SUPER_ADMIN ? null : user.academiaId,
      dto,
      instructorId,
      user,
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
