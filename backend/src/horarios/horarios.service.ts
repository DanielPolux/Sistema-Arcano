import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoClase } from '@prisma/client';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { guardarEvaluacion } from '../evaluaciones/guardar-evaluacion';
import { PrismaService } from '../prisma/prisma.service';
import { INCLUDE_RELACIONES } from './clase-relaciones';
import {
  calcularHorasDisponibles,
  elegirInstructorLibre,
  horasLibresDelDia,
  huecosDelDia,
  validarSinTraslape,
} from './disponibilidad';
import { AgendarRapidoDto } from './dto/agendar-rapido.dto';
import { CreateClaseDto } from './dto/create-clase.dto';
import { UpdateClaseDto } from './dto/update-clase.dto';
import {
  DURACION_BLOQUE_MINUTOS,
  rechazarSiEsPasado,
  validarHorarioLaboral,
} from './horario-laboral';
import {
  finalizarInscripcionSiCompleta,
  inscripcionParaClase,
} from './inscripcion-clase';
import { numerarClases } from './numerar-clases';
import {
  buscarAlumnoLibre,
  solicitudAbierta,
  solicitudParaClase,
  validarCupoSolicitud,
} from './solicitud-libre';

/**
 * Agenda de clases. Las reglas de horario viven en horario-laboral.ts, las consultas de
 * disponibilidad en disponibilidad.ts y la reserva de horas en inscripcion-clase.ts /
 * solicitud-libre.ts; aquí se orquestan dentro de las transacciones.
 */
@Injectable()
export class HorariosService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateClaseDto, autor?: JwtPayload) {
    if (!dto.academiaId) throw new ForbiddenException('academiaId requerido');
    const academiaId = dto.academiaId;
    if (!!dto.alumnoId === !!dto.alumnoLibre)
      throw new BadRequestException(
        'Indica un alumno registrado o los datos de un alumno libre (uno de los dos)',
      );
    const horaInicio = new Date(dto.horaInicio);
    const horaFin = new Date(dto.horaFin);

    validarHorarioLaboral(horaInicio, horaFin);
    // Se permite una fecha pasada (regularizar una clase que se dictó y no se registró). En ese
    // caso puede crearse ya como COMPLETADA (con su evaluación) o NO_ASISTIO.
    const estado = dto.estado ?? EstadoClase.PROGRAMADA;
    if (estado === EstadoClase.CANCELADA)
      throw new BadRequestException('No se puede crear una clase cancelada');
    if (estado !== EstadoClase.PROGRAMADA && horaInicio > new Date())
      throw new BadRequestException(
        'Solo se puede registrar como completada o inasistencia una clase que ya empezó',
      );
    if (estado === EstadoClase.COMPLETADA && !dto.evaluacion)
      throw new BadRequestException(
        'La clase completada requiere una evaluación',
      );
    if (estado !== EstadoClase.COMPLETADA && dto.evaluacion)
      throw new BadRequestException(
        'Solo se pueden evaluar clases completadas',
      );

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
    await validarSinTraslape(this.prisma, {
      instructorId: dto.instructorId,
      vehiculoId: dto.vehiculoId,
      alumnoId,
      horaInicio,
      horaFin,
    });

