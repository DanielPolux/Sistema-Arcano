import { CreateEvaluacion } from '../models/evaluacion.model';
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import {
  AgendarRapido,
  AlumnoLibreEncontrado,
  Clase,
  CreateClase,
  HuecoLibre,
} from '../models/clase.model';

@Injectable({ providedIn: 'root' })
export class HorariosService {
  private base = `${environment.apiUrl}/horarios`;

  constructor(private http: HttpClient) {}

  /** Trae todas las clases entre dos fechas (usado por la vista de calendario). */
  semana(desde: Date, hasta: Date, filtros?: { alumnoId?: string; instructorId?: string }) {
    return this.http.get<Clase[]>(`${this.base}/semana`, {
      params: {
        desde: desde.toISOString(),
        hasta: hasta.toISOString(),
        ...(filtros?.alumnoId ? { alumnoId: filtros.alumnoId } : {}),
        ...(filtros?.instructorId ? { instructorId: filtros.instructorId } : {}),
      },
    });
  }

  crear(dto: CreateClase) {
    return this.http.post<Clase>(this.base, dto);
  }

  actualizar(id: string, dto: Partial<CreateClase> & { estado?: string; evaluacion?: Omit<CreateEvaluacion, 'claseId'> }) {
    return this.http.patch<Clase>(`${this.base}/${id}`, dto);
  }

  // El backend cancela en vez de borrar y devuelve la clase actualizada (estado CANCELADA).
  eliminar(id: string) {
    return this.http.delete<Clase>(`${this.base}/${id}`);
  }

  /** Bloques libres de `duracionMinutos` para un alumno en el día de `fecha` (medianoche local). */
  huecos(alumnoId: string, fecha: Date, duracionMinutos = 120) {
    return this.http.get<HuecoLibre[]>(`${this.base}/huecos`, {
      params: { alumnoId, fecha: fecha.toISOString(), duracionMinutos: String(duracionMinutos) },
    });
  }

  /**
   * Instructores y vehículos ya ocupados en el bloque de 2h que empieza en `horaInicio` — el
   * formulario los oculta para ofrecer solo los libres. `excluirClaseId` al editar.
   */
  recursosOcupados(horaInicio: Date, excluirClaseId?: string) {
    const params: Record<string, string> = { horaInicio: horaInicio.toISOString() };
    if (excluirClaseId) params['excluirClaseId'] = excluirClaseId;
    return this.http.get<{ instructorIds: string[]; vehiculoIds: string[] }>(
      `${this.base}/recursos-ocupados`,
      { params },
    );
  }

  /** Alumno libre ya registrado con ese celular (y su pedido abierto), si existe. */
  buscarAlumnoLibre(telefono: string) {
    return this.http.get<AlumnoLibreEncontrado>(`${this.base}/alumno-libre`, {
      params: { telefono },
    });
  }

  agendarRapido(dto: AgendarRapido) {
    return this.http.post<Clase>(`${this.base}/agendar-rapido`, dto);
  }

  /**
   * De las horas de inicio válidas (6am-8pm, sin cruzar el refrigerio de 1-2pm), cuáles siguen
   * libres ese día para el alumno/instructor/vehículo ya elegidos en el formulario — alimenta el
   * <select> de horario de ClaseFormModal. `excluirClaseId` se manda al editar, para que la clase
   * no choque consigo misma.
   */
  bloquesLibres(
    fecha: Date,
    filtros: { alumnoId?: string; instructorId?: string; vehiculoId?: string },
    excluirClaseId?: string,
  ) {
    const params: Record<string, string> = { fecha: fecha.toISOString() };
    if (filtros.alumnoId) params['alumnoId'] = filtros.alumnoId;
    if (filtros.instructorId) params['instructorId'] = filtros.instructorId;
    if (filtros.vehiculoId) params['vehiculoId'] = filtros.vehiculoId;
    if (excluirClaseId) params['excluirClaseId'] = excluirClaseId;
    return this.http.get<number[]>(`${this.base}/bloques-libres`, { params });
  }
}

