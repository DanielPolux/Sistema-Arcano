import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { GenerarReporteDto } from './dto/generar-reporte.dto';
import { fechaTexto, rangoReporte } from './fechas-reporte';
import { ColumnaReporte, ReporteGenerado } from './reporte.model';

const MAX_FILAS = 5000;
const TITULOS = {
  cobros: 'Cobros',
  saldos: 'Saldos pendientes',
  planes: 'Planes contratados',
  asistencia: 'Clases y asistencia',
  progreso: 'Progreso del alumno',
  instructores: 'Actividad por instructor',
  vehiculos: 'Uso de vehículos',
};
const horas = (c: { horaInicio: Date; horaFin: Date }) =>
  (c.horaFin.getTime() - c.horaInicio.getTime()) / 3600000;
const redondear = (n: number) => Math.round(n * 100) / 100;
const col = (
  clave: string,
  titulo: string,
  tipo?: ColumnaReporte['tipo'],
  ancho?: number,
): ColumnaReporte => ({ clave, titulo, tipo, ancho });
const practica = (tipo: string) =>
  tipo === 'CIRCUITO' ? 'Circuito' : 'Vía pública';
const nivel = (valor: string) =>
  ({ INICIO: 'Inicio', EN_PROGRESO: 'En progreso', DOMINADO: 'Dominado' })[
    valor
  ] ?? valor;