    const { alumnoLibre, evaluacion, ...datos } = dto;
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
      const clase = await tx.clase.create({
        data: {
          academiaId,
          ...reserva,
          instructorId: dto.instructorId,
          vehiculoId: dto.vehiculoId,
          horaInicio,
          horaFin,
          estado,
          tipoPractica: dto.tipoPractica,
          notas: dto.notas,
        },
        include: INCLUDE_RELACIONES,
      });
      if (!evaluacion) return clase;
      await guardarEvaluacion(tx, { claseId: clase.id, ...evaluacion }, autor);
      if (clase.inscripcionId)
        await finalizarInscripcionSiCompleta(tx, clase.inscripcionId);
      return tx.clase.findUniqueOrThrow({
        where: { id: clase.id },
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
   * Bloques de 2 horas libres para un alumno en un día dado (alumno sin clase en ese horario y al
   * menos un instructor sin choque). Pensado para agendar desde la ficha del alumno ("dame el
   * próximo hueco de 2 horas"). `duracionMinutos` se mantiene por compatibilidad del endpoint,
   * pero como toda clase dura 2 horas fijas cualquier valor que no sea 120 no tiene huecos.
   */
  async huecosDisponibles(
    academiaId: string,
    alumnoId: string,
    fecha: Date,
    duracionMinutos: number,
  ) {
    if (duracionMinutos !== DURACION_BLOQUE_MINUTOS) return [];

    const { disponibles } = await calcularHorasDisponibles(
      this.prisma,
      alumnoId,
    );
    if (disponibles < duracionMinutos / 60) return []; // sin plan vigente u horas agotadas

    return huecosDelDia(this.prisma, academiaId, alumnoId, fecha);
  }

  /**
   * Agenda una clase para un alumno sin pedir instructor: elige automáticamente, entre los
   * instructores libres en ese horario, al que tenga menos clases programadas esa semana
   * (balanceo de carga simple).
   */
  async agendarRapido(academiaId: string, dto: AgendarRapidoDto) {
    const horaInicio = new Date(dto.horaInicio);
    const horaFin = new Date(dto.horaFin);
    validarHorarioLaboral(horaInicio, horaFin);
    rechazarSiEsPasado(horaInicio);

    const { contratadas, disponibles } = await calcularHorasDisponibles(
      this.prisma,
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

    const instructorElegido = await elegirInstructorLibre(
      this.prisma,
      academiaId,
      horaInicio,
      horaFin,
    );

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
    return numerarClases(this.prisma, clases);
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

      // Completada / No asistió describen algo que ya pasó: no se pueden marcar antes de que la
      // clase empiece (completarla además descuenta horas del plan). Solo se revisa cuando el
      // estado cambia o el horario se mueve, para que una clase ya marcada siga siendo editable.
      if (
        (estadoFinal === EstadoClase.COMPLETADA ||
          estadoFinal === EstadoClase.NO_ASISTIO) &&
        (estadoFinal !== actual.estado ||
          horaInicio.getTime() !== actual.horaInicio.getTime()) &&
        horaInicio > new Date()
      )
        throw new BadRequestException(
          'No se puede marcar como completada o inasistencia una clase que todavía no empieza',
        );

      if (dto.horaInicio || dto.horaFin) {
        // El formulario de edición reenvía horaInicio/horaFin aunque no se hayan tocado (p. ej. al
        // corregir solo las notas de una clase ya pasada) — tanto el formato (hora en punto + 2h)
        // como el rechazo por fecha pasada solo deben aplicar cuando el horario realmente se está
        // moviendo a uno nuevo, no al reenviar el mismo. Si no, una clase con un horario "legado"
        // (de antes de las reglas actuales de horario laboral) quedaría imposible de editar.
        const seMueveElHorario =
          horaInicio.getTime() !== actual.horaInicio.getTime() ||
          horaFin.getTime() !== actual.horaFin.getTime();
        // Mover a una fecha pasada está permitido (regularización), igual que al crear.
        if (seMueveElHorario) validarHorarioLaboral(horaInicio, horaFin);
        await validarSinTraslape(
          this.prisma,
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
      if (estadoFinal === EstadoClase.COMPLETADA && actual.inscripcionId)
        await finalizarInscripcionSiCompleta(tx, actual.inscripcionId);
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
   * que ni siquiera se pueda elegir una ocupada. La reserva de horas del plan seleccionado se
   * valida dentro de la transacción al guardar la clase.
   */
  bloquesLibres(
    academiaId: string,
    fecha: Date,
    filtros: { alumnoId?: string; instructorId?: string; vehiculoId?: string },
    excluirClaseId?: string,
  ): Promise<number[]> {
    return horasLibresDelDia(
      this.prisma,
      academiaId,
      fecha,
      filtros,
      excluirClaseId,
    );
  }
}
