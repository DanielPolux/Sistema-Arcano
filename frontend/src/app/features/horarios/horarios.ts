import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, DateSelectArg, EventClickArg, EventContentArg, EventInput } from '@fullcalendar/core';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import esLocale from '@fullcalendar/core/locales/es';
import { HorariosService } from '../../core/services/horarios.service';
import { AlumnosService } from '../../core/services/alumnos.service';
import { InstructoresService } from '../../core/services/instructores.service';
import { VehiculosService } from '../../core/services/vehiculos.service';
import { EvaluacionesService } from '../../core/services/evaluaciones.service';
import { AuthService } from '../../core/services/auth.service';
import { Clase, EstadoClase, TIPO_PRACTICA_LABEL, TipoPractica } from '../../core/models/clase.model';
import { Alumno } from '../../core/models/alumno.model';
import { Instructor } from '../../core/models/instructor.model';
import { Vehiculo } from '../../core/models/vehiculo.model';
import { NIVEL_LABEL, NivelEvaluacion } from '../../core/models/evaluacion.model';
import { Rol } from '../../core/models/rol.enum';

const COLOR_POR_ESTADO: Record<EstadoClase, string> = {
  [EstadoClase.PROGRAMADA]: '#0f1f4d', // azul marino Arcano
  [EstadoClase.COMPLETADA]: '#2f9e44',
  [EstadoClase.CANCELADA]: '#adb5bd',
  [EstadoClase.NO_ASISTIO]: '#d64545',
};

export const ESTADOS_CLASE = [
  { valor: EstadoClase.PROGRAMADA, etiqueta: 'Programada' },
  { valor: EstadoClase.COMPLETADA, etiqueta: 'Completada' },
  { valor: EstadoClase.NO_ASISTIO, etiqueta: 'No asistió' },
  { valor: EstadoClase.CANCELADA, etiqueta: 'Cancelada' },
];

export const TIPOS_PRACTICA = Object.values(TipoPractica);
export const NIVELES_EVALUACION = Object.values(NivelEvaluacion);

type ModoFormulario = 'crear' | 'editar' | 'asistencia';

interface ClaseFormData {
  alumnoId: string;
  instructorId: string;
  vehiculoId: string; // '' = sin vehículo asignado
  horaInicio: string; // valor de <input type="datetime-local">
  horaFin: string;
  tipoPractica: TipoPractica;
  notas: string;
  estado: EstadoClase;
}

/** Formatea un Date al formato que espera <input type="datetime-local">, en hora local. */
function toDatetimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Contenido de cada clase en el calendario: como siempre dura 2 horas hay espacio de sobra
 * para mostrar la hora, el alumno y el instructor en líneas separadas (en vez del título
 * genérico de una sola línea que arma FullCalendar por defecto).
 */
function renderContenidoClase(arg: EventContentArg) {
  const clase = arg.event.extendedProps['clase'] as Clase;

  const contenedor = document.createElement('div');
  contenedor.className = 'evento-clase';

  const hora = document.createElement('div');
  hora.className = 'evento-hora';
  hora.textContent = arg.timeText;

  const alumno = document.createElement('div');
  alumno.className = 'evento-linea';
  alumno.textContent = `Alumno: ${clase.alumno.nombre}`;

  const instructor = document.createElement('div');
  instructor.className = 'evento-linea';
  instructor.textContent = `Instructor: ${clase.instructor.nombre}`;

  contenedor.append(hora, alumno, instructor);
  return { domNodes: [contenedor] };
}

@Component({
  selector: 'app-horarios',
  imports: [FullCalendarModule, DatePipe, FormsModule],
  templateUrl: './horarios.html',
  styleUrl: './horarios.scss',
})
export class Horarios implements OnInit {
  readonly Rol = Rol;
  readonly EstadoClase = EstadoClase;
  readonly estadosClase = ESTADOS_CLASE;
  readonly tiposPractica = TIPOS_PRACTICA;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly nivelesEvaluacion = NIVELES_EVALUACION;
  readonly nivelLabel = NIVEL_LABEL;

  // Solo se usa en modo 'asistencia', al marcar una clase como Completada
  evaluacion = { nivel: NivelEvaluacion.EN_PROGRESO, observaciones: '' };

  claseSeleccionada = signal<EventClickArg | null>(null); // detalle de solo lectura (rol ALUMNO)

  formAbierto = signal(false);
  formModo = signal<ModoFormulario>('crear');
  formGuardando = signal(false);
  formError = signal<string | null>(null);
  formData: ClaseFormData = this.formVacio();

  alumnos = signal<Alumno[]>([]);
  instructores = signal<Instructor[]>([]);
  vehiculos = signal<Vehiculo[]>([]);

