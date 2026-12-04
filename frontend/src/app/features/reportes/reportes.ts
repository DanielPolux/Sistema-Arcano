import { RouterLink } from '@angular/router';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subscription, finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';
import { ReporteGenerado, TipoReporte } from '../../core/models/reporte.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

const hoy = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
interface Opcion {
  id: string;
  nombre?: string;
  placa?: string;
  activo?: boolean;
  alumno?: { nombre: string };
  nombrePlan?: string;
  fechaInicio?: string;
}
@Component({
  selector: 'app-reportes',
  imports: [RouterLink, FormsModule, DatePipe, PageHeader],
  templateUrl: './reportes.html',
  styleUrl: './reportes.scss',
})
export class Reportes implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  readonly auth = inject(AuthService);
  readonly tipos: { valor: TipoReporte; nombre: string; descripcion: string }[] = [
    {
      valor: 'cobros',
      nombre: 'Cobros',
      descripcion: 'Pagos del período y anulaciones identificadas.',
    },
    {
      valor: 'saldos',
      nombre: 'Saldos pendientes',
      descripcion: 'Deudas actuales por inscripción, incluso finalizadas o canceladas.',
    },
    {
      valor: 'planes',
      nombre: 'Planes contratados',
      descripcion: 'Contratos, abonos y avance de horas por inscripción.',
    },
    {
      valor: 'asistencia',
      nombre: 'Clases y asistencia',
      descripcion: 'Programadas, completadas, canceladas y ausencias.',
    },
    {
      valor: 'progreso',
      nombre: 'Progreso del alumno',
      descripcion: 'Evaluaciones cronológicas, logros y recomendaciones.',
    },
    {
      valor: 'instructores',
      nombre: 'Actividad por instructor',
      descripcion: 'Clases completadas y horas dictadas, incluido personal inactivo.',
    },
    {
      valor: 'vehiculos',
      nombre: 'Uso de vehículos',
      descripcion: 'Horas de clases completadas con vehículo asignado.',
    },
  ];
  tipo: TipoReporte = 'cobros';
  desde = hoy().slice(0, 8) + '01';
  hasta = hoy();
  academiaId = '';
  busqueda = '';
  inscripcionId = '';
  formaPagoId = '';
  instructorId = '';
  vehiculoId = '';
  estado = '';
  nivel = '';
  academias = signal<Opcion[]>([]);
  instructores = signal<Opcion[]>([]);
  vehiculos = signal<Opcion[]>([]);
  formas = signal<Opcion[]>([]);
  inscripciones = signal<Opcion[]>([]);
  reporte = signal<ReporteGenerado | null>(null);
  cargando = signal(false);
  descargando = signal(false);
  cargandoOpciones = signal(false);
  error = signal('');
  errorOpciones = signal('');
  errorAcademias = signal('');
  pagina = signal(1);
  readonly filasPagina = computed(
    () => this.reporte()?.filas.slice((this.pagina() - 1) * 50, this.pagina() * 50) ?? [],
  );
  readonly paginas = computed(() =>
    Math.max(1, Math.ceil((this.reporte()?.filas.length ?? 0) / 50)),
  );
  private consulta?: Subscription;
  private opciones?: Subscription;
  private descarga?: Subscription;
  private listaAcademias?: Subscription;
  ngOnInit() {
    if (this.auth.usuario()?.rol === 'SUPER_ADMIN') this.cargarAcademias();
    this.cargarOpciones();
  }
  ngOnDestroy() {
    this.consulta?.unsubscribe();
    this.opciones?.unsubscribe();
    this.descarga?.unsubscribe();
    this.listaAcademias?.unsubscribe();
  }
  descripcion() {
    return this.tipos.find((t) => t.valor === this.tipo)!.descripcion;
  }
  usaClases() {
    return ['asistencia', 'progreso', 'instructores', 'vehiculos'].includes(this.tipo);
  }
  estados() {
    return this.tipo === 'asistencia'
      ? ['PROGRAMADA', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO']
      : ['ACTIVA', 'FINALIZADA', 'CANCELADA'];
  }
  cambiarTipo() {
    this.inscripcionId = '';
    this.formaPagoId = '';
    this.instructorId = '';
    this.vehiculoId = '';
    this.estado = '';
    this.nivel = '';
    this.invalidar();
  }
  cambiarAcademia() {
    this.cambiarTipo();
    this.cargarOpciones();
  }
  invalidar() {
    this.consulta?.unsubscribe();
    this.descarga?.unsubscribe();
    this.reporte.set(null);
    this.error.set('');
    this.pagina.set(1);
  }
  cargarAcademias() {
    this.listaAcademias?.unsubscribe();
    this.errorAcademias.set('');
    this.listaAcademias = this.http
      .get<Opcion[]>(`${environment.apiUrl}/academias`)
      .subscribe({
        next: (a) => this.academias.set(a),
        error: () => this.errorAcademias.set('No se pudo cargar la lista de academias.'),
      });
  }
  cargarOpciones() {
    this.opciones?.unsubscribe();
    this.errorOpciones.set('');
    this.cargandoOpciones.set(true);
    this.instructores.set([]);
    this.vehiculos.set([]);
    this.formas.set([]);
    this.inscripciones.set([]);
    const params: Record<string, string> = this.academiaId ? { academiaId: this.academiaId } : {};
    const get = (ruta: string) =>
      this.http.get<Opcion[]>(`${environment.apiUrl}/${ruta}`, { params });
    this.opciones = forkJoin({
      instructores: get('instructores'),
      vehiculos: get('vehiculos'),
      formas: get('catalogos/formas-pago'),
      inscripciones: get('inscripciones'),
    })
      .pipe(finalize(() => this.cargandoOpciones.set(false)))
      .subscribe({
        next: (r) => {
          this.instructores.set(r.instructores);
          this.vehiculos.set(r.vehiculos);
          this.formas.set(r.formas);
          this.inscripciones.set(r.inscripciones);
        },
        error: () =>
          this.errorOpciones.set(
            'No se pudieron cargar los filtros opcionales. Puedes generar el reporte sin ellos o reintentar.',
          ),
      });
  }
  generar() {
    if (this.cargando()) return;
    this.invalidar();
    if (!this.desde || !this.hasta || this.desde > this.hasta) {
      this.error.set('Indica un rango de fechas válido.');
      return;
    }
    const params: Record<string, string> = {
      tipo: this.tipo,
      desde: this.desde,
      hasta: this.hasta,
    };
    for (const [k, v] of Object.entries({
      academiaId: this.academiaId,
      busqueda: this.busqueda.trim(),
      inscripcionId: this.inscripcionId,
      formaPagoId: this.formaPagoId,
      instructorId: this.instructorId,
      vehiculoId: this.vehiculoId,
      estado: this.estado,
      nivel: this.nivel,
    }))
      if (v) params[k] = v;
    this.cargando.set(true);
    this.consulta = this.http
      .get<ReporteGenerado>(`${environment.apiUrl}/reportes/generar`, { params })
      .pipe(finalize(() => this.cargando.set(false)))
      .subscribe({
        next: (r) => this.reporte.set(r),
        error: (e) => this.error.set(this.mensajeError(e)),
      });
  }
  private mensajeError(e: HttpErrorResponse) {
    const m = e.error?.message;
    return Array.isArray(m)
      ? m.join('. ')
      : typeof m === 'string'
        ? m
        : 'No se pudo completar la operación. Verifica la conexión e inténtalo de nuevo.';
  }
  formato(valor: string | number, tipo?: string) {
    return typeof valor === 'number'
      ? new Intl.NumberFormat(
          'es-PE',
          tipo === 'dinero' ? { style: 'currency', currency: 'PEN' } : { maximumFractionDigits: 2 },
        ).format(valor)
      : valor;
  }
  descargar(formato: 'xlsx' | 'pdf') {
    const reporte = this.reporte();
    if (!reporte || this.descargando()) return;
    this.error.set('');
    this.descargando.set(true);
    this.descarga = this.http
      .get(`${environment.apiUrl}/reportes/descargar/${reporte.id}`, {
        params: { formato },
        responseType: 'blob',
      })
      .pipe(finalize(() => this.descargando.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `reporte-${reporte.tipo}-${reporte.generado.slice(0, 10)}.${formato}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        error: async (e: HttpErrorResponse) => {
          if (e.error instanceof Blob) {
            try {
              const b = JSON.parse(await e.error.text());
              if (this.reporte()?.id === reporte.id)
                this.error.set(b.message ?? 'No se pudo descargar el reporte.');
            } catch {
              this.error.set('No se pudo descargar el reporte.');
            }
          } else this.error.set(this.mensajeError(e));
        },
      });
  }
}
