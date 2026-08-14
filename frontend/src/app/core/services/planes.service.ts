import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CreatePlan, Plan } from '../models/plan.model';

@Injectable({ providedIn: 'root' })
export class PlanesService {
  private base = `${environment.apiUrl}/planes`;

  constructor(private http: HttpClient) {}

  listar() {
    return this.http.get<Plan[]>(this.base);
  }

  crear(dto: CreatePlan) {
    return this.http.post<Plan>(this.base, dto);
  }

  actualizar(id: string, dto: Partial<CreatePlan> & { activo?: boolean }) {
    return this.http.patch<Plan>(`${this.base}/${id}`, dto);
  }

  /** Baja lógica: el plan deja de ofrecerse pero las inscripciones que ya lo usan no se ven afectadas. */
  desactivar(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }

  reactivar(id: string) {
    return this.http.patch<Plan>(`${this.base}/${id}`, { activo: true });
  }
}
