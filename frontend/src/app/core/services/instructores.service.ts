import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CreateInstructor, CrearUsuarioInstructor, Instructor } from '../models/instructor.model';

@Injectable({ providedIn: 'root' })
export class InstructoresService {
  private base = `${environment.apiUrl}/instructores`;

  constructor(private http: HttpClient) {}

  listar() {
    return this.http.get<Instructor[]>(this.base);
  }

  crear(dto: CreateInstructor) {
    return this.http.post<Instructor>(this.base, dto);
  }

  actualizar(id: string, dto: Partial<CreateInstructor> & { activo?: boolean }) {
    return this.http.patch<Instructor>(`${this.base}/${id}`, dto);
  }

  desactivar(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }

  reactivar(id: string) {
    return this.http.patch<Instructor>(`${this.base}/${id}`, { activo: true });
  }

  horas(id: string, desde: string, hasta: string) {
    return this.http.get<{ instructorId: string; clases: number; horas: number }>(`${this.base}/${id}/horas`, {
      params: { desde, hasta },
    });
  }

  crearUsuario(id: string, dto: CrearUsuarioInstructor) {
    return this.http.post<Instructor>(`${this.base}/${id}/usuario`, dto);
  }

  desvincularUsuario(id: string) {
    return this.http.delete<Instructor>(`${this.base}/${id}/usuario`);
  }
}
