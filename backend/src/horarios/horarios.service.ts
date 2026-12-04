import { guardarEvaluacion } from '../evaluaciones/guardar-evaluacion';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { inscripcionParaClase } from './inscripcion-clase';
import {
  buscarAlumnoLibre,
  solicitudAbierta,
  solicitudParaClase,
  validarCupoSolicitud,
} from './solicitud-libre';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoClase, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClaseDto } from './dto/create-clase.dto';
import { UpdateClaseDto } from './dto/update-clase.dto';
import { AgendarRapidoDto } from './dto/agendar-rapido.dto';

// Horario laboral: de 6am a 8pm, con un refrigerio fijo de 1 a 2pm. Toda clase dura 2 horas
// exactas, así que las horas de inicio válidas son cada hora en punto dentro de esa ventana que
// no haga que la clase se cruce con el refrigerio — se generan en vez de listarse a mano para que
// HORA_APERTURA/HORA_CIERRE/ALMUERZO_* sigan siendo la única fuente de verdad.
const HORA_APERTURA = 6; // 6:00am
const HORA_CIERRE = 20; // 8:00pm
const ALMUERZO_INICIO = 13; // 1:00pm
const ALMUERZO_FIN = 14; // 2:00pm
const DURACION_BLOQUE_MINUTOS = 120;
const DURACION_BLOQUE_HORAS = DURACION_BLOQUE_MINUTOS / 60;

function generarHorasInicioValidas(): number[] {
  const horas: number[] = [];
  for (
    let hora = HORA_APERTURA;
    hora + DURACION_BLOQUE_HORAS <= HORA_CIERRE;
    hora++
  ) {
    const finBloque = hora + DURACION_BLOQUE_HORAS;
    const cruzaRefrigerio = hora < ALMUERZO_FIN && finBloque > ALMUERZO_INICIO;
    if (!cruzaRefrigerio) horas.push(hora);
  }
  return horas;
}

const HORAS_INICIO_VALIDAS = generarHorasInicioValidas();

function formatoHora12(hora: number): string {
  const periodo = hora < 12 ? 'am' : 'pm';
  const hora12 = hora % 12 === 0 ? 12 : hora % 12;
  return `${hora12}:00${periodo}`;
}

const INCLUDE_RELACIONES = {
  inscripcion: {
    select: {
      id: true,
      nombrePlan: true,
      horasViaPublica: true,
      horasCircuito: true,
    },
  },
  alumno: { select: { id: true, nombre: true, tipo: true, telefono: true } },
  solicitudLibre: { select: { id: true, clasesSolicitadas: true } },
  instructor: { select: { id: true, nombre: true } },
  vehiculo: { select: { id: true, placa: true } },
  // Para que ClaseFormModal pueda prellenar nivel/observaciones al reabrir una clase que ya
  // tiene evaluación (p. ej. un admin corrigiéndola desde Horarios, no solo el instructor).
  evaluacion: {
    select: {
      nivel: true,
      observaciones: true,
      logros: true,
      porMejorar: true,
      proximaClase: true,
    },
  },
} satisfies Prisma.ClaseInclude;