  claseEditando = signal<Clase | null>(null);
  private rangoDesde = new Date();
  private rangoHasta = new Date();

  // Signal (no campo plano): la app es zoneless, así que FullCalendar solo se entera
  // de los nuevos eventos si el binding [options] lee de un signal reactivo.
  calendarOptions = signal<CalendarOptions>({
    plugins: [timeGridPlugin, interactionPlugin],
    initialView: 'timeGridWeek',
    locale: esLocale,
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: '',
    },
    // Grilla de horario laboral: lunes a sábado, 7:00am - 6:00pm
    hiddenDays: [0], // oculta domingo (0)
    slotMinTime: '07:00:00',
    slotMaxTime: '18:00:00',
    slotDuration: '00:30:00',
    allDaySlot: false,
    firstDay: 1, // la semana empieza en lunes
    nowIndicator: true,
    height: 'auto',
    selectable: true,
    selectMirror: true,
    unselectAuto: true,
    events: [],
    eventContent: renderContenidoClase,
    select: (info) => this.onSelect(info),
    eventClick: (info) => this.onEventClick(info),
    datesSet: (info) => {
      this.rangoDesde = info.start;
      this.rangoHasta = info.end;
      this.cargarSemana();
    },
  });

  constructor(
    private horariosService: HorariosService,
    private alumnosService: AlumnosService,
    private instructoresService: InstructoresService,
    private vehiculosService: VehiculosService,
    private evaluacionesService: EvaluacionesService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    if (this.puedeGestionar()) {
      this.alumnosService.listar().subscribe((data) => this.alumnos.set(data));
      this.instructoresService.listar().subscribe((data) => this.instructores.set(data));
      this.vehiculosService.listar().subscribe((data) => this.vehiculos.set(data));
    }
  }

  puedeGestionar(): boolean {
    const rol = this.auth.usuario()?.rol;
    return rol === Rol.SUPER_ADMIN || rol === Rol.ADMIN_ACADEMIA;
  }

  private puedeMarcarAsistencia(): boolean {
    return this.auth.usuario()?.rol === Rol.INSTRUCTOR;
  }

  private cargarSemana() {
    this.horariosService.semana(this.rangoDesde, this.rangoHasta).subscribe((clases) => {
      const events: EventInput[] = clases.map((c) => ({
        id: c.id,
        title: `${c.alumno.nombre} — ${c.instructor.nombre}`,
        start: c.horaInicio,
        end: c.horaFin,
        color: COLOR_POR_ESTADO[c.estado],
        extendedProps: { clase: c },
      }));
      this.calendarOptions.update((opts) => ({ ...opts, events }));
    });
  }

  // --- Selección de un horario vacío en el calendario -> abrir formulario de creación ---
  private onSelect(info: DateSelectArg) {
    const calendarApi = info.view.calendar;
    if (!this.puedeGestionar()) {
      calendarApi.unselect();
      return;
    }
    this.abrirCrear(info.start, info.end);
    calendarApi.unselect();
  }

  abrirCrear(inicio?: Date, fin?: Date) {
    const start = inicio ?? this.proximaHoraRedonda();
    const end = fin ?? new Date(start.getTime() + 60 * 60 * 1000); // por defecto, clase de 1 hora

    this.claseEditando.set(null);
    this.formModo.set('crear');
    this.formData = {
      alumnoId: '',
      instructorId: '',
      vehiculoId: '',
      horaInicio: toDatetimeLocal(start),
      horaFin: toDatetimeLocal(end),
      tipoPractica: TipoPractica.VIA_PUBLICA,
      notas: '',
      estado: EstadoClase.PROGRAMADA,
    };
    this.formError.set(null);
    this.formAbierto.set(true);
  }

  // --- Click sobre una clase existente ---
  private onEventClick(info: EventClickArg) {
    const clase = info.event.extendedProps['clase'] as Clase;

    if (this.puedeGestionar()) {
      this.abrirEditar(clase);
    } else if (this.puedeMarcarAsistencia()) {
      this.abrirAsistencia(clase);
    } else {
      this.claseSeleccionada.set(info); // ALUMNO: solo lectura
    }
  }

  private abrirEditar(clase: Clase) {
    this.claseEditando.set(clase);
    this.formModo.set('editar');
    this.formData = {
      alumnoId: clase.alumno.id,
      instructorId: clase.instructor.id,
      vehiculoId: clase.vehiculo?.id ?? '',
      horaInicio: toDatetimeLocal(new Date(clase.horaInicio)),
      horaFin: toDatetimeLocal(new Date(clase.horaFin)),
      tipoPractica: clase.tipoPractica,
      notas: clase.notas ?? '',
      estado: clase.estado,
    };
    this.formError.set(null);
    this.formAbierto.set(true);
  }

  private abrirAsistencia(clase: Clase) {
    this.claseEditando.set(clase);
    this.formModo.set('asistencia');
    this.formData = {
      alumnoId: clase.alumno.id,
      instructorId: clase.instructor.id,
      vehiculoId: clase.vehiculo?.id ?? '',
      horaInicio: toDatetimeLocal(new Date(clase.horaInicio)),
      horaFin: toDatetimeLocal(new Date(clase.horaFin)),
      tipoPractica: clase.tipoPractica,
      notas: clase.notas ?? '',
      estado: clase.estado,
    };
    this.evaluacion = { nivel: NivelEvaluacion.EN_PROGRESO, observaciones: '' };
    this.formError.set(null);
    this.formAbierto.set(true);
  }

  guardar() {
    this.formError.set(null);

    const claseActual = this.claseEditando();

    if (this.formModo() === 'asistencia' && claseActual) {
      this.formGuardando.set(true);
      this.horariosService.actualizar(claseActual.id, { estado: this.formData.estado, notas: this.formData.notas }).subscribe({
        next: () => {
          // La evaluación solo tiene sentido si la clase efectivamente se dictó
          if (this.formData.estado === EstadoClase.COMPLETADA) {
            this.evaluacionesService.guardar({ claseId: claseActual.id, ...this.evaluacion }).subscribe({
              next: () => this.onGuardadoExitoso(),
              // La clase ya se guardó bien; que falle solo la evaluación no debe verse como error total
              error: () => this.onGuardadoExitoso(),
            });
          } else {
            this.onGuardadoExitoso();
          }
        },
        error: (err) => this.onErrorGuardado(err),
      });
      return;
    }

    const horaInicio = new Date(this.formData.horaInicio);
    const horaFin = new Date(this.formData.horaFin);
    if (isNaN(horaInicio.getTime()) || isNaN(horaFin.getTime()) || horaInicio >= horaFin) {
      this.formError.set('Revisa las fechas: la hora de inicio debe ser antes que la de fin.');
      return;
    }
    if (!this.formData.alumnoId || !this.formData.instructorId) {
      this.formError.set('Selecciona alumno e instructor.');
      return;
    }

    const payload = {
      alumnoId: this.formData.alumnoId,
      instructorId: this.formData.instructorId,
      vehiculoId: this.formData.vehiculoId || undefined,
      horaInicio: horaInicio.toISOString(),
      horaFin: horaFin.toISOString(),
      tipoPractica: this.formData.tipoPractica,
      notas: this.formData.notas || undefined,
    };

    this.formGuardando.set(true);

    if (this.formModo() === 'crear') {
      this.horariosService
        .crear(payload)
        .subscribe({ next: () => this.onGuardadoExitoso(), error: (err) => this.onErrorGuardado(err) });
    } else {
      this.horariosService
        .actualizar(claseActual!.id, { ...payload, estado: this.formData.estado })
        .subscribe({ next: () => this.onGuardadoExitoso(), error: (err) => this.onErrorGuardado(err) });
    }
  }

  cancelarClase() {
    const claseActual = this.claseEditando();
    if (!claseActual) return;
    if (!confirm('¿Cancelar esta clase? El horario quedará libre.')) return;

    this.formGuardando.set(true);
    this.horariosService
      .eliminar(claseActual.id)
      .subscribe({ next: () => this.onGuardadoExitoso(), error: (err) => this.onErrorGuardado(err) });
  }

  private onGuardadoExitoso() {
    this.formGuardando.set(false);
    this.formAbierto.set(false);
    this.cargarSemana();
  }

  private onErrorGuardado(err: HttpErrorResponse) {
    this.formGuardando.set(false);
    this.formError.set(err.error?.message ?? 'No se pudo guardar la clase.');
  }

  cerrarForm() {
    this.formAbierto.set(false);
  }

  cerrarDetalle() {
    this.claseSeleccionada.set(null);
  }

  private proximaHoraRedonda(): Date {
    const d = new Date();
    d.setMinutes(d.getMinutes() < 30 ? 30 : 0, 0, 0);
    if (d.getMinutes() === 0) d.setHours(d.getHours() + 1);
    return d;
  }

  private formVacio(): ClaseFormData {
    return {
      alumnoId: '',
      instructorId: '',
      vehiculoId: '',
      horaInicio: '',
      horaFin: '',
      tipoPractica: TipoPractica.VIA_PUBLICA,
      notas: '',
      estado: EstadoClase.PROGRAMADA,
    };
  }
}
