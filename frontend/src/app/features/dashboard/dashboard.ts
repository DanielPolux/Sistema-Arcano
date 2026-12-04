import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  HorasPorInstructor,
  OcupacionSemanal,
  ReportesService,
  ResumenDashboard,
  UsoVehiculo,
} from '../../core/services/reportes.service';
import { InstructoresService } from '../../core/services/instructores.service';
import { VehiculosService } from '../../core/services/vehiculos.service';
import { Instructor } from '../../core/models/instructor.model';
import { Vehiculo } from '../../core/models/vehiculo.model';
import { BarChart, BarChartDato } from '../../shared/components/bar-chart/bar-chart';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface StatTile {
  label: string;
  value: number;
}

type RangoPreset = 'semana' | 'mes' | 'personalizado';

/** "Hoy" en fecha local (yyyy-MM-dd) — ver nota de zona horaria en inscripciones.ts. */
function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fechaLocalDesdeInput(valor: string): Date {
  const [anio, mes, dia] = valor.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

function inicioDeSemana(fecha: Date): Date {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  const dia = d.getDay();
  const diff = d.getDate() - dia + (dia === 0 ? -6 : 1); // lunes de esta semana
  d.setDate(diff);
  return d;
}

@Component({
  selector: 'app-dashboard',
  imports: [FormsModule, BarChart, PageHeader],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  // --- Estado general de la academia: no se ve afectado por los filtros de abajo ---
  resumen = signal<ResumenDashboard | null>(null);

  tiles = computed<StatTile[]>(() => {
    const r = this.resumen();
    if (!r) return [];
    return [
      { label: 'Alumnos con horas disponibles', value: r.alumnosActivos },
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

  // --- Análisis filtrable: instructor, vehículo y rango de fechas ---
  instructores = signal<Instructor[]>([]);
  vehiculos = signal<Vehiculo[]>([]);

  rango = signal<RangoPreset>('semana');
  desdePersonalizado = signal(hoyLocal());
  hastaPersonalizado = signal(hoyLocal());
  filtroInstructorId = signal('');
  filtroVehiculoId = signal('');

  horasInstructores = signal<HorasPorInstructor[]>([]);
  usoVehiculos = signal<UsoVehiculo[]>([]);
  ocupacion = signal<OcupacionSemanal | null>(null);

  mostrarTablaInstructores = signal(false);
  mostrarTablaVehiculos = signal(false);
  mostrarTablaOcupacion = signal(false);

  datosHorasInstructores = computed<BarChartDato[]>(() =>
    this.horasInstructores().map((h) => ({
      etiqueta: h.nombre,
      valor: h.horas,
      detalle: `${h.clasesCompletadas} clase${h.clasesCompletadas === 1 ? '' : 's'}`,
    })),
  );

  datosUsoVehiculos = computed<BarChartDato[]>(() =>
    this.usoVehiculos().map((v) => ({
      etiqueta: v.placa,
      valor: v.horas,
      detalle: `${v.clasesCompletadas} clase${v.clasesCompletadas === 1 ? '' : 's'}`,
    })),
  );

  datosOcupacion = computed<BarChartDato[]>(() => {
    const o = this.ocupacion();
    if (!o) return [];
    return o.porDia.map((d) => ({ etiqueta: d.dia.slice(0, 3), valor: d.totalClases }));
  });

  constructor(
    private reportesService: ReportesService,
    private instructoresService: InstructoresService,
    private vehiculosService: VehiculosService,
  ) {}

  ngOnInit() {
    this.reportesService.resumen().subscribe((data) => this.resumen.set(data));
    this.instructoresService.listar().subscribe((data) => this.instructores.set(data));
    this.vehiculosService.listar().subscribe((data) => this.vehiculos.set(data));
    this.cargarAnalisis();
  }

  cambiarRango(r: RangoPreset) {
    this.rango.set(r);
    this.cargarAnalisis();
  }

  cargarAnalisis() {
    const { desde, hasta } = this.rangoFechas();
    const filtros = {
      instructorId: this.filtroInstructorId() || undefined,
      vehiculoId: this.filtroVehiculoId() || undefined,
    };

    this.reportesService
      .horasPorInstructor(desde, hasta, filtros)
      .subscribe((data) => this.horasInstructores.set(data));
    this.reportesService
      .usoPorVehiculo(desde, hasta, filtros)
      .subscribe((data) => this.usoVehiculos.set(data));
    this.reportesService
      .ocupacionSemanal(desde, hasta, filtros)
      .subscribe((data) => this.ocupacion.set(data));
  }

  formatoMonto(monto: number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(monto);
  }

  formatoClases(valor: number): string {
    return `${valor} clase${valor === 1 ? '' : 's'}`;
  }

  private rangoFechas(): { desde: Date; hasta: Date } {
    if (this.rango() === 'personalizado') {
      const desde = fechaLocalDesdeInput(this.desdePersonalizado());
      const hasta = fechaLocalDesdeInput(this.hastaPersonalizado());
      hasta.setHours(23, 59, 59, 999);
      return { desde, hasta };
    }
    if (this.rango() === 'mes') {
      const hoy = new Date();
      const desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      const hasta = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 23, 59, 59, 999);
      return { desde, hasta };
    }
    const desde = inicioDeSemana(new Date());
    const hasta = new Date(desde);
    hasta.setDate(hasta.getDate() + 6);
    hasta.setHours(23, 59, 59, 999);
    return { desde, hasta };
  }
}
