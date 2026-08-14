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
    const hoy = inicioDelDia(new Date());
    const manana = new Date(hoy);
    manana.setDate(manana.getDate() + 1);
    const lunesEstaSemana = inicioDeSemana(new Date());
    const lunesProxSemana = new Date(lunesEstaSemana);
    lunesProxSemana.setDate(lunesProxSemana.getDate() + 7);
    const inicioMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const inicioProxMes = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);

    const [alumnosActivos, instructoresActivos, clasesHoy, clasesSemana, ingresosPorEstado, inscripcionesActivas, clasesDelMes] =
      await Promise.all([
        this.prisma.alumno.count({ where: { ...where, activo: true } }),
        this.prisma.instructor.count({ where: { ...where, activo: true } }),
        this.prisma.clase.count({ where: { ...where, horaInicio: { gte: hoy, lt: manana } } }),
        this.prisma.clase.count({ where: { ...where, horaInicio: { gte: lunesEstaSemana, lt: lunesProxSemana } } }),
        this.prisma.inscripcion.groupBy({
          by: ['estadoPago'],
          where: { ...where, activo: true },
          _sum: { monto: true },
        }),
        this.prisma.inscripcion.findMany({
          where: { ...where, activo: true },
          select: { plan: { select: { horasViaPublica: true, horasCircuito: true } } },
        }),
        this.prisma.clase.findMany({
          where: { ...where, estado: EstadoClase.COMPLETADA, horaInicio: { gte: inicioMes, lt: inicioProxMes } },
          select: { horaInicio: true, horaFin: true },
        }),
      ]);

    const ingresos = { pagado: 0, parcial: 0, pendiente: 0 };
    for (const fila of ingresosPorEstado) {
      const monto = Number(fila._sum.monto ?? 0);
      if (fila.estadoPago === EstadoPago.PAGADO) ingresos.pagado = monto;
      else if (fila.estadoPago === EstadoPago.PARCIAL) ingresos.parcial = monto;
      else if (fila.estadoPago === EstadoPago.PENDIENTE) ingresos.pendiente = monto;
    }

    const horasContratadas = inscripcionesActivas.reduce(
      (acc, i) => acc + i.plan.horasViaPublica + i.plan.horasCircuito,
      0,
    );
    const minutosRealizados = clasesDelMes.reduce((acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000, 0);
    const horasRealizadasMes = Math.round((minutosRealizados / 60) * 100) / 100;

    return {
      alumnosActivos,
      instructoresActivos,
      clasesHoy,
      clasesSemana,
      ingresos,
      horas: { contratadas: horasContratadas, realizadasMes: horasRealizadasMes },
    };
  }

  /** Horas acumuladas por instructor (solo clases COMPLETADAS) en un rango de fechas. */
  async horasPorInstructor(
    academiaId: string | null,
    desde: Date,
    hasta: Date,
    filtros?: { instructorId?: string; vehiculoId?: string },
  ) {
    const instructores = await this.prisma.instructor.findMany({
      where: { academiaId: academiaId ?? undefined, id: filtros?.instructorId, activo: true },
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
        const minutos = clases.reduce((acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000, 0);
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
    const vehiculos = await this.prisma.vehiculo.findMany({
      where: { academiaId: academiaId ?? undefined, id: filtros?.vehiculoId, activo: true },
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
        const minutos = clases.reduce((acc, c) => acc + (c.horaFin.getTime() - c.horaInicio.getTime()) / 60000, 0);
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
    const clases = await this.prisma.clase.findMany({
      where: {
        academiaId: academiaId ?? undefined,
        instructorId: filtros?.instructorId,
        vehiculoId: filtros?.vehiculoId,
        horaInicio: { gte: desde },
        horaFin: { lte: hasta },
      },
      select: { horaInicio: true, horaFin: true, estado: true },
    });

    const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const porDia = dias.map((nombre, idx) => ({
      dia: nombre,
      totalClases: clases.filter((c) => c.horaInicio.getDay() === idx).length,
    }));

    const totalSlots = clases.length;
    const canceladas = clases.filter((c) => c.estado === EstadoClase.CANCELADA).length;

    return {
      totalClases: totalSlots,
      canceladas,
      porDia: porDia.filter((d) => d.dia !== 'Domingo'),
    };
  }
}
