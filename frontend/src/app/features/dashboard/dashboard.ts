import { Component, OnInit, computed, signal } from '@angular/core';
import { ReportesService, ResumenDashboard } from '../../core/services/reportes.service';

interface StatTile {
  label: string;
  value: number;
}

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  resumen = signal<ResumenDashboard | null>(null);

  tiles = computed<StatTile[]>(() => {
    const r = this.resumen();
    if (!r) return [];
    return [
      { label: 'Alumnos activos', value: r.alumnosActivos },
      { label: 'Instructores activos', value: r.instructoresActivos },
      { label: 'Clases hoy', value: r.clasesHoy },
      { label: 'Clases esta semana', value: r.clasesSemana },
    ];
  });

  // % de horas contratadas (planes de inscripciones activas) ya dictadas este mes
  porcentajeHoras = computed(() => {
    const r = this.resumen();
    if (!r || r.horas.contratadas === 0) return 0;
    return Math.min(100, Math.round((r.horas.realizadasMes / r.horas.contratadas) * 100));
  });

  constructor(private reportesService: ReportesService) {}

  ngOnInit() {
    this.reportesService.resumen().subscribe((data) => this.resumen.set(data));
  }

  formatoMonto(monto: number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(monto);
  }
}
