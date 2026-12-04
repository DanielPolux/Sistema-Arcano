import {
  fechaLima,
  rangoReporte,
  validarRangoInstantes,
} from './fechas-reporte';
import { Injectable } from '@nestjs/common';
import { EstadoClase, EstadoPago } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

function inicioDelDia(fecha: Date): Date {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d;
}

function inicioDeSemana(fecha: Date): Date {
  const d = inicioDelDia(fecha);
  const dia = d.getDay();
  const diff = d.getDate() - dia + (dia === 0 ? -6 : 1); // lunes de esta semana
  d.setDate(diff);
  return d;
}

@Injectable()
export class ReportesService {
  constructor(private prisma: PrismaService) {}

  /** Resumen para el dashboard de inicio: conteos, ingresos por estado de pago y avance de horas. */
  async resumen(academiaId: string | null) {
    const where = { academiaId: academiaId ?? undefined };
    const fecha = fechaLima(new Date());
    const hoy = rangoReporte(fecha, fecha);
    const d = new Date(fecha + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const lunes = d.toISOString().slice(0, 10);
    d.setUTCDate(d.getUTCDate() + 6);
    const semana = rangoReporte(lunes, d.toISOString().slice(0, 10));
    const mes = rangoReporte(fecha.slice(0, 8) + '01', fecha);
    const [
      inscripciones,
      pagos,
      instructoresActivos,
      clasesHoy,
      clasesSemana,
      clasesDelMes,
    ] = await Promise.all([
      this.prisma.inscripcion.findMany({
        where,
        select: {
          id: true,
          alumnoId: true,
          estado: true,
          monto: true,
          horasViaPublica: true,
          horasCircuito: true,
          clases: {
            where: { estado: { in: ['COMPLETADA', 'PROGRAMADA'] } },
            select: { horaInicio: true, horaFin: true },
          },
        },
      }),
      this.prisma.pago.groupBy({
        by: ['inscripcionId'],
        where: { ...where, anulado: false },
        _sum: { monto: true },
      }),
      this.prisma.instructor.count({ where: { ...where, activo: true } }),
      this.prisma.clase.count({
        where: { ...where, horaInicio: hoy, estado: { not: 'CANCELADA' } },
      }),
      this.prisma.clase.count({
        where: { ...where, horaInicio: semana, estado: { not: 'CANCELADA' } },
      }),
      this.prisma.clase.findMany({
        where: { ...where, horaInicio: mes, estado: 'COMPLETADA' },
        select: { horaInicio: true, horaFin: true },
      }),
    ]);
    const abonado = new Map(
      pagos.map((p) => [p.inscripcionId, Number(p._sum.monto ?? 0)]),
    );
    const activas = inscripciones.filter((i) => i.estado === 'ACTIVA');
    const alumnosActivos = new Set(
      activas
        .filter(
          (i) =>
            i.horasViaPublica + i.horasCircuito >
            i.clases.reduce(
              (s, c) =>
                s + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
              0,
            ),
        )
        .map((i) => i.alumnoId),
    ).size;
    return {
      alumnosActivos,
      instructoresActivos,
      clasesHoy,
      clasesSemana,
      ingresos: {
        pagado:
          Math.round(
            pagos.reduce((s, p) => s + Number(p._sum.monto ?? 0), 0) * 100,
          ) / 100,
        pendiente:
          Math.round(
            inscripciones.reduce(
              (s, i) =>
                s + Math.max(0, Number(i.monto) - (abonado.get(i.id) ?? 0)),
              0,
            ) * 100,
          ) / 100,
        parcial: 0,
      },
      horas: {
        contratadas: activas.reduce(
          (s, i) => s + i.horasViaPublica + i.horasCircuito,
          0,
        ),
        realizadasMes:
          Math.round(
            clasesDelMes.reduce(
              (s, c) =>
                s + (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000,
              0,
            ) * 100,
          ) / 100,
      },
    };
  }

  /** Horas acumuladas por instructor (solo clases COMPLETADAS) en un rango de fechas. */
  async horasPorInstructor(
    academiaId: string | null,
    desde: Date,
    hasta: Date,
    filtros?: { instructorId?: string; vehiculoId?: string },
  ) {
    validarRangoInstantes(desde, hasta);
    const instructores = await this.prisma.instructor.findMany({
      where: { academiaId: academiaId ?? undefined, id: filtros?.instructorId },
      select: { id: true, nombre: true },
    });

    const resultado = await Promise.all(
      instructores.map(async (instructor) => {
        const clases = await this.prisma.clase.findMany({
          where: {
            instructorId: instructor.id,
            vehiculoId: filtros?.vehiculoId,
            estado: EstadoClase.COMPLETADA,
            horaInicio: { gte: desde, lte: hasta },
          },
        });
        const minutos = clases.reduce(
          (acc, c) =>
            acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000,
          0,
        );
        return {
          instructorId: instructor.id,
          nombre: instructor.nombre,
          clasesCompletadas: clases.length,
          horas: Math.round((minutos / 60) * 100) / 100,
        };
      }),
    );

    return resultado.sort((a, b) => b.horas - a.horas);
  }

  /** Horas acumuladas por vehículo (solo clases COMPLETADAS con vehículo asignado) en un rango de fechas. */
  async usoPorVehiculo(
    academiaId: string | null,
    desde: Date,
    hasta: Date,
    filtros?: { instructorId?: string; vehiculoId?: string },
  ) {
    validarRangoInstantes(desde, hasta);
    const vehiculos = await this.prisma.vehiculo.findMany({
      where: { academiaId: academiaId ?? undefined, id: filtros?.vehiculoId },
      select: { id: true, placa: true },
    });

    const resultado = await Promise.all(
      vehiculos.map(async (vehiculo) => {
        const clases = await this.prisma.clase.findMany({
          where: {
            vehiculoId: vehiculo.id,
            instructorId: filtros?.instructorId,
            estado: EstadoClase.COMPLETADA,
            horaInicio: { gte: desde, lte: hasta },
          },
        });
        const minutos = clases.reduce(
          (acc, c) =>
            acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000,
          0,
        );
        return {
          vehiculoId: vehiculo.id,
          placa: vehiculo.placa,
          clasesCompletadas: clases.length,
          horas: Math.round((minutos / 60) * 100) / 100,
        };
      }),
    );

    return resultado.sort((a, b) => b.horas - a.horas);
  }

  /** Ocupación semanal: clases agrupadas por día (lun-sáb) y su estado, para visualizar la grilla de horarios. */
  async ocupacionSemanal(
    academiaId: string | null,
    desde: Date,
    hasta: Date,
    filtros?: { instructorId?: string; vehiculoId?: string },
  ) {
    validarRangoInstantes(desde, hasta);
    const clases = await this.prisma.clase.findMany({
      where: {
        academiaId: academiaId ?? undefined,
        instructorId: filtros?.instructorId,
        vehiculoId: filtros?.vehiculoId,
        horaInicio: { gte: desde, lte: hasta },
      },
      select: { horaInicio: true, horaFin: true, estado: true },
    });

    // Empieza en lunes (igual que el resto de la app, ver inicioDeSemana) y termina en domingo —
    // la academia ya trabaja los 7 días (ver HorariosService), así que domingo no se descarta.
    const dias = [
      'Lunes',
      'Martes',
      'Miércoles',
      'Jueves',
      'Viernes',
      'Sábado',
      'Domingo',
    ];
    const diaJsPorNombre = [1, 2, 3, 4, 5, 6, 0]; // Date#getDay(): 0 = domingo
    const porDia = dias.map((nombre, idx) => ({
      dia: nombre,
      totalClases: clases.filter(
        (c) =>
          c.estado !== EstadoClase.CANCELADA &&
          new Date(fechaLima(c.horaInicio) + 'T12:00:00Z').getUTCDay() ===
            diaJsPorNombre[idx],
      ).length,
    }));

    const totalSlots = clases.length;
    const canceladas = clases.filter(
      (c) => c.estado === EstadoClase.CANCELADA,
    ).length;

    return {
      totalClases: totalSlots - canceladas,
      canceladas,
      porDia,
    };
  }
}
