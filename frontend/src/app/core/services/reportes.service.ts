import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface HorasPorInstructor {
  instructorId: string;
  nombre: string;
  clasesCompletadas: number;
  horas: number;
}

export interface OcupacionSemanal {
  totalClases: number;
  canceladas: number;
  porDia: { dia: string; totalClases: number }[];
}

export interface ResumenDashboard {
  alumnosActivos: number;
  instructoresActivos: number;
  clasesHoy: number;
  clasesSemana: number;
  ingresos: { pagado: number; parcial: number; pendiente: number };
  horas: { contratadas: number; realizadasMes: number };
}

@Injectable({ providedIn: 'root' })
export class ReportesService {
  private base = `${environment.apiUrl}/reportes`;

  constructor(private http: HttpClient) {}

  resumen() {
    return this.http.get<ResumenDashboard>(`${this.base}/resumen`);
  }

  horasPorInstructor(desde: Date, hasta: Date) {
    return this.http.get<HorasPorInstructor[]>(`${this.base}/horas-instructores`, {
      params: { desde: desde.toISOString(), hasta: hasta.toISOString() },
    });
  }

  ocupacionSemanal(desde: Date, hasta: Date) {
    return this.http.get<OcupacionSemanal>(`${this.base}/ocupacion-semanal`, {
      params: { desde: desde.toISOString(), hasta: hasta.toISOString() },
    });
  }
}
