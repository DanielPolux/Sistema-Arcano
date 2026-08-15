import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EstadoClase, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClaseDto } from './dto/create-clase.dto';
import { UpdateClaseDto } from './dto/update-clase.dto';
import { AgendarRapidoDto } from './dto/agendar-rapido.dto';

// Bloques fijos de 2 horas en los que se puede dictar una clase — no hay franjas libres entre
// medio, solo se puede empezar en una de estas horas (nótese el hueco de 13 a 14 = refrigerio).
const HORAS_INICIO_VALIDAS = [7, 9, 11, 14, 16];
const DURACION_BLOQUE_MINUTOS = 120;

function formatoHora12(hora: number): string {
  const periodo = hora < 12 ? 'am' : 'pm';
  const hora12 = hora % 12 === 0 ? 12 : hora % 12;
  return `${hora12}:00${periodo}`;
}

const INCLUDE_RELACIONES = {
  alumno: { select: { id: true, nombre: true } },
  instructor: { select: { id: true, nombre: true } },
  vehiculo: { select: { id: true, placa: true } },
} satisfies Prisma.ClaseInclude;

function seTraslapan(aInicio: Date, aFin: Date, bInicio: Date, bFin: Date): boolean {
  return aInicio < bFin && aFin > bInicio;
}

function inicioDeSemana(fecha: Date): Date {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  const dia = d.getDay();
  const diff = d.getDate() - dia + (dia === 0 ? -6 : 1); // lunes de esta semana
  d.setDate(diff);
  return d;
}

@Injectable()
export class HorariosService {
  constructor(private prisma: PrismaService) {}

  /**
   * Valida que la clase caiga lunes-sábado y en uno de los bloques fijos de 2 horas
   * (HORAS_INICIO_VALIDAS) — no se agenda a cualquier hora suelta, solo en esos horarios.
   */
  private validarHorarioLaboral(horaInicio: Date, horaFin: Date) {
    if (horaInicio >= horaFin) {
      throw new BadRequestException('horaInicio debe ser antes que horaFin');
    }
    const dia = horaInicio.getDay(); // 0 = domingo
    if (dia === 0) {
      throw new BadRequestException('Las clases solo se programan de lunes a sábado');
    }
    const duracionMinutos = (horaFin.getTime() - horaInicio.getTime()) / 60000;
    const esHoraValida = horaInicio.getMinutes() === 0 && HORAS_INICIO_VALIDAS.includes(horaInicio.getHours());
    if (!esHoraValida || duracionMinutos !== DURACION_BLOQUE_MINUTOS) {
      throw new BadRequestException(
        `Las clases se agendan en bloques fijos de 2 horas, empezando a las ${HORAS_INICIO_VALIDAS.map(formatoHora12).join(', ')}`,
      );
    }
  }

  /**
   * Rechaza agendar/mover una clase a un horario que ya pasó. Mismo criterio que
   * huecosDisponibles (ver "ahora" más abajo): se compara contra la hora actual real, no solo
   * la fecha, para no dejar agendar una clase a las 9am si ya son las 10am de hoy.
   * No se mete dentro de validarHorarioLaboral porque esa se corre también al reenviar sin
   * cambios el horario de una clase existente al editar otros campos (notas, instructor) —
   * y una clase ya pasada debe poder seguir editándose mientras no se la reprograme.
   */
  private rechazarSiEsPasado(horaInicio: Date) {
    if (horaInicio < new Date()) {
      throw new BadRequestException('No se pueden programar clases en una fecha u hora que ya pasó');
    }
  }

  /** Revisa que instructor/vehículo/alumno no tengan ya una clase que se traslape con el rango dado. */
  private async validarSinTraslape(
    params: { instructorId: string; vehiculoId?: string; alumnoId: string; horaInicio: Date; horaFin: Date },
    excluirClaseId?: string,
  ) {
    const overlapWhere = (campo: 'instructorId' | 'vehiculoId' | 'alumnoId', valor: string) => ({
      [campo]: valor,
      estado: { not: EstadoClase.CANCELADA },
      ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
      horaInicio: { lt: params.horaFin },
      horaFin: { gt: params.horaInicio },
    });

    const [chocaInstructor, chocaAlumno, chocaVehiculo] = await Promise.all([
      this.prisma.clase.findFirst({ where: overlapWhere('instructorId', params.instructorId) }),
      this.prisma.clase.findFirst({ where: overlapWhere('alumnoId', params.alumnoId) }),
      params.vehiculoId
        ? this.prisma.clase.findFirst({ where: overlapWhere('vehiculoId', params.vehiculoId) })
        : Promise.resolve(null),
    ]);

    if (chocaInstructor) throw new BadRequestException('El instructor ya tiene una clase en ese horario');
    if (chocaAlumno) throw new BadRequestException('El alumno ya tiene una clase en ese horario');
    if (chocaVehiculo) throw new BadRequestException('El vehículo ya está asignado en ese horario');
  }