function seTraslapan(
  aInicio: Date,
  aFin: Date,
  bInicio: Date,
  bFin: Date,
): boolean {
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
   * Valida que la clase empiece en punto dentro del horario laboral (6am-8pm, sin cruzar el
   * refrigerio de 1-2pm) y dure exactamente 2 horas — no hay bloques fijos predefinidos, cualquier
   * hora en punto de HORAS_INICIO_VALIDAS sirve. La academia trabaja los 7 días de la semana,
   * domingo incluido.
   */
  private validarHorarioLaboral(horaInicio: Date, horaFin: Date) {
    if (horaInicio >= horaFin) {
      throw new BadRequestException('horaInicio debe ser antes que horaFin');
    }
    const duracionMinutos = (horaFin.getTime() - horaInicio.getTime()) / 60000;
    const esHoraValida =
      horaInicio.getMinutes() === 0 &&
      HORAS_INICIO_VALIDAS.includes(horaInicio.getHours());
    if (!esHoraValida || duracionMinutos !== DURACION_BLOQUE_MINUTOS) {
      throw new BadRequestException(
        `Las clases duran 2 horas fijas y se agendan en punto, entre las ${formatoHora12(HORA_APERTURA)} y las ` +
          `${formatoHora12(HORA_CIERRE)}, sin cruzar el refrigerio (${formatoHora12(ALMUERZO_INICIO)} a ${formatoHora12(ALMUERZO_FIN)}). ` +
          `Horas de inicio válidas: ${HORAS_INICIO_VALIDAS.map(formatoHora12).join(', ')}`,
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
      throw new BadRequestException(
        'No se pueden programar clases en una fecha u hora que ya pasó',
      );
    }
  }

  /** Revisa que instructor/vehículo/alumno no tengan ya una clase que se traslape con el rango dado. */
  private async validarSinTraslape(
    params: {
      instructorId: string;
      vehiculoId?: string;
      alumnoId?: string; // ausente para un alumno libre nuevo: todavía no tiene clases
      horaInicio: Date;
      horaFin: Date;
    },
    excluirClaseId?: string,
  ) {
    const overlapWhere = (
      campo: 'instructorId' | 'vehiculoId' | 'alumnoId',
      valor: string,
    ) => ({
      [campo]: valor,
      estado: { not: EstadoClase.CANCELADA },
      ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
      horaInicio: { lt: params.horaFin },
      horaFin: { gt: params.horaInicio },
    });

    const [chocaInstructor, chocaAlumno, chocaVehiculo] = await Promise.all([
      this.prisma.clase.findFirst({
        where: overlapWhere('instructorId', params.instructorId),
      }),
      params.alumnoId
        ? this.prisma.clase.findFirst({
            where: overlapWhere('alumnoId', params.alumnoId),
          })
        : Promise.resolve(null),
      params.vehiculoId
        ? this.prisma.clase.findFirst({
            where: overlapWhere('vehiculoId', params.vehiculoId),
          })
        : Promise.resolve(null),
    ]);

    if (chocaInstructor)
      throw new BadRequestException(
        'El instructor ya tiene una clase en ese horario',
      );
    if (chocaAlumno)
      throw new BadRequestException(
        'El alumno ya tiene una clase en ese horario',
      );
    if (chocaVehiculo)
      throw new BadRequestException(
        'El vehículo ya está asignado en ese horario',
      );
  }

  async create(dto: CreateClaseDto) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    const academiaId = dto.academiaId;
    if (!!dto.alumnoId === !!dto.alumnoLibre)
      throw new BadRequestException(
        'Indica un alumno registrado o los datos de un alumno libre (uno de los dos)',
      );
    const horaInicio = new Date(dto.horaInicio);
    const horaFin = new Date(dto.horaFin);

    this.validarHorarioLaboral(horaInicio, horaFin);
    this.rechazarSiEsPasado(horaInicio);

    // Un alumno libre que vuelve (mismo celular) también tiene que pasar el control de traslape.
    const alumnoId = dto.alumnoLibre
      ? (
          await buscarAlumnoLibre(
            this.prisma,
            academiaId,
            dto.alumnoLibre.telefono,
          )
        )?.id
      : dto.alumnoId;
    await this.validarSinTraslape({
      instructorId: dto.instructorId,
      vehiculoId: dto.vehiculoId,
      alumnoId,
      horaInicio,
      horaFin,
    });

    const { alumnoLibre, ...datos } = dto;
    return this.prisma.$transaction(async (tx) => {
      // Alumno libre: sin inscripción — la clase descuenta de su SolicitudLibre (que limita
      // cuántas clases pidió). Alumno regular: descuenta horas de su inscripción, como siempre.
      const reserva = alumnoLibre
        ? {
            inscripcionId: null,
            ...(await solicitudParaClase(tx, { academiaId, ...alumnoLibre })),
          }
        : {
            alumnoId: datos.alumnoId!,
            solicitudLibreId: null,
            inscripcionId: await inscripcionParaClase(tx, {
              ...datos,
              alumnoId: datos.alumnoId!,
              academiaId,
              horaInicio,
              horaFin,
            }),
          };
      return tx.clase.create({
        data: {
          academiaId,
          ...reserva,
          instructorId: dto.instructorId,
          vehiculoId: dto.vehiculoId,
          horaInicio,
          horaFin,
          tipoPractica: dto.tipoPractica,
          notas: dto.notas,
        },
        include: INCLUDE_RELACIONES,
      });
    });
  }

  /**
   * Para el formulario de Horarios: al escribir el celular de un alumno libre, si ya existe se
   * muestra su nombre y cuántas clases le quedan de su pedido abierto (si tiene uno).
   */
  async alumnoLibrePorTelefono(academiaId: string, telefono: string) {
    const alumno = await buscarAlumnoLibre(this.prisma, academiaId, telefono);
    if (!alumno) return { alumno: null, solicitudAbierta: null };
    return {
      alumno,
      solicitudAbierta: await solicitudAbierta(this.prisma, alumno.id),
    };
  }

  /**
   * Horas contratadas (suma de planes de inscripciones activas) vs. horas ya usadas
   * (clases COMPLETADA + PROGRAMADA, para no dejar agendar más de lo contratado).
   */
  private async calcularHorasDisponibles(
    alumnoId: string,
  ): Promise<{ contratadas: number; disponibles: number }> {
    const [inscripcionesActivas, clasesDelAlumno] = await Promise.all([
      this.prisma.inscripcion.findMany({
        where: { alumnoId, activo: true },
        select: {
          horasViaPublica: true,
          horasCircuito: true,
        },
      }),
      this.prisma.clase.findMany({
        where: {
          alumnoId,
          estado: { in: [EstadoClase.COMPLETADA, EstadoClase.PROGRAMADA] },
          inscripcion: { estado: 'ACTIVA', activo: true },
        },
        select: { horaInicio: true, horaFin: true },
      }),
    ]);

    const contratadas = inscripcionesActivas.reduce(
      (acc, i) => acc + i.horasViaPublica + i.horasCircuito,
      0,
    );
    const minutosUsados = clasesDelAlumno.reduce(
      (acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000,
      0,
    );
    return { contratadas, disponibles: contratadas - minutosUsados / 60 };
  }

  /**
   * De las horas de inicio válidas (HORAS_INICIO_VALIDAS, cada hora en punto del horario laboral
   * que no cruce el refrigerio), las que están libres para un alumno en un día dado: el alumno no
   * debe tener clase ya en ese horario, y debe existir al menos un instructor sin choque. Pensado
   * para agendar desde la ficha del alumno ("dame el próximo hueco de 2 horas"). `duracionMinutos`
   * se mantiene por compatibilidad del endpoint, pero como toda clase dura 2 horas fijas cualquier
   * valor que no sea 120 no tiene huecos que ofrecer.
   */
  async huecosDisponibles(
    academiaId: string,
    alumnoId: string,
    fecha: Date,
    duracionMinutos: number,
  ) {
    if (duracionMinutos !== DURACION_BLOQUE_MINUTOS) return [];

    const { disponibles } = await this.calcularHorasDisponibles(alumnoId);
    if (disponibles < duracionMinutos / 60) return []; // sin plan vigente u horas agotadas

    const inicioDia = new Date(fecha);
    inicioDia.setHours(0, 0, 0, 0);
    const finDia = new Date(inicioDia);
    finDia.setDate(finDia.getDate() + 1);

    const [clasesDelDia, instructores] = await Promise.all([
      this.prisma.clase.findMany({
        where: {
          academiaId,
          horaInicio: { gte: inicioDia, lt: finDia },
          estado: { not: EstadoClase.CANCELADA },
        },
        select: {
          instructorId: true,
          alumnoId: true,
          horaInicio: true,
          horaFin: true,
        },
      }),
      this.prisma.instructor.findMany({
        where: { academiaId, activo: true },
        select: { id: true },
      }),
    ]);

    const ahora = new Date();
    const huecos: {
      horaInicio: Date;
      horaFin: Date;
      instructoresDisponibles: number;
    }[] = [];

    for (const hora of HORAS_INICIO_VALIDAS) {
      const horaInicio = new Date(inicioDia);
      horaInicio.setHours(hora, 0, 0, 0);
      const horaFin = new Date(horaInicio.getTime() + duracionMinutos * 60000);
      if (horaInicio < ahora) continue; // no ofrecer horarios que ya pasaron

      const alumnoOcupado = clasesDelDia.some(
        (c) =>
          c.alumnoId === alumnoId &&
          seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin),
      );
      if (alumnoOcupado) continue;

      const instructoresDisponibles = instructores.filter(
        (i) =>
          !clasesDelDia.some(
            (c) =>
              c.instructorId === i.id &&
              seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin),
          ),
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

    const { contratadas, disponibles } = await this.calcularHorasDisponibles(
      dto.alumnoId,
    );
    if (contratadas === 0) {
      throw new BadRequestException(
        'El alumno no tiene un plan contratado vigente',
      );
    }
    const horasSolicitadas =
      (horaFin.getTime() - horaInicio.getTime()) / 3600000;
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
    if (chocaAlumno)
      throw new BadRequestException(
        'El alumno ya tiene una clase en ese horario',
      );

    const instructores = await this.prisma.instructor.findMany({
      where: { academiaId, activo: true },
    });
    if (instructores.length === 0)
      throw new BadRequestException(
        'No hay instructores activos en esta academia',
      );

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
    if (libres.length === 0)
      throw new BadRequestException(
        'No hay instructores disponibles en ese horario',
      );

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
    const cargaPorInstructor = new Map(
      cargaSemana.map((c) => [c.instructorId, c._count._all]),
    );
    libres.sort(
      (a, b) =>
        (cargaPorInstructor.get(a.id) ?? 0) -
        (cargaPorInstructor.get(b.id) ?? 0),
    );
    const instructorElegido = libres[0];

    return this.prisma.$transaction(async (tx) => {
      const inscripcionId = await inscripcionParaClase(tx, {
        ...dto,
        academiaId,
        horaInicio,
        horaFin,
      });
      return tx.clase.create({
        data: {
          academiaId,
          alumnoId: dto.alumnoId,
          inscripcionId,
          instructorId: instructorElegido.id,
          horaInicio,
          horaFin,
          notas: dto.notas,
        },
        include: INCLUDE_RELACIONES,
      });
    });
  }

  /** Vista principal del calendario semanal: todas las clases entre `desde` y `hasta`. */
  async findSemana(
    academiaId: string | null,
    desde: Date,
    hasta: Date,
    filtros?: { instructorId?: string; alumnoId?: string },
  ) {
    const clases = await this.prisma.clase.findMany({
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
    return this.numerarClases(clases);
  }

  /**
   * Agrega a cada clase su posición dentro de su plan o pedido libre ("clase 3 de 5"), para la
   * etiqueta del calendario. El total es lo contratado en clases de 2h (horas del plan / 2) o las
   * clases que pidió el alumno libre; la posición cuenta solo las PROGRAMADA/COMPLETADA (las que
   * ocupan horas, mismo criterio que inscripcionParaClase/validarCupoSolicitud) en orden de fecha,
   * mirando todas las clases del plan y no solo las de la semana pedida. Canceladas / no asistió,
   * o clases históricas sin plan, quedan sin número (null).
   */
  private async numerarClases<
    T extends {
      id: string;
      estado: EstadoClase;
      inscripcionId: string | null;
      solicitudLibreId: string | null;
      inscripcion: { horasViaPublica: number; horasCircuito: number } | null;
      solicitudLibre: { clasesSolicitadas: number } | null;
    },
  >(clases: T[]) {
    const inscripcionIds = [
      ...new Set(clases.map((c) => c.inscripcionId).filter((x) => x !== null)),
    ];
    const solicitudIds = [
      ...new Set(
        clases.map((c) => c.solicitudLibreId).filter((x) => x !== null),
      ),
    ];
    const sinNumero = { numeroClase: null, totalClases: null };
    if (!inscripcionIds.length && !solicitudIds.length)
      return clases.map((c) => ({ ...c, ...sinNumero }));

    const todas = await this.prisma.clase.findMany({
      where: {
        estado: { in: [EstadoClase.PROGRAMADA, EstadoClase.COMPLETADA] },
        OR: [
          { inscripcionId: { in: inscripcionIds } },
          { solicitudLibreId: { in: solicitudIds } },
        ],
      },
      select: { id: true, inscripcionId: true, solicitudLibreId: true },
      orderBy: [{ horaInicio: 'asc' }, { id: 'asc' }],
    });
    const posicion = new Map<string, number>();
    const vistasPorGrupo = new Map<string, number>();
    for (const c of todas) {
      const grupo = c.inscripcionId ?? `libre:${c.solicitudLibreId}`;
      const n = (vistasPorGrupo.get(grupo) ?? 0) + 1;
      vistasPorGrupo.set(grupo, n);
      posicion.set(c.id, n);
    }

    return clases.map((c) => {
      const numero = posicion.get(c.id);
      const total = c.solicitudLibre
        ? c.solicitudLibre.clasesSolicitadas
        : c.inscripcion
          ? Math.ceil(
              (c.inscripcion.horasViaPublica + c.inscripcion.horasCircuito) /
                DURACION_BLOQUE_HORAS,
            )
          : null;
      return numero && total
        ? { ...c, numeroClase: numero, totalClases: total }
        : { ...c, ...sinNumero };
    });
  }

  async findOne(id: string, academiaId: string | null) {
    const clase = await this.prisma.clase.findUnique({
      where: { id },
      include: INCLUDE_RELACIONES,
    });
    if (!clase) throw new NotFoundException('Clase no encontrada');
    if (academiaId && clase.academiaId !== academiaId) {
      throw new ForbiddenException('No tienes acceso a esta clase');
    }
    return clase;
  }

  async update(
    id: string,
    academiaId: string | null,
    dto: UpdateClaseDto,
    instructorIdRestriccion?: string,
    autor?: JwtPayload,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM clases WHERE id = ${id} FOR UPDATE`;
      const actual = await tx.clase.findUnique({
        where: { id },
        include: INCLUDE_RELACIONES,
      });
      if (!actual) throw new NotFoundException('Clase no encontrada');
      if (academiaId && actual.academiaId !== academiaId)
        throw new ForbiddenException('No tienes acceso a esta clase');
      if (
        instructorIdRestriccion &&
        actual.instructorId !== instructorIdRestriccion
      )
        throw new ForbiddenException('Solo puedes evaluar tus propias clases');
      const { evaluacion, ...datosClase } = dto;
      const estadoFinal = dto.estado ?? actual.estado;
      if (evaluacion && estadoFinal !== EstadoClase.COMPLETADA)
        throw new BadRequestException(
          'Solo se pueden evaluar clases completadas',
        );
      if (
        estadoFinal === EstadoClase.COMPLETADA &&
        !evaluacion &&
        !actual.evaluacion
      )
        throw new BadRequestException(
          'La clase completada requiere una evaluación',
        );

      const horaInicio = dto.horaInicio
        ? new Date(dto.horaInicio)
        : actual.horaInicio;
      const horaFin = dto.horaFin ? new Date(dto.horaFin) : actual.horaFin;

      if (dto.horaInicio || dto.horaFin) {
        // El formulario de edición reenvía horaInicio/horaFin aunque no se hayan tocado (p. ej. al
        // corregir solo las notas de una clase ya pasada) — tanto el formato (hora en punto + 2h)
        // como el rechazo por fecha pasada solo deben aplicar cuando el horario realmente se está
        // moviendo a uno nuevo, no al reenviar el mismo. Si no, una clase con un horario "legado"
        // (de antes de las reglas actuales de horario laboral) quedaría imposible de editar.
        const seMueveElHorario =
          horaInicio.getTime() !== actual.horaInicio.getTime() ||
          horaFin.getTime() !== actual.horaFin.getTime();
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

      if (
        (dto.alumnoId && dto.alumnoId !== actual.alumnoId) ||
        (dto.inscripcionId && dto.inscripcionId !== actual.inscripcionId)
      )
        throw new BadRequestException(
          'La clase debe conservar su alumno e inscripción; cancélala y crea otra si corresponde',
        );
      const cambiaReserva =
        estadoFinal === EstadoClase.PROGRAMADA &&
        (actual.estado !== EstadoClase.PROGRAMADA ||
          horaInicio.getTime() !== actual.horaInicio.getTime() ||
          horaFin.getTime() !== actual.horaFin.getTime() ||
          (dto.tipoPractica && dto.tipoPractica !== actual.tipoPractica));
      if (
        cambiaReserva ||
        (estadoFinal === EstadoClase.COMPLETADA &&
          actual.estado !== EstadoClase.COMPLETADA)
      ) {
        if (actual.solicitudLibreId)
          await validarCupoSolicitud(tx, actual.solicitudLibreId, id);
        if (actual.inscripcionId)
          await inscripcionParaClase(tx, {
            academiaId: actual.academiaId,
            alumnoId: actual.alumnoId,
            inscripcionId: actual.inscripcionId,
            horaInicio,
            horaFin,
            tipoPractica: dto.tipoPractica ?? actual.tipoPractica,
            excluirClaseId: id,
          });
      }
      if (
        actual.estado === EstadoClase.COMPLETADA &&
        dto.tipoPractica &&
        dto.tipoPractica !== actual.tipoPractica
      )
        throw new BadRequestException(
          'No se puede cambiar la práctica de una clase completada',
        );
      await tx.clase.update({
        where: { id },
        data: { ...datosClase, horaInicio, horaFin },
        include: INCLUDE_RELACIONES,
      });
      if (evaluacion)
        await guardarEvaluacion(tx, { claseId: id, ...evaluacion }, autor);
      if (estadoFinal === EstadoClase.COMPLETADA && actual.inscripcionId) {
        const inscripcion = await tx.inscripcion.findUniqueOrThrow({
          where: { id: actual.inscripcionId },
        });
        const clases = await tx.clase.findMany({
          where: { inscripcionId: actual.inscripcionId },
        });
        const realizadas = clases
          .filter((c) => c.estado === EstadoClase.COMPLETADA)
          .reduce(
            (n, c) =>
              n + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
            0,
          );
        if (
          inscripcion.estado === 'ACTIVA' &&
          realizadas >=
            inscripcion.horasViaPublica + inscripcion.horasCircuito &&
          !clases.some((c) => c.estado === EstadoClase.PROGRAMADA)
        )
          await tx.inscripcion.update({
            where: { id: inscripcion.id },
            data: { estado: 'FINALIZADA', activo: false },
          });
      }
      return tx.clase.findUniqueOrThrow({
        where: { id },
        include: INCLUDE_RELACIONES,
      });
    });
  }

  async remove(id: string, academiaId: string | null) {
    await this.findOne(id, academiaId);
    // Cancelar en lugar de borrar: conserva el historial para reportes
    return this.prisma.clase.update({
      where: { id },
      data: { estado: EstadoClase.CANCELADA },
    });
  }

  /**
   * De las horas de inicio válidas, cuáles están libres el día dado para el alumno/instructor/
   * vehículo ya elegidos en el formulario de alta/edición — alimenta el <select> de horario para
   * que ni siquiera se pueda elegir una ocupada. A diferencia de huecosDisponibles (pensado para
   * un futuro autoservicio del alumno) aquí solo se consultan horarios. La reserva de horas del
   * plan seleccionado se valida dentro de la transacción al guardar la clase.
   * Una hora se excluye si CUALQUIERA de alumno/instructor/vehículo (los que se hayan pasado)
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
    const finDia = new Date(inicioDia);
    finDia.setDate(finDia.getDate() + 1);

    const clasesDelDia = await this.prisma.clase.findMany({
      where: {
        academiaId,
        horaInicio: { gte: inicioDia, lt: finDia },
        estado: { not: EstadoClase.CANCELADA },
        ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
      },
      select: {
        alumnoId: true,
        instructorId: true,
        vehiculoId: true,
        horaInicio: true,
        horaFin: true,
      },
    });

    const ahora = new Date();
    return HORAS_INICIO_VALIDAS.filter((hora) => {
      const horaInicio = new Date(inicioDia);
      horaInicio.setHours(hora, 0, 0, 0);
      if (horaInicio < ahora) return false; // no ofrecer horarios que ya pasaron

      const horaFin = new Date(
        horaInicio.getTime() + DURACION_BLOQUE_MINUTOS * 60000,
      );
      const ocupado = clasesDelDia.some((c) => {
        if (!seTraslapan(horaInicio, horaFin, c.horaInicio, c.horaFin))
          return false;
        return (
          (!!filtros.alumnoId && c.alumnoId === filtros.alumnoId) ||
          (!!filtros.instructorId && c.instructorId === filtros.instructorId) ||
          (!!filtros.vehiculoId && c.vehiculoId === filtros.vehiculoId)
        );
      });
      return !ocupado;
    });
  }

  /**
   * Instructores y vehículos que ya tienen una clase (no cancelada) que se cruza con el bloque de
   * 2h que empieza en `horaInicio` — el formulario de alta/edición los oculta de sus selectores
   * para ofrecer solo los libres a esa hora. Es la contracara de bloquesLibres (que, dado el
   * instructor/vehículo, filtra las horas). Mismo criterio de choque que validarSinTraslape, que
   * igual lo vuelve a validar al guardar. `excluirClaseId`: la propia clase al editarla.
   */
  async recursosOcupados(
    academiaId: string,
    horaInicio: Date,
    excluirClaseId?: string,
  ): Promise<{ instructorIds: string[]; vehiculoIds: string[] }> {
    const horaFin = new Date(
      horaInicio.getTime() + DURACION_BLOQUE_MINUTOS * 60000,
    );
    const clases = await this.prisma.clase.findMany({
      where: {
        academiaId,
        estado: { not: EstadoClase.CANCELADA },
        horaInicio: { lt: horaFin },
        horaFin: { gt: horaInicio },
        ...(excluirClaseId ? { id: { not: excluirClaseId } } : {}),
      },
      select: { instructorId: true, vehiculoId: true },
    });
    return {
      instructorIds: [...new Set(clases.map((c) => c.instructorId))],
      vehiculoIds: [
        ...new Set(
          clases.map((c) => c.vehiculoId).filter((v): v is string => !!v),
        ),
      ],
    };
  }
}
