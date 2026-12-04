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

    const [alumnosActivos, instructoresActivos, clasesHoy, clasesSemana, inscripcionesActivas, clasesDelMes] =
      await Promise.all([
        // Solo alumnos matriculados: los LIBRE (clases sueltas, sin plan) no cuentan como activos.
        this.prisma.alumno.count({ where: { ...where, activo: true, tipo: 'REGULAR' } }),
        this.prisma.instructor.count({ where: { ...where, activo: true } }),
        this.prisma.clase.count({ where: { ...where, horaInicio: { gte: hoy, lt: manana } } }),
        this.prisma.clase.count({ where: { ...where, horaInicio: { gte: lunesEstaSemana, lt: lunesProxSemana } } }),
        this.prisma.inscripcion.findMany({
          where: { ...where, activo: true },
          select: { id: true, monto: true, estadoPago: true, plan: { select: { horasViaPublica: true, horasCircuito: true } } },
        }),
        this.prisma.clase.findMany({
          where: { ...where, estado: EstadoClase.COMPLETADA, horaInicio: { gte: inicioMes, lt: inicioProxMes } },
          select: { horaInicio: true, horaFin: true },
        }),
      ]);

    // Igual que InscripcionesService.conSaldos: el monto pactado no basta, hay que sumar el libro
    // de pagos real (Pago no anulados) para saber cuánto se cobró de verdad. Antes esto agrupaba
    // por estadoPago y sumaba el monto pactado completo de cada inscripción — subestimaba
    // "pendiente" (ignoraba el saldo que aún deben las inscripciones PARCIAL) y "pagado" (ignoraba
    // lo ya cobrado en esas mismas inscripciones), al punto de mostrar S/0 en ambos si ninguna
    // inscripción activa estaba 100% pagada o 100% sin pagar.
    const pagosPorInscripcion = inscripcionesActivas.length
      ? await this.prisma.pago.groupBy({
          by: ['inscripcionId'],
          where: { inscripcionId: { in: inscripcionesActivas.map((i) => i.id) }, anulado: false },
          _sum: { monto: true },
        })
      : [];
    const pagadoPorInscripcion = new Map(pagosPorInscripcion.map((p) => [p.inscripcionId, Number(p._sum.monto ?? 0)]));

    const ingresos = { pagado: 0, parcial: 0, pendiente: 0 };
    for (const i of inscripcionesActivas) {
      const monto = Number(i.monto);
      const totalPagado = pagadoPorInscripcion.get(i.id) ?? 0;
      ingresos.pagado += totalPagado;
      ingresos.pendiente += Math.max(monto - totalPagado, 0);
      // Informativo, no se suma a pagado/pendiente: cuánto vale en total lo que hoy está "a medias".
      if (i.estadoPago === EstadoPago.PARCIAL) ingresos.parcial += monto;
    }
    ingresos.pagado = Math.round(ingresos.pagado * 100) / 100;
    ingresos.pendiente = Math.round(ingresos.pendiente * 100) / 100;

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

    // Empieza en lunes (igual que el resto de la app, ver inicioDeSemana) y termina en domingo —
    // la academia ya trabaja los 7 días (ver HorariosService), así que domingo no se descarta.
    const dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const diaJsPorNombre = [1, 2, 3, 4, 5, 6, 0]; // Date#getDay(): 0 = domingo
    const porDia = dias.map((nombre, idx) => ({
      dia: nombre,
      totalClases: clases.filter((c) => c.horaInicio.getDay() === diaJsPorNombre[idx]).length,
    }));

    const totalSlots = clases.length;
    const canceladas = clases.filter((c) => c.estado === EstadoClase.CANCELADA).length;

    return {
      totalClases: totalSlots,
      canceladas,
      porDia,
    };
  }
}