  async create(dto: CreateClaseDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    const horaInicio = new Date(dto.horaInicio);
    const horaFin = new Date(dto.horaFin);

    this.validarHorarioLaboral(horaInicio, horaFin);
    this.rechazarSiEsPasado(horaInicio);
    await this.validarSinTraslape({
      instructorId: dto.instructorId,
      vehiculoId: dto.vehiculoId,
      alumnoId: dto.alumnoId,
      horaInicio,
      horaFin,
    });

    return this.prisma.clase.create({
      data: {
        academiaId: dto.academiaId,
        alumnoId: dto.alumnoId,
        instructorId: dto.instructorId,
        vehiculoId: dto.vehiculoId,
        horaInicio,
        horaFin,
        tipoPractica: dto.tipoPractica,
        notas: dto.notas,
      },
      include: INCLUDE_RELACIONES,
    });
  }

  /**
   * Horas contratadas (suma de planes de inscripciones activas) vs. horas ya usadas
   * (clases COMPLETADA + PROGRAMADA, para no dejar agendar más de lo contratado).
   */
  private async calcularHorasDisponibles(alumnoId: string): Promise<{ contratadas: number; disponibles: number }> {
    const [inscripcionesActivas, clasesDelAlumno] = await Promise.all([
      this.prisma.inscripcion.findMany({
        where: { alumnoId, activo: true },
        select: { plan: { select: { horasViaPublica: true, horasCircuito: true } } },
      }),
      this.prisma.clase.findMany({
        where: { alumnoId, estado: { in: [EstadoClase.COMPLETADA, EstadoClase.PROGRAMADA] } },
        select: { horaInicio: true, horaFin: true },
      }),
    ]);

    const contratadas = inscripcionesActivas.reduce((acc, i) => acc + i.plan.horasViaPublica + i.plan.horasCircuito, 0);
    const minutosUsados = clasesDelAlumno.reduce((acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000, 0);
    return { contratadas, disponibles: contratadas - minutosUsados / 60 };
  }

  /**
   * De los bloques fijos de 2 horas (HORAS_INICIO_VALIDAS), los que están libres para un alumno
   * en un día dado: el alumno no debe tener clase ya en ese horario, y debe existir al menos un
   * instructor sin choque. Pensado para agendar desde la ficha del alumno ("dame el próximo
   * hueco de 2 horas"). `duracionMinutos` se mantiene por compatibilidad del endpoint, pero como
   * ya no hay franjas libres (solo los bloques fijos) cualquier valor que no sea 120 no tiene
   * huecos que ofrecer.
   */
  async huecosDisponibles(academiaId: string, alumnoId: string, fecha: Date, duracionMinutos: number) {
    if (duracionMinutos !== DURACION_BLOQUE_MINUTOS) return [];

    const { disponibles } = await this.calcularHorasDisponibles(alumnoId);
    if (disponibles < duracionMinutos / 60) return []; // sin plan vigente u horas agotadas

    const inicioDia = new Date(fecha);
    inicioDia.setHours(0, 0, 0, 0);
    const finDia = new Date(inicioDia);
    finDia.setDate(finDia.getDate() + 1);

    const diaSemana = inicioDia.getDay();
    if (diaSemana === 0) return []; // domingo: no hay horario laboral

    const [clasesDelDia, instructores] = await Promise.all([
      this.prisma.clase.findMany({
        where: { academiaId, horaInicio: { gte: inicioDia, lt: finDia }, estado: { not: EstadoClase.CANCELADA } },
        select: { instructorId: true, alumnoId: true, horaInicio: true, horaFin: true },
      }),
      this.prisma.instructor.findMany({ where: { academiaId, activo: true }, select: { id: true } }),
    ]);

    const ahora = new Date();
    const huecos: { horaInicio: Date; horaFin: Date; instructoresDisponibles: number }[] = [];

    for (const hora of HORAS_INICIO_VALIDAS) {
      const horaInicio = new Date(inicioDia);
      horaInicio.setHours(hora, 0, 0, 0);
      const horaFin = new Date(horaInicio.getTime() + duracionMinutos * 60000);
      if (horaInicio < ahora) continue; // no ofrecer horarios que ya pasaron

      const alumnoOcupado = clasesDelDia.some(
        (c) => c.alumnoId === alumnoId && seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin),
      );
      if (alumnoOcupado) continue;

      const instructoresDisponibles = instructores.filter(
        (i) => !clasesDelDia.some((c) => c.instructorId === i.id && seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin)),
      ).length;
      if (instructoresDisponibles === 0) continue;

      huecos.push({ horaInicio, horaFin, instructoresDisponibles });
    }

