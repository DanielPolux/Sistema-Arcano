import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Alumno, AlumnoConInscripcion, CreateAlumno, CreateAlumnoConInscripcion } from '../models/alumno.model';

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

  // Registro combinado (Inscripciones → "+ Nueva inscripción" → "Alumno nuevo"): crea el alumno
  // y su primera inscripción en un solo paso, transaccional.
  crearConInscripcion(dto: CreateAlumnoConInscripcion) {
    return this.http.post<AlumnoConInscripcion>(`${this.base}/con-inscripcion`, dto);
  }

  actualizar(id: string, dto: Partial<CreateAlumno>) {
    return this.http.patch<Alumno>(`${this.base}/${id}`, dto);
  }

  eliminar(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }
}
