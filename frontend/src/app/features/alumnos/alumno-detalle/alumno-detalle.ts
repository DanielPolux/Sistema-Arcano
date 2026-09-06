import { descargarArchivo } from '../../../shared/utils/descargar-archivo';
import { OperacionConfiguracion } from '../../../shared/utils/operacion-configuracion';
import { Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InscripcionesService } from '../../../core/services/inscripciones.service';
import { HorariosService } from '../../../core/services/horarios.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';
import { PagosService } from '../../../core/services/pagos.service';
import { Alumno } from '../../../core/models/alumno.model';
import { ESTADO_PAGO_LABEL, Inscripcion } from '../../../core/models/inscripcion.model';
import { Clase, EstadoClase, TIPO_PRACTICA_LABEL } from '../../../core/models/clase.model';
import { Evaluacion, NIVEL_ESTRELLAS, NIVEL_LABEL } from '../../../core/models/evaluacion.model';
import { Pago } from '../../../core/models/pago.model';
import { ClaseFormModal } from '../../horarios/clase-form-modal/clase-form-modal';
import { RegistrarPagoModal } from '../../pagos/registrar-pago-modal/registrar-pago-modal';

const DURACION_AGENDADO_HORAS = 2; // el botón de agendar clase siempre propone un bloque de 2h

@Component({
  selector: 'app-alumno-detalle',
  imports: [DatePipe, RouterLink, ClaseFormModal, RegistrarPagoModal],
  templateUrl: './alumno-detalle.html',
  styleUrl: './alumno-detalle.scss',
})
export class AlumnoDetalle implements OnInit {
  readonly operacionComprobante = new OperacionConfiguracion();
  readonly operacionEstado = new OperacionConfiguracion();
  filtroInscripcion = signal('');
  pagosVisibles = computed(() =>
    this.pagos().filter(
      (p) => !this.filtroInscripcion() || p.inscripcion.id === this.filtroInscripcion(),
    ),
  );
  evaluacionesVisibles = computed(() =>
    this.evaluaciones().filter(
      (e) => !this.filtroInscripcion() || e.clase.inscripcionId === this.filtroInscripcion(),
    ),
  );
  cambiarEstado(i: Inscripcion, estado: Inscripcion['estado']) {
    this.operacionEstado.ejecutar(this.inscripcionesService.actualizar(i.id, { estado }), () => {
      this.inscripcionesService
        .listar(this.alumnoId)
        .subscribe((data) => this.inscripciones.set(data));
      this.alumnosService.obtener(this.alumnoId).subscribe((a) => this.alumno.set(a));
    });
  }
  readonly estadoPagoLabel = ESTADO_PAGO_LABEL;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly nivelLabel = NIVEL_LABEL;
  readonly nivelEstrellas = NIVEL_ESTRELLAS;
  readonly estrellasMax = [1, 2, 3];

  alumno = signal<Alumno | null>(null);
  inscripciones = signal<Inscripcion[]>([]);
  proximasClases = signal<Clase[]>([]);
  clasesSinInscripcion = signal<Clase[]>([]);
  evaluaciones = signal<Evaluacion[]>([]);
  pagos = signal<Pago[]>([]);
  inscripcionParaPago = signal<Inscripcion | null>(null);
  inscripcionesActivas = computed(() => this.inscripciones().filter((i) => i.activo));
  horasRealizadas = computed(() => this.alumno()?.horasRealizadas ?? 0);
  horasContratadas = computed(() => this.alumno()?.horasContratadas ?? 0);
  horasDisponibles = computed(() => this.alumno()?.horasDisponibles ?? 0);
  progresoHoras = computed(() =>
    this.horasContratadas()
      ? Math.min(100, (this.horasRealizadas() / this.horasContratadas()) * 100)
      : 0,
  );
  puedeAgendar = computed(
    () =>
      this.inscripcionesActivas().length > 0 && this.horasDisponibles() >= DURACION_AGENDADO_HORAS,
  );
  mostrarForm = signal(false);

  // Se muestra una sola vez al entrar, si el alumno llega INACTIVO (ver AlumnosService.conEstado
  // en el backend — sin inscripción activa y/o ya agotó las horas contratadas).
  mostrarModalPlan = signal(false);

  private alumnoId = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private alumnosService: AlumnosService,
    private inscripcionesService: InscripcionesService,
    private horariosService: HorariosService,
    private evaluacionesService: EvaluacionesService,
    private pagosService: PagosService,
  ) {}

  descargarComprobante(pago: Pago) {
    this.operacionComprobante.ejecutar(this.pagosService.comprobante(pago.id), blob => descargarArchivo(blob, `Pago-${pago.id}.pdf`));
  }

  ngOnInit() {
    this.alumnoId = this.route.snapshot.paramMap.get('id')!;
    this.alumnosService.obtener(this.alumnoId).subscribe((a) => {
      this.alumno.set(a);
      if (a.estado === 'INACTIVO') this.mostrarModalPlan.set(true);
    });
    this.inscripcionesService
      .listar(this.alumnoId)
      .subscribe((data) => this.inscripciones.set(data));
    this.evaluacionesService
      .listar({ alumnoId: this.alumnoId })
      .subscribe((data) => this.evaluaciones.set(data));
    this.cargarPagos();
    this.cargarClases();
  }

  private cargarPagos() {
    this.pagosService.listar({ alumnoId: this.alumnoId }).subscribe((data) => this.pagos.set(data));
  }

  private cargarClases() {
    // Rango amplio: cubre todo el historial y el futuro cercano del alumno
    const desde = new Date(2000, 0, 1);
    const hasta = new Date();
    hasta.setFullYear(hasta.getFullYear() + 1);

    this.horariosService.semana(desde, hasta, { alumnoId: this.alumnoId }).subscribe((clases) => {
      this.clasesSinInscripcion.set(clases.filter(c => !c.inscripcionId));
      const ahora = new Date();

      this.proximasClases.set(
        clases
          .filter((c) => c.estado === EstadoClase.PROGRAMADA && new Date(c.horaInicio) >= ahora)
          .sort((a, b) => new Date(a.horaInicio).getTime() - new Date(b.horaInicio).getTime())
          .slice(0, 5),
      );
    });
  }

  abrirForm() {
    if (!this.puedeAgendar()) return; // el botón ya está disabled, esto es solo por si acaso
    this.mostrarForm.set(true);
  }

  cerrarModalPlan() {
    this.mostrarModalPlan.set(false);
  }

  // Manda a Inscripciones con el alumno ya elegido — ahí ya sabe abrir el formulario solo
  // (ver Inscripciones.ngOnInit, que lee este mismo query param).
  irAAgregarPlan() {
    this.mostrarModalPlan.set(false);
    this.router.navigate(['/inscripciones'], { queryParams: { alumnoId: this.alumnoId } });
  }

  onFormGuardado() {
    this.mostrarForm.set(false);
    this.cargarClases();
    this.inscripcionesService.listar(this.alumnoId).subscribe(data => this.inscripciones.set(data));
    this.alumnosService.obtener(this.alumnoId).subscribe((a) => this.alumno.set(a));
  }

  abrirFormPago(inscripcion: Inscripcion) {
    if (inscripcion.saldoPendiente <= 0) return;
    this.inscripcionParaPago.set(inscripcion);
  }

  onPagoGuardado() {
    this.inscripcionParaPago.set(null);
    this.inscripcionesService
      .listar(this.alumnoId)
      .subscribe((data) => this.inscripciones.set(data));
    this.cargarPagos();
  }

  formatoMonto(monto: string | number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
      Number(monto),
    );
  }
}