    return huecos;
  }

  /**
   * Agenda una clase para un alumno sin pedir instructor: elige automáticamente, entre los
   * instructores libres en ese horario, al que tenga menos clases programadas esa semana
   * (balanceo de carga simple).
   */
  async agendarRapido(academiaId: string, dto: AgendarRapidoDto) {
    const horaInicio = new Date(dto.horaInicio);
    const horaFin = new Date(dto.horaFin);
    this.validarHorarioLaboral(horaInicio, horaFin);
    this.rechazarSiEsPasado(horaInicio);

    const { contratadas, disponibles } = await this.calcularHorasDisponibles(dto.alumnoId);
    if (contratadas === 0) {
      throw new BadRequestException('El alumno no tiene un plan contratado vigente');
    }
    const horasSolicitadas = (horaFin.getTime() - horaInicio.getTime()) / 3600000;
    if (disponibles < horasSolicitadas) {
      const restantes = Math.max(0, Math.round(disponibles * 100) / 100);
      throw new BadRequestException(
        `El alumno no tiene suficientes horas disponibles en su plan (le quedan ${restantes} de ${contratadas})`,
      );
    }

    const chocaAlumno = await this.prisma.clase.findFirst({
      where: {
        alumnoId: dto.alumnoId,
        estado: { not: EstadoClase.CANCELADA },
        horaInicio: { lt: horaFin },
        horaFin: { gt: horaInicio },
      },
    });
    if (chocaAlumno) throw new BadRequestException('El alumno ya tiene una clase en ese horario');

    const instructores = await this.prisma.instructor.findMany({ where: { academiaId, activo: true } });
    if (instructores.length === 0) throw new BadRequestException('No hay instructores activos en esta academia');

    const ocupados = await this.prisma.clase.findMany({
      where: {
        instructorId: { in: instructores.map((i) => i.id) },
        estado: { not: EstadoClase.CANCELADA },
        horaInicio: { lt: horaFin },
        horaFin: { gt: horaInicio },
      },
      select: { instructorId: true },
    });
    const ocupadosIds = new Set(ocupados.map((o) => o.instructorId));
    const libres = instructores.filter((i) => !ocupadosIds.has(i.id));
    if (libres.length === 0) throw new BadRequestException('No hay instructores disponibles en ese horario');

    // Balanceo: prioriza al instructor con menos clases (no canceladas) esta semana
    const lunes = inicioDeSemana(horaInicio);
    const lunesSiguiente = new Date(lunes);
    lunesSiguiente.setDate(lunesSiguiente.getDate() + 7);

    const cargaSemana = await this.prisma.clase.groupBy({
      by: ['instructorId'],
      where: {
        instructorId: { in: libres.map((i) => i.id) },
        estado: { not: EstadoClase.CANCELADA },
        horaInicio: { gte: lunes, lt: lunesSiguiente },
      },
      _count: { _all: true },
    });
    const cargaPorInstructor = new Map(cargaSemana.map((c) => [c.instructorId, c._count._all]));
    libres.sort((a, b) => (cargaPorInstructor.get(a.id) ?? 0) - (cargaPorInstructor.get(b.id) ?? 0));
    const instructorElegido = libres[0];

    return this.prisma.clase.create({
      data: {
        academiaId,
        alumnoId: dto.alumnoId,
        instructorId: instructorElegido.id,
        horaInicio,
        horaFin,
        notas: dto.notas,
      },
      include: INCLUDE_RELACIONES,
    });
  }

  /** Vista principal del calendario semanal: todas las clases entre `desde` y `hasta`. */
  findSemana(
    academiaId: string | null,
    desde: Date,
    hasta: Date,
    filtros?: { instructorId?: string; alumnoId?: string },
  ) {
    return this.prisma.clase.findMany({
      where: {
        academiaId: academiaId ?? undefined,
        instructorId: filtros?.instructorId,
        alumnoId: filtros?.alumnoId,
        horaInicio: { gte: desde },
        horaFin: { lte: hasta },
      },
      include: INCLUDE_RELACIONES,
      orderBy: { horaInicio: 'asc' },
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const clase = await this.prisma.clase.findUnique({ where: { id }, include: INCLUDE_RELACIONES });
    if (!clase) throw new NotFoundException('Clase no encontrada');
    if (academiaId && clase.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta clase');
    }
    return clase;
  }

  async update(id: string, academiaId: string | null, dto: UpdateClaseDto) {
    const actual = await this.findOne(id, academiaId);

    const horaInicio = dto.horaInicio ? new Date(dto.horaInicio) : actual.horaInicio;
    const horaFin = dto.horaFin ? new Date(dto.horaFin) : actual.horaFin;

    if (dto.horaInicio || dto.horaFin) {
      // El formulario de edición reenvía horaInicio/horaFin aunque no se hayan tocado (p. ej. al
      // corregir solo las notas de una clase ya pasada) — tanto el formato (bloques fijos) como
      // el rechazo por fecha pasada solo deben aplicar cuando el horario realmente se está
      // moviendo a uno nuevo, no al reenviar el mismo. Si no, una clase con un horario "legado"
      // (de antes de que existieran los bloques fijos) quedaría imposible de editar.
      const seMueveElHorario = horaInicio.getTime() !== actual.horaInicio.getTime() || horaFin.getTime() !== actual.horaFin.getTime();
      if (seMueveElHorario) {
        this.validarHorarioLaboral(horaInicio, horaFin);
        this.rechazarSiEsPasado(horaInicio);
      }
      await this.validarSinTraslape(
        {
          instructorId: dto.instructorId ?? actual.instructorId,
          vehiculoId: dto.vehiculoId ?? actual.vehiculoId ?? undefined,
          alumnoId: dto.alumnoId ?? actual.alumnoId,
          horaInicio,
          horaFin,
        },
        id,
      );
    }

    return this.prisma.clase.update({
      where: { id },
      data: { ...dto, horaInicio, horaFin },
      include: INCLUDE_RELACIONES,
    });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    // Cancelar en lugar de borrar: conserva el historial para reportes
    return this.prisma.clase.update({ where: { id }, data: { estado: EstadoClase.CANCELADA } });
  }

  /**
   * De los cinco bloques fijos, cuáles están libres el día dado para el alumno/instructor/
   * vehículo ya elegidos en el formulario de alta/edición — alimenta el <select> de horario para
   * que ni siquiera se pueda elegir uno ocupado. A diferencia de huecosDisponibles (pensado para
   * un futuro autoservicio del alumno) esto NO valida horas contratadas: el admin puede seguir
   * agendando fuera del plan a propósito, igual que create()/update() (ver nota en ese método).
   * Un bloque se excluye si CUALQUIERA de alumno/instructor/vehículo (los que se hayan pasado)
   * ya tiene ahí una clase no cancelada. `excluirClaseId` se usa al editar, para que la clase no
   * choque consigo misma en su propio horario actual.
   */
  async bloquesLibres(
    academiaId: string,
    fecha: Date,
    filtros: { alumnoId?: string; instructorId?: string; vehiculoId?: string },
    excluirClaseId?: string,
  ): Promise<number[]> {
    const inicioDia = new Date(fecha);
    inicioDia.setHours(0, 0, 0, 0);
    if (inicioDia.getDay() === 0) return []; // domingo: no hay horario laboral
    const finDia = new Date(inicioDia);
    finDia.setDate(finDia.getDate() + 1);

    const clasesDelDia = await this.prisma.clase.findMany({
      where: {
        academiaId,
        horaInicio: { gte: inicioDia, lt: finDia },
        estado: { not: EstadoClase.CANCELADA },
        ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
      },
      select: { alumnoId: true, instructorId: true, vehiculoId: true, horaInicio: true, horaFin: true },
    });

    const ahora = new Date();
    return HORAS_INICIO_VALIDAS.filter((hora) => {
      const horaInicio = new Date(inicioDia);
      horaInicio.setHours(hora, 0, 0, 0);
      if (horaInicio < ahora) return false; // no ofrecer horarios que ya pasaron

      const horaFin = new Date(horaInicio.getTime() + DURACION_BLOQUE_MINUTOS * 60000);
      const ocupado = clasesDelDia.some((c) => {
        if (!seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin)) return false;
        return (
          (!!filtros.alumnoId && c.alumnoId === filtros.alumnoId) ||
          (!!filtros.instructorId && c.instructorId === filtros.instructorId) ||
          (!!filtros.vehiculoId && c.vehiculoId === filtros.vehiculoId)
        );
      });
      return !ocupado;
    });
  }
}
