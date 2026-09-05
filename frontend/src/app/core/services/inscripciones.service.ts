import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CreateInscripcion, Inscripcion } from '../models/inscripcion.model';

@Injectable({ providedIn: 'root' })
export class InscripcionesService {
  private base = `${environment.apiUrl}/inscripciones`;

  constructor(private http: HttpClient) {}

  listar(alumnoId?: string) {
    return this.http.get<Inscripcion[]>(this.base, { params: alumnoId ? { alumnoId } : {} });
  }

  crear(dto: CreateInscripcion) {
    return this.http.post<Inscripcion>(this.base, dto);
  }

  actualizar(id: string, dto: Partial<CreateInscripcion> & { estado?: Inscripcion['estado'] }) {
    return this.http.patch<Inscripcion>(`${this.base}/${id}`, dto);
  }

  eliminar(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }
}
