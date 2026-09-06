import { RouterLink } from '@angular/router';
import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, DateSelectArg, EventClickArg, EventContentArg, EventInput } from '@fullcalendar/core';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import esLocale from '@fullcalendar/core/locales/es';
import { HorariosService } from '../../core/services/horarios.service';
import { InstructoresService } from '../../core/services/instructores.service';
import { AuthService } from '../../core/services/auth.service';
import { Clase, EstadoClase, TIPO_PRACTICA_LABEL } from '../../core/models/clase.model';
import { Instructor } from '../../core/models/instructor.model';
import { Rol } from '../../core/models/rol.enum';
import { ClaseFormModal, ModoClaseForm } from './clase-form-modal/clase-form-modal';
import { PageHeader } from '../../shared/components/page-header/page-header';

const COLOR_POR_ESTADO: Record<EstadoClase, string> = {
  [EstadoClase.PROGRAMADA]: '#0f1f4d', // azul marino Arcano
  [EstadoClase.COMPLETADA]: '#2f9e44',
  [EstadoClase.CANCELADA]: '#adb5bd',
  [EstadoClase.NO_ASISTIO]: '#d64545',
};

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
  imports: [RouterLink, FullCalendarModule, DatePipe, FormsModule, ClaseFormModal, PageHeader],
  templateUrl: './horarios.html',
  styleUrl: './horarios.scss',
})
export class Horarios implements OnInit {
  // Solo se usa en la vista de detalle de solo lectura (rol ALUMNO)
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;

  claseSeleccionada = signal<EventClickArg | null>(null); // detalle de solo lectura (rol ALUMNO)

  formAbierto = signal(false);
  formModo = signal<ModoClaseForm>('crear');
  claseEditando = signal<Clase | null>(null);
  horaInicioSugerida = signal<Date | null>(null);

  // Filtro por instructor (solo visible para quien gestiona el horario, ver puedeGestionar())
  instructores = signal<Instructor[]>([]);
  filtroInstructorId = signal('');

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
      // Alterna semana/día: en un día muy cargado (varios instructores a la misma hora),
      // la vista de día da más ancho por clase y evita que se compriman ilegibles.
      right: 'timeGridWeek,timeGridDay',
    },
    // Grilla de horario laboral: los 7 días de la semana, 05:00 - 22:00
    slotMinTime: '05:00:00',
    slotMaxTime: '22:00:00',
    slotDuration: '00:30:00',
    slotLabelInterval: '01:00:00',
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    allDaySlot: false,
    firstDay: 1, // la semana empieza en lunes
    nowIndicator: true,
    height: 'auto',
    selectable: true,
    selectMirror: true,
    unselectAuto: true,
    // Cualquier hora en punto entre 05:00 y 22:00 sirve de inicio (ver HORAS_INICIO_VALIDAS en
    // horarios.service.ts y clase-form-modal.ts), salvo el refrigerio de 1-2pm. Esto solo sombrea
    // esa franja y evita arrastrar una selección sobre ella — la hora exacta se termina de elegir
    // en el propio formulario (select), no arrastrando en el calendario.
    businessHours: [
      { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '06:00', endTime: '13:00' },
      { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '14:00', endTime: '20:00' },
    ],
    selectConstraint: 'businessHours',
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
    private instructoresService: InstructoresService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    if (this.puedeGestionar()) {
      this.instructoresService.listar().subscribe((data) => this.instructores.set(data));
    }
  }

  puedeGestionar(): boolean {
    const rol = this.auth.usuario()?.rol;
    return rol === Rol.SUPER_ADMIN || rol === Rol.ADMIN_ACADEMIA;
  }

  private puedeMarcarAsistencia(): boolean {
    return this.auth.usuario()?.rol === Rol.INSTRUCTOR;
  }

  onFiltroInstructorChange() {
    this.cargarSemana();
  }

  private cargarSemana() {
    const instructorId = this.filtroInstructorId() || undefined;
    this.horariosService.semana(this.rangoDesde, this.rangoHasta, { instructorId }).subscribe((clases) => {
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
    this.abrirCrear(info.start);
    calendarApi.unselect();
  }

  abrirCrear(inicio?: Date) {
    this.claseEditando.set(null);
    this.horaInicioSugerida.set(inicio ?? null);
    this.formModo.set('crear');
    this.formAbierto.set(true);
  }

  // --- Click sobre una clase existente ---
  private onEventClick(info: EventClickArg) {
    const clase = info.event.extendedProps['clase'] as Clase;

    if (this.puedeGestionar()) {
      this.claseEditando.set(clase);
      this.formModo.set('editar');
      this.formAbierto.set(true);
    } else if (this.puedeMarcarAsistencia()) {
      this.claseEditando.set(clase);
      this.formModo.set('asistencia');
      this.formAbierto.set(true);
    } else {
      this.claseSeleccionada.set(info); // ALUMNO: solo lectura
    }
  }

  // Pinta la clase recién creada/editada/cancelada al toque, con el resultado que ya
  // devolvió el propio guardado — sin esto había que salir y volver a entrar para verla,
  // porque el próximo refetch completo solo ocurre al cambiar de semana/día/filtro.
  onFormGuardado(clase: Clase) {
    this.formAbierto.set(false);

    // Si hay un filtro de instructor activo y esta clase es de otro instructor, no la
    // agregamos: no le corresponde a esta vista (el próximo refetch la deja donde debe).
    const filtro = this.filtroInstructorId();
    if (filtro && clase.instructor.id !== filtro) return;

    const evento: EventInput = {
      id: clase.id,
      title: `${clase.alumno.nombre} — ${clase.instructor.nombre}`,
      start: clase.horaInicio,
      end: clase.horaFin,
      color: COLOR_POR_ESTADO[clase.estado],
      extendedProps: { clase },
    };

    this.calendarOptions.update((opts) => {
      const actuales = (opts.events as EventInput[]) ?? [];
      const yaExiste = actuales.some((e) => e.id === evento.id);
      const events = yaExiste ? actuales.map((e) => (e.id === evento.id ? evento : e)) : [...actuales, evento];
      return { ...opts, events };
    });
  }

  cerrarForm() {
    this.formAbierto.set(false);
  }

  cerrarDetalle() {
    this.claseSeleccionada.set(null);
  }
}
