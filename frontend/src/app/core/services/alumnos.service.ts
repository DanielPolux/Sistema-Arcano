import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Alumno, CreateAlumno } from '../models/alumno.model';

@Injectable({ providedIn: 'root' })
export class AlumnosService {
  private base = `${environment.apiUrl}/alumnos`;

  constructor(private http: HttpClient) {}

  listar() {
    return this.http.get<Alumno[]>(this.base);
  }

  obtener(id: string) {
    return this.http.get<Alumno>(`${this.base}/${id}`);
  }

  crear(dto: CreateAlumno) {
    return this.http.post<Alumno>(this.base, dto);
  }

  actualizar(id: string, dto: Partial<CreateAlumno>) {
    return this.http.patch<Alumno>(`${this.base}/${id}`, dto);
  }

  eliminar(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }
}
