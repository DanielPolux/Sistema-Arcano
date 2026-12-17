import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Rol } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../common/jwt-payload.interface';
import { rangoReporte } from './fechas-reporte';
import { numerarClases } from '../horarios/numerar-clases';

export interface ProgramacionDia {
  id: string;
  academia: string;
  fecha: string;
  generado: string;
  instructores: { id: string; nombre: string }[];
  clases: {
    id: string;
    instructorId: string;
    alumno: string;
    inicio: string;
    fin: string;
    numero: number | null;
    total: number | null;
    manual: boolean;
    practica: string;
    vehiculo: string;
  }[];
}

@Injectable()
export class ProgramacionService {
  private cache = new Map<
    string,
    {
      usuario: string;
      academiaId: string;
      dato: ProgramacionDia;
      vence: number;
    }
  >();
  constructor(private prisma: PrismaService) {}

  async generar(user: JwtPayload, fecha: string, academia?: string) {
    if (user.rol !== Rol.SUPER_ADMIN && user.rol !== Rol.ADMIN_ACADEMIA)
      throw new ForbiddenException();
    const academiaId =
      user.rol === Rol.SUPER_ADMIN ? academia : user.academiaId;
    if (!academiaId) throw new BadRequestException('Selecciona una academia');
    if (!fecha) throw new BadRequestException('Selecciona una fecha');
    const rango = rangoReporte(fecha, fecha);
    const dato = await this.prisma.$transaction(
      async (tx) => {
        const a = await tx.academia.findUnique({
          where: { id: academiaId },
          select: { nombre: true },
        });
        if (!a) throw new NotFoundException('Academia no encontrada');
        const clases = await tx.clase.findMany({
          where: { academiaId, horaInicio: rango, estado: 'PROGRAMADA' },
          orderBy: [{ horaInicio: 'asc' }, { id: 'asc' }],
          take: 1001,
          include: {
            alumno: { select: { nombre: true } },
            vehiculo: { select: { placa: true } },
            inscripcion: {
              select: { horasViaPublica: true, horasCircuito: true },
            },
            solicitudLibre: { select: { clasesSolicitadas: true } },
          },
        });
        if (clases.length > 1000)
          throw new BadRequestException(
            'Demasiadas clases para una programación diaria',
          );
        const apertura = new Date(`${fecha}T05:00:00-05:00`);
        const cierre = new Date(`${fecha}T23:00:00-05:00`);
        if (
          clases.some(
            (c) =>
              c.horaInicio < apertura ||
              c.horaFin > cierre ||
              c.horaFin <= c.horaInicio,
          )
        ) {
          throw new BadRequestException(
            'Hay clases fuera del horario 05:00–23:00. Corrige sus horarios antes de generar el cuadro para evitar omitirlas.',
          );
        }
        const instructores = await tx.instructor.findMany({
          where: {
            academiaId,
            OR: [
              { activo: true },
              { id: { in: clases.map((c) => c.instructorId) } },
            ],
          },
          select: { id: true, nombre: true },
          orderBy: { nombre: 'asc' },
        });
        // Misma numeración que el calendario ("Clase N de M"), incluido el número manual.
        const numeradas = await numerarClases(tx, clases);
        const hora = (d: Date) =>
          new Intl.DateTimeFormat('en-GB', {
            timeZone: 'America/Lima',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(d);
        return {
          id: randomUUID(),
          academia: a.nombre,
          fecha,
          generado: new Date().toISOString(),
          instructores,
          clases: numeradas.map((c) => ({
            id: c.id,
            instructorId: c.instructorId,
            alumno: c.alumno.nombre,
            inicio: hora(c.horaInicio),
            fin: hora(c.horaFin),
            numero: c.numeroClase,
            total: c.totalClases,
            manual: c.numeroManual !== null,
            practica:
              c.tipoPractica === 'CIRCUITO' ? 'Circuito' : 'Vía pública',
            vehiculo: c.vehiculo?.placa ?? 'Sin vehículo',
          })),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    for (const [id, c] of this.cache)
      if (c.vence < Date.now()) this.cache.delete(id);
    if (this.cache.size >= 50) {
      const [masViejo] = this.cache.keys();
      this.cache.delete(masViejo);
    }
    this.cache.set(dato.id, {
      usuario: user.sub,
      academiaId,
      dato,
      vence: Date.now() + 15 * 60_000,
    });
    return dato;
  }

  obtener(user: JwtPayload, id: string, instructorId?: string) {
    if (user.rol !== Rol.SUPER_ADMIN && user.rol !== Rol.ADMIN_ACADEMIA)
      throw new ForbiddenException();
    const c = this.cache.get(id);
    if (!c || c.vence < Date.now())
      throw new NotFoundException(
        'La vista previa venció. Genera nuevamente la programación.',
      );
    if (
      c.usuario !== user.sub ||
      (user.rol !== Rol.SUPER_ADMIN && c.academiaId !== user.academiaId)
    )
      throw new ForbiddenException();
    if (!instructorId) return c.dato;
    if (!c.dato.instructores.some((i) => i.id === instructorId))
      throw new BadRequestException('Instructor inválido');
    return {
      ...c.dato,
      instructores: c.dato.instructores.filter((i) => i.id === instructorId),
      clases: c.dato.clases.filter((c) => c.instructorId === instructorId),
    };
  }
}
