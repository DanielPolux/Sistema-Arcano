import { Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InscripcionesService } from '../../../core/services/inscripciones.service';
import { HorariosService } from '../../../core/services/horarios.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';
import { Alumno } from '../../../core/models/alumno.model';
import { CATEGORIA_LABEL, ESTADO_PAGO_LABEL, Inscripcion } from '../../../core/models/inscripcion.model';
import { Clase, EstadoClase, HuecoLibre, TIPO_PRACTICA_LABEL } from '../../../core/models/clase.model';
import { Evaluacion, NIVEL_ESTRELLAS, NIVEL_LABEL } from '../../../core/models/evaluacion.model';

/** "Hoy" en fecha local (yyyy-MM-dd) — ver nota de zona horaria en inscripciones.ts. */
function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DURACION_AGENDADO_HORAS = 2; // el botón de agendado rápido siempre reserva un bloque de 2h

@Component({
  selector: 'app-alumno-detalle',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './alumno-detalle.html',
  styleUrl: './alumno-detalle.scss',
})
export class AlumnoDetalle implements OnInit {
  readonly categoriaLabel = CATEGORIA_LABEL;
  readonly estadoPagoLabel = ESTADO_PAGO_LABEL;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly nivelLabel = NIVEL_LABEL;
  readonly nivelEstrellas = NIVEL_ESTRELLAS;
  readonly estrellasMax = [1, 2, 3];

  alumno = signal<Alumno | null>(null);
  inscripciones = signal<Inscripcion[]>([]);
  proximasClases = signal<Clase[]>([]);
  evaluaciones = signal<Evaluacion[]>([]);
  horasRealizadas = signal(0); // solo clases COMPLETADA — para la barra de progreso
  horasComprometidas = signal(0); // COMPLETADA + PROGRAMADA — para saber cuánto queda del plan

  inscripcionActiva = computed(() => this.inscripciones().find((i) => i.activo) ?? null);
  horasContratadas = computed(() => {
    const i = this.inscripcionActiva();
    return i ? i.plan.horasViaPublica + i.plan.horasCircuito : 0;
  });
  horasDisponibles = computed(() => Math.max(0, this.horasContratadas() - this.horasComprometidas()));

  // Sin plan activo, o sin las 2h que reserva este botón: no se puede agendar
  puedeAgendar = computed(() => this.inscripcionActiva() !== null && this.horasDisponibles() >= DURACION_AGENDADO_HORAS);

  // --- Agendado rápido (2 horas) ---
  mostrarReserva = signal(false);
  fechaBusqueda = hoyLocal();
  huecos = signal<HuecoLibre[] | null>(null);
  buscando = signal(false);
  reservando = signal(false);
  errorReserva = signal<string | null>(null);

  private alumnoId = '';

  constructor(
    private route: ActivatedRoute,
    private alumnosService: AlumnosService,
    private inscripcionesService: InscripcionesService,
    private horariosService: HorariosService,
    private evaluacionesService: EvaluacionesService,
  ) {}

  ngOnInit() {
    this.alumnoId = this.route.snapshot.paramMap.get('id')!;
    this.alumnosService.obtener(this.alumnoId).subscribe((a) => this.alumno.set(a));
    this.inscripcionesService.listar(this.alumnoId).subscribe((data) => this.inscripciones.set(data));
    this.evaluacionesService.listar({ alumnoId: this.alumnoId }).subscribe((data) => this.evaluaciones.set(data));
    this.cargarClases();
  }

  private cargarClases() {
    // Rango amplio: cubre todo el historial y el futuro cercano del alumno
    const desde = new Date(2000, 0, 1);
    const hasta = new Date();
    hasta.setFullYear(hasta.getFullYear() + 1);

    this.horariosService.semana(desde, hasta, this.alumnoId).subscribe((clases) => {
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

  abrirReserva() {
    if (!this.puedeAgendar()) return; // el botón ya está disabled, esto es solo por si acaso
    this.mostrarReserva.set(true);
    this.errorReserva.set(null);
    this.buscarHuecos();
  }

  cerrarReserva() {
    this.mostrarReserva.set(false);
  }

  buscarHuecos() {
    this.buscando.set(true);
    this.huecos.set(null);
    this.errorReserva.set(null);

    // Medianoche LOCAL del día elegido — evita el desfase de un día que da toISOString() en UTC
    const [anio, mes, dia] = this.fechaBusqueda.split('-').map(Number);
    const fechaLocal = new Date(anio, mes - 1, dia);

    this.horariosService.huecos(this.alumnoId, fechaLocal, 120).subscribe({
      next: (data) => {
        this.buscando.set(false);
        this.huecos.set(data);
      },
      error: () => {
        this.buscando.set(false);
        this.errorReserva.set('No se pudieron cargar los horarios disponibles.');
      },
    });
  }

  reservar(hueco: HuecoLibre) {
    this.reservando.set(true);
    this.errorReserva.set(null);

    this.horariosService.agendarRapido({ alumnoId: this.alumnoId, horaInicio: hueco.horaInicio, horaFin: hueco.horaFin }).subscribe({
      next: () => {
        this.reservando.set(false);
        this.mostrarReserva.set(false);
        this.cargarClases();
      },
      error: (err: HttpErrorResponse) => {
        this.reservando.set(false);
        this.errorReserva.set(err.error?.message ?? 'No se pudo agendar la clase.');
        this.buscarHuecos(); // por si otro usuario tomó ese hueco justo ahora
      },
    });
  }
}
