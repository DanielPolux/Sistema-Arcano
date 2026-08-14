import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Vehiculo } from '../models/vehiculo.model';

@Injectable({ providedIn: 'root' })
export class VehiculosService {
  private base = `${environment.apiUrl}/vehiculos`;

  constructor(private http: HttpClient) {}

  listar() {
    return this.http.get<Vehiculo[]>(this.base);
  }
}
