import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { CreatePago, FiltrosPagos, Pago, ResumenPagosInscripcion } from '../models/pago.model';

@Injectable({ providedIn: 'root' })
export class PagosService {
  private base = `${environment.apiUrl}/pagos`;

  constructor(private http: HttpClient) {}

  comprobante(id: string) {
    return this.http.get(`${this.base}/${id}/comprobante`, { responseType: 'blob' });
  }

  registrar(dto: CreatePago) {
    return this.http.post<Pago>(this.base, dto);
  }

  listar(filtros?: FiltrosPagos) {
    const params: Record<string, string> = {};
    if (filtros?.alumnoId) params['alumnoId'] = filtros.alumnoId;
    if (filtros?.inscripcionId) params['inscripcionId'] = filtros.inscripcionId;
    if (filtros?.formaPagoId) params['formaPagoId'] = filtros.formaPagoId;
    if (filtros?.desde) params['desde'] = filtros.desde;
    if (filtros?.hasta) params['hasta'] = filtros.hasta;
    return this.http.get<Pago[]>(this.base, { params });
  }

  resumenPorInscripcion(inscripcionId: string) {
    return this.http.get<ResumenPagosInscripcion>(`${this.base}/inscripcion/${inscripcionId}`);
  }

  anular(id: string) {
    return this.http.delete<Pago>(`${this.base}/${id}`);
  }
}
