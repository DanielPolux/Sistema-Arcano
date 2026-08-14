import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CreateVehiculo, Vehiculo } from '../models/vehiculo.model';

@Injectable({ providedIn: 'root' })
export class VehiculosService {
  private base = `${environment.apiUrl}/vehiculos`;

  constructor(private http: HttpClient) {}

  listar() {
    return this.http.get<Vehiculo[]>(this.base);
  }

  crear(dto: CreateVehiculo) {
    return this.http.post<Vehiculo>(this.base, dto);
  }

  actualizar(id: string, dto: Partial<CreateVehiculo> & { activo?: boolean }) {
    return this.http.patch<Vehiculo>(`${this.base}/${id}`, dto);
  }

  desactivar(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }

  reactivar(id: string) {
    return this.http.patch<Vehiculo>(`${this.base}/${id}`, { activo: true });
  }
}
