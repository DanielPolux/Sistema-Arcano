import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CreateEvaluacion, Evaluacion } from '../models/evaluacion.model';

@Injectable({ providedIn: 'root' })
export class EvaluacionesService {
  private base = `${environment.apiUrl}/evaluaciones`;

  constructor(private http: HttpClient) {}

  /** Crea la evaluación de una clase, o la corrige si ya existía una (upsert por claseId). */
  guardar(dto: CreateEvaluacion) {
    return this.http.post<Evaluacion>(this.base, dto);
  }

  listar(filtros?: {
    alumnoId?: string;
    instructorId?: string;
    busqueda?: string;
    inscripcionId?: string;
    desde?: string;
    hasta?: string;
    nivel?: string;
  }) {
    const params: Record<string, string> = {};
    for (const clave of ['inscripcionId', 'desde', 'hasta', 'nivel'] as const) {
      if (filtros?.[clave]) params[clave] = filtros[clave]!;
    }
    if (filtros?.busqueda) params['busqueda'] = filtros.busqueda;
    if (filtros?.alumnoId) params['alumnoId'] = filtros.alumnoId;
    if (filtros?.instructorId) params['instructorId'] = filtros.instructorId;
    return this.http.get<Evaluacion[]>(this.base, { params });
  }
}
