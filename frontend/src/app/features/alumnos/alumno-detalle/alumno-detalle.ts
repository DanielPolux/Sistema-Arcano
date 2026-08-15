import { Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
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
  readonly estadoPagoLabel = ESTADO_PAGO_LABEL;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly nivelLabel = NIVEL_LABEL;
  readonly nivelEstrellas = NIVEL_ESTRELLAS;
  readonly estrellasMax = [1, 2, 3];

  alumno = signal<Alumno | null>(null);
  inscripciones = signal<Inscripcion[]>([]);
  proximasClases = signal<Clase[]>([]);
  evaluaciones = signal<Evaluacion[]>([]);
  pagos = signal<Pago[]>([]);
  mostrarFormPago = signal(false);
  horasRealizadas = signal(0); // solo clases COMPLETADA — para la barra de progreso
  horasComprometidas = signal(0); // COMPLETADA + PROGRAMADA — para saber cuánto queda del plan

  inscripcionActiva = computed(() => this.inscripciones().find((i) => i.activo) ?? null);
  horasContratadas = computed(() => {
    const i = this.inscripcionActiva();
    return i ? i.plan.horasViaPublica + i.plan.horasCircuito : 0;
  });
  horasDisponibles = computed(() => Math.max(0, this.horasContratadas() - this.horasComprometidas()));

  // Sin plan activo, o sin las 2h que se proponen por defecto al agendar: no se puede agendar
  puedeAgendar = computed(() => this.inscripcionActiva() !== null && this.horasDisponibles() >= DURACION_AGENDADO_HORAS);

  mostrarForm = signal(false);

  private alumnoId = '';

  constructor(
    private route: ActivatedRoute,
    private alumnosService: AlumnosService,
    private inscripcionesService: InscripcionesService,
    private horariosService: HorariosService,
    private evaluacionesService: EvaluacionesService,
    private pagosService: PagosService,
  ) {}

  ngOnInit() {
    this.alumnoId = this.route.snapshot.paramMap.get('id')!;
    this.alumnosService.obtener(this.alumnoId).subscribe((a) => this.alumno.set(a));
    this.inscripcionesService.listar(this.alumnoId).subscribe((data) => this.inscripciones.set(data));
    this.evaluacionesService.listar({ alumnoId: this.alumnoId }).subscribe((data) => this.evaluaciones.set(data));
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
      const ahora = new Date();

      this.proximasClases.set(
        clases
          .filter((c) => c.estado === EstadoClase.PROGRAMADA && new Date(c.horaInicio) >= ahora)
          .sort((a, b) => new Date(a.horaInicio).getTime() - new Date(b.horaInicio).getTime())
          .slice(0, 5),
      );

      const horasDe = (estado: EstadoClase) =>
        clases
          .filter((c) => c.estado === estado)
          .reduce((acc, c) => acc + (new Date(c.horaFin).getTime() - new Date(c.horaInicio).getTime()) / 60000, 0) / 60;

      const realizadas = horasDe(EstadoClase.COMPLETADA);
      const programadas = horasDe(EstadoClase.PROGRAMADA);
      this.horasRealizadas.set(Math.round(realizadas * 100) / 100);
      this.horasComprometidas.set(Math.round((realizadas + programadas) * 100) / 100);
    });
  }

  abrirForm() {
    if (!this.puedeAgendar()) return; // el botón ya está disabled, esto es solo por si acaso
    this.mostrarForm.set(true);
  }

  onFormGuardado() {
    this.mostrarForm.set(false);
    this.cargarClases();
  }

  abrirFormPago() {
    if (!this.inscripcionActiva()) return;
    this.mostrarFormPago.set(true);
  }

  onPagoGuardado() {
    this.mostrarFormPago.set(false);
    this.inscripcionesService.listar(this.alumnoId).subscribe((data) => this.inscripciones.set(data));
    this.cargarPagos();
  }

  formatoMonto(monto: string | number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(monto));
  }
}