@Injectable()
export class GeneradorReportesService {
  private cache = new Map<
    string,
    { autorId: string; academiaId: string | null; reporte: ReporteGenerado }
  >();
  constructor(private prisma: PrismaService) {}
  private scope(user: JwtPayload, academiaId?: string) {
    if (user.rol === 'SUPER_ADMIN') return academiaId || null;
    if (user.rol !== 'ADMIN_ACADEMIA' || !user.academiaId)
      throw new ForbiddenException('No tienes acceso a reportes');
    return user.academiaId;
  }
  obtener(id: string, user: JwtPayload) {
    const entrada = this.cache.get(id);
    if (!entrada || new Date(entrada.reporte.vence).getTime() < Date.now()) {
      this.cache.delete(id);
      throw new NotFoundException(
        'La vista previa venció. Genera el reporte nuevamente',
      );
    }
    const academiaId = this.scope(user, entrada.academiaId ?? undefined);
    if (entrada.autorId !== user.sub || academiaId !== entrada.academiaId)
      throw new ForbiddenException('No tienes acceso a este reporte');
    return entrada.reporte;
  }
  async generar(dto: GenerarReporteDto, user: JwtPayload) {
    const academiaId = this.scope(user, dto.academiaId);
    const rango = rangoReporte(dto.desde, dto.hasta);
    const calendario = rangoReporte(dto.desde, dto.hasta, true);
    const usaClases = [
      'asistencia',
      'progreso',
      'instructores',
      'vehiculos',
    ].includes(dto.tipo);
    if (
      (dto.formaPagoId && dto.tipo !== 'cobros') ||
      (dto.nivel && dto.tipo !== 'progreso') ||
      ((dto.instructorId || dto.vehiculoId) && !usaClases)
    )
      throw new BadRequestException(
        'Un filtro no corresponde al reporte seleccionado',
      );
    if (
      dto.estado &&
      !(
        ['planes', 'saldos'].includes(dto.tipo)
          ? ['ACTIVA', 'FINALIZADA', 'CANCELADA']
          : dto.tipo === 'asistencia'
            ? ['PROGRAMADA', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO']
            : []
      ).includes(dto.estado)
    )
      throw new BadRequestException(
        'El estado no corresponde al reporte seleccionado',
      );
    const academia = academiaId
      ? await this.prisma.academia.findUnique({
          where: { id: academiaId },
          select: { nombre: true },
        })
      : null;
    if (academiaId && !academia)
      throw new NotFoundException('Academia no encontrada');
    const busqueda = dto.busqueda?.trim();
    const alumno: Prisma.AlumnoWhereInput | undefined = busqueda
      ? {
          OR: [
            { nombre: { contains: busqueda, mode: 'insensitive' } },
            { documentoId: { contains: busqueda, mode: 'insensitive' } },
          ],
        }
      : undefined;
    const reporte: ReporteGenerado = {
      id: randomUUID(),
      tipo: dto.tipo,
      titulo: TITULOS[dto.tipo],
      academia: academia?.nombre ?? 'Todas las academias',
      generado: new Date().toISOString(),
      generadoPor: user.nombre,
      periodo: `${fechaTexto(calendario.gte, true)} al ${fechaTexto(new Date(calendario.lt.getTime() - 86400000), true)}`,
      criterio: '',
      filtros: [],
      columnas: [],
      filas: [],
      totales: [],
      vence: new Date(Date.now() + 15 * 60000).toISOString(),
    };
    const whereAcademia = { academiaId: academiaId ?? undefined };
    const [instructor, vehiculo, forma, inscripcion] = await Promise.all([
      dto.instructorId
        ? this.prisma.instructor.findFirst({
            where: { id: dto.instructorId, ...whereAcademia },
            select: { nombre: true },
          })
        : null,
      dto.vehiculoId
        ? this.prisma.vehiculo.findFirst({
            where: { id: dto.vehiculoId, ...whereAcademia },
            select: { placa: true },
          })
        : null,
      dto.formaPagoId
        ? this.prisma.formaPago.findFirst({
            where: { id: dto.formaPagoId, ...whereAcademia },
            select: { nombre: true },
          })
        : null,
      dto.inscripcionId
        ? this.prisma.inscripcion.findFirst({
            where: { id: dto.inscripcionId, ...whereAcademia },
            select: {
              nombrePlan: true,
              fechaInicio: true,
              alumno: { select: { nombre: true } },
            },
          })
        : null,
    ]);
    if (
      (dto.instructorId && !instructor) ||
      (dto.vehiculoId && !vehiculo) ||
      (dto.formaPagoId && !forma) ||
      (dto.inscripcionId && !inscripcion)
    )
      throw new BadRequestException(
        'Un filtro no pertenece a la academia seleccionada',
      );
    if (busqueda) reporte.filtros.push(`Alumno / DNI: ${busqueda}`);
    if (instructor) reporte.filtros.push(`Instructor: ${instructor.nombre}`);
    if (vehiculo) reporte.filtros.push(`Vehículo: ${vehiculo.placa}`);
    if (forma) reporte.filtros.push(`Forma de pago: ${forma.nombre}`);
    if (inscripcion)
      reporte.filtros.push(
        `Inscripción: ${inscripcion.alumno.nombre} / ${inscripcion.nombrePlan} / ${fechaTexto(inscripcion.fechaInicio, true)}`,
      );
    if (dto.estado) reporte.filtros.push(`Estado: ${dto.estado}`);
    if (dto.nivel) reporte.filtros.push(`Nivel: ${nivel(dto.nivel)}`);
    const verificar = (registros: unknown[]) => {
      if (registros.length > MAX_FILAS)
        throw new BadRequestException(
          `El reporte supera ${MAX_FILAS} registros. Reduce el período o aplica filtros`,
        );
    };
    // Una misma lectura consistente alimenta la vista previa y las dos descargas.
    await this.prisma.$transaction(
      async (tx) => {
        if (dto.tipo === 'cobros') {
          reporte.criterio =
            'Fecha del pago. Incluye anulados identificados; no se suman a los cobros válidos. Importes en soles.';
          const datos = await tx.pago.findMany({
            where: {
              ...whereAcademia,
              fecha: calendario,
              formaPagoId: dto.formaPagoId,
              inscripcionId: dto.inscripcionId,
              inscripcion: { alumno },
            },
            include: {
              academia: { select: { nombre: true } },
              formaPago: { select: { nombre: true } },
              inscripcion: {
                include: {
                  alumno: { select: { nombre: true, documentoId: true } },
                },
              },
            },
            orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
            take: MAX_FILAS + 1,
          });
          verificar(datos);
          reporte.columnas = [
            col('academia', 'Academia'),
            col('fecha', 'Fecha'),
            col('alumno', 'Alumno'),
            col('dni', 'DNI'),
            col('plan', 'Plan'),
            col('inicio', 'Inicio plan'),
            col('forma', 'Forma de pago'),
            col('estado', 'Estado'),
            col('monto', 'Monto S/', 'dinero'),
          ];
          reporte.filas = datos.map((p) => ({
            academia: p.academia.nombre,
            fecha: fechaTexto(p.fecha, true),
            alumno: p.inscripcion.alumno.nombre,
            dni: p.inscripcion.alumno.documentoId ?? '',
            plan: p.inscripcion.nombrePlan,
            inicio: fechaTexto(p.inscripcion.fechaInicio, true),
            forma: p.formaPago.nombre,
            estado: p.anulado ? 'Anulado' : 'Válido',
            monto: Number(p.monto),
          }));
          reporte.totales = [
            {
              etiqueta: 'Cobros válidos',
              valor: redondear(
                datos
                  .filter((p) => !p.anulado)
                  .reduce((s, p) => s + Number(p.monto), 0),
              ),
              tipo: 'dinero',
            },
            {
              etiqueta: 'Anulados (excluidos)',
              valor: redondear(
                datos
                  .filter((p) => p.anulado)
                  .reduce((s, p) => s + Number(p.monto), 0),
              ),
              tipo: 'dinero',
            },
          ];
        } else if (dto.tipo === 'saldos' || dto.tipo === 'planes') {
          reporte.criterio =
            'Período por fecha de inicio de la inscripción. Saldos, estados y horas a la fecha de generación, no un cierre histórico. Incluye planes finalizados y cancelados.';
          const datos = await tx.inscripcion.findMany({
            where: {
              ...whereAcademia,
              id: dto.inscripcionId,
              alumno,
              fechaInicio: calendario,
              estado: dto.estado as
                Prisma.EnumEstadoInscripcionFilter | undefined,
            },
            include: {
              academia: { select: { nombre: true } },
              alumno: { select: { nombre: true, documentoId: true } },
              pagos: { where: { anulado: false }, select: { monto: true } },
              clases: {
                select: { horaInicio: true, horaFin: true, estado: true },
              },
            },
            orderBy: [{ fechaInicio: 'asc' }, { id: 'asc' }],
            take: MAX_FILAS + 1,
          });
          verificar(datos);
          reporte.columnas = [
            col('academia', 'Academia'),
            col('alumno', 'Alumno'),
            col('dni', 'DNI'),
            col('plan', 'Plan'),
            col('inicio', 'Inicio'),
            col('estado', 'Estado'),
            col('monto', 'Contratado S/', 'dinero'),
            col('pagado', 'Abonado S/', 'dinero'),
            col('saldo', 'Saldo S/', 'dinero'),
          ];
          if (dto.tipo === 'planes')
            reporte.columnas.push(
              col('contratadas', 'Horas contrato', 'numero'),
              col('realizadas', 'Realizadas', 'numero'),
              col('reservadas', 'Reservadas', 'numero'),
              col('disponibles', 'Disponibles', 'numero'),
            );
          reporte.filas = datos
            .map((i) => {
              const pagado = redondear(
                i.pagos.reduce((s, p) => s + Number(p.monto), 0),
              );
              const realizadas = redondear(
                i.clases
                  .filter((c) => c.estado === 'COMPLETADA')
                  .reduce((s, c) => s + horas(c), 0),
              );
              const reservadas = redondear(
                i.clases
                  .filter((c) => c.estado === 'PROGRAMADA')
                  .reduce((s, c) => s + horas(c), 0),
              );
              return {
                academia: i.academia.nombre,
                alumno: i.alumno.nombre,
                dni: i.alumno.documentoId ?? '',
                plan: i.nombrePlan,
                inicio: fechaTexto(i.fechaInicio, true),
                estado: i.estado,
                monto: Number(i.monto),
                pagado,
                saldo: redondear(Number(i.monto) - pagado),
                contratadas: i.horasViaPublica + i.horasCircuito,
                realizadas,
                reservadas,
                disponibles:
                  i.estado === 'ACTIVA'
                    ? Math.max(
                        0,
                        i.horasViaPublica +
                          i.horasCircuito -
                          realizadas -
                          reservadas,
                      )
                    : 0,
              };
            })
            .filter((i) => dto.tipo !== 'saldos' || i.saldo > 0);
          reporte.totales = [
            { etiqueta: 'Inscripciones', valor: reporte.filas.length },
            {
              etiqueta: 'Saldo pendiente',
              valor: redondear(
                reporte.filas.reduce(
                  (s, i) => s + Math.max(0, Number(i.saldo)),
                  0,
                ),
              ),
              tipo: 'dinero',
            },
          ];
          if (dto.tipo === 'planes')
            reporte.totales.push({
              etiqueta: 'Monto contratado',
              valor: redondear(
                reporte.filas.reduce((s, i) => s + Number(i.monto), 0),
              ),
              tipo: 'dinero',
            });
        } else {
          const claseWhere: Prisma.ClaseWhereInput = {
            ...whereAcademia,
            alumno,
            inscripcionId: dto.inscripcionId,
            instructorId: dto.instructorId,
            vehiculoId: dto.vehiculoId,
            horaInicio: rango,
            estado:
              dto.tipo === 'asistencia'
                ? (dto.estado as Prisma.EnumEstadoClaseFilter | undefined)
                : 'COMPLETADA',
            ...(dto.tipo === 'progreso'
              ? {
                  evaluacion: {
                    is: {
                      nivel: dto.nivel as
                        Prisma.EnumNivelEvaluacionFilter | undefined,
                    },
                  },
                }
              : {}),
          };
          const datos = await tx.clase.findMany({
            where: claseWhere,
            include: {
              academia: { select: { nombre: true } },
              alumno: { select: { nombre: true, documentoId: true } },
              instructor: { select: { id: true, nombre: true, activo: true } },
              vehiculo: { select: { id: true, placa: true, activo: true } },
              inscripcion: { select: { nombrePlan: true, fechaInicio: true } },
              evaluacion: true,
            },
            orderBy: [{ horaInicio: 'asc' }, { id: 'asc' }],
            take: MAX_FILAS + 1,
          });
          verificar(datos);
          reporte.criterio =
            'Fecha de inicio de la clase, zona horaria de Perú. Incluye el historial de instructores y vehículos desactivados.';
          if (dto.tipo === 'asistencia') {
            reporte.columnas = [
              col('academia', 'Academia'),
              col('fecha', 'Fecha / hora'),
              col('alumno', 'Alumno'),
              col('dni', 'DNI'),
              col('plan', 'Plan'),
              col('instructor', 'Instructor'),
              col('vehiculo', 'Vehículo'),
              col('practica', 'Práctica'),
              col('estado', 'Estado'),
              col('horas', 'Horas', 'numero'),
            ];
            reporte.filas = datos.map((c) => ({
              academia: c.academia.nombre,
              fecha: fechaTexto(c.horaInicio),
              alumno: c.alumno.nombre,
              dni: c.alumno.documentoId ?? '',
              plan: c.inscripcion?.nombrePlan ?? 'Sin inscripción asignada',
              instructor: c.instructor.nombre,
              vehiculo: c.vehiculo?.placa ?? 'Sin asignar',
              practica: practica(c.tipoPractica),
              estado: c.estado,
              horas: redondear(horas(c)),
            }));
            reporte.totales = [
              'PROGRAMADA',
              'COMPLETADA',
              'CANCELADA',
              'NO_ASISTIO',
            ].map((e) => ({
              etiqueta: {
                PROGRAMADA: 'Programadas',
                COMPLETADA: 'Completadas',
                CANCELADA: 'Canceladas',
                NO_ASISTIO: 'No asistió',
              }[e]!,
              valor: datos.filter((c) => c.estado === e).length,
            }));
          } else if (dto.tipo === 'progreso') {
            reporte.criterio +=
              ' Evaluaciones de clases completadas, en orden cronológico. Los niveles no se promedian.';
            reporte.columnas = [
              col('academia', 'Academia'),
              col('fecha', 'Fecha / hora'),
              col('alumno', 'Alumno'),
              col('dni', 'DNI'),
              col('plan', 'Plan / inicio'),
              col('instructor', 'Instructor'),
              col('practica', 'Práctica'),
              col('nivel', 'Nivel'),
              col('logros', 'Logros', undefined, 35),
              col('mejorar', 'Por mejorar', undefined, 35),
              col('proxima', 'Próxima clase', undefined, 35),
              col('observaciones', 'Observaciones anteriores', undefined, 35),
            ];
            reporte.filas = datos.map((c) => ({
              academia: c.academia.nombre,
              fecha: fechaTexto(c.horaInicio),
              alumno: c.alumno.nombre,
              dni: c.alumno.documentoId ?? '',
              plan: c.inscripcion
                ? `${c.inscripcion.nombrePlan} / ${fechaTexto(c.inscripcion.fechaInicio, true)}`
                : 'Sin inscripción asignada',
              instructor: c.instructor.nombre,
              practica: practica(c.tipoPractica),
              nivel: nivel(c.evaluacion!.nivel),
              logros: c.evaluacion!.logros ?? '',
              mejorar: c.evaluacion!.porMejorar ?? '',
              proxima: c.evaluacion!.proximaClase ?? '',
              observaciones: c.evaluacion!.observaciones ?? '',
            }));
            reporte.totales = [
              { etiqueta: 'Evaluaciones', valor: datos.length },
            ];
          } else {
            reporte.criterio +=
              ' Solo clases completadas. Mide horas realizadas; no representa porcentaje de ocupación.';
            reporte.columnas = [
              col('academia', 'Academia'),
              col(
                'recurso',
                dto.tipo === 'instructores' ? 'Instructor' : 'Vehículo',
              ),
              col('estado', 'Estado actual'),
              col('clases', 'Clases completadas', 'numero'),
              col('horas', 'Horas realizadas', 'numero'),
            ];
            const grupos = new Map<string, Record<string, string | number>>();
            for (const c of datos) {
              const recurso =
                dto.tipo === 'instructores'
                  ? {
                      id: c.instructor.id,
                      nombre: c.instructor.nombre,
                      activo: c.instructor.activo,
                    }
                  : c.vehiculo
                    ? {
                        id: c.vehiculo.id,
                        nombre: c.vehiculo.placa,
                        activo: c.vehiculo.activo,
                      }
                    : null;
              if (!recurso) continue;
              const fila = grupos.get(recurso.id) ?? {
                academia: c.academia.nombre,
                recurso: recurso.nombre,
                estado: recurso.activo ? 'Activo' : 'Inactivo',
                clases: 0,
                horas: 0,
              };
              fila.clases = Number(fila.clases) + 1;
              fila.horas = redondear(Number(fila.horas) + horas(c));
              grupos.set(recurso.id, fila);
            }
            reporte.filas = [...grupos.values()].sort(
              (a, b) => Number(b.horas) - Number(a.horas),
            );
            reporte.totales = [
              {
                etiqueta: 'Horas realizadas',
                valor: redondear(
                  reporte.filas.reduce((s, r) => s + Number(r.horas), 0),
                ),
              },
              {
                etiqueta: 'Clases completadas',
                valor: reporte.filas.reduce((s, r) => s + Number(r.clases), 0),
              },
            ];
            if (dto.tipo === 'vehiculos')
              reporte.totales.push({
                etiqueta: 'Clases sin vehículo (excluidas)',
                valor: datos.filter((c) => !c.vehiculo).length,
              });
          }
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30000,
      },
    );
    for (const [id, item] of this.cache)
      if (new Date(item.reporte.vence).getTime() < Date.now())
        this.cache.delete(id);
    for (const masViejo of this.cache.keys()) {
      if (this.cache.size < 50) break;
      this.cache.delete(masViejo);
    }
    this.cache.set(reporte.id, { autorId: user.sub, academiaId, reporte });
    return reporte;
  }
}
