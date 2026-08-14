import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CategoriaLicencia, CreateItemCatalogo, FormaPago } from '../models/catalogo.model';

@Injectable({ providedIn: 'root' })
export class CatalogosService {
  private baseCategorias = `${environment.apiUrl}/catalogos/categorias-licencia`;
  private baseFormasPago = `${environment.apiUrl}/catalogos/formas-pago`;

  constructor(private http: HttpClient) {}

  listarCategorias() {
    return this.http.get<CategoriaLicencia[]>(this.baseCategorias);
  }

  crearCategoria(dto: CreateItemCatalogo) {
    return this.http.post<CategoriaLicencia>(this.baseCategorias, dto);
  }

  actualizarCategoria(id: string, dto: Partial<CreateItemCatalogo> & { activo?: boolean }) {
    return this.http.patch<CategoriaLicencia>(`${this.baseCategorias}/${id}`, dto);
  }

  desactivarCategoria(id: string) {
    return this.http.delete(`${this.baseCategorias}/${id}`);
  }

  reactivarCategoria(id: string) {
    return this.http.patch<CategoriaLicencia>(`${this.baseCategorias}/${id}`, { activo: true });
  }

  listarFormasPago() {
    return this.http.get<FormaPago[]>(this.baseFormasPago);
  }

  crearFormaPago(dto: CreateItemCatalogo) {
    return this.http.post<FormaPago>(this.baseFormasPago, dto);
  }

  actualizarFormaPago(id: string, dto: Partial<CreateItemCatalogo> & { activo?: boolean }) {
    return this.http.patch<FormaPago>(`${this.baseFormasPago}/${id}`, dto);
  }

  desactivarFormaPago(id: string) {
    return this.http.delete(`${this.baseFormasPago}/${id}`);
  }

  reactivarFormaPago(id: string) {
    return this.http.patch<FormaPago>(`${this.baseFormasPago}/${id}`, { activo: true });
  }
}
