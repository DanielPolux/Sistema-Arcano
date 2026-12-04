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

// Última clase del plan o pedido libre (ver numeroClase/totalClases): fondo rojo para avisar que
// con ella el alumno termina lo contratado.
const COLOR_ULTIMA_CLASE = '#c92a2a';

const COLOR_POR_ESTADO: Record<EstadoClase, string> = {
  [EstadoClase.PROGRAMADA]: '#0f1f4d', // azul marino Arcano
  [EstadoClase.COMPLETADA]: '#2f9e44',
  [EstadoClase.CANCELADA]: '#adb5bd',
  [EstadoClase.NO_ASISTIO]: '#d64545',
};

const ESTADO_CLASE_LABEL: Record<EstadoClase, string> = {
  [EstadoClase.PROGRAMADA]: 'Programada',
  [EstadoClase.COMPLETADA]: 'Completada',
  [EstadoClase.CANCELADA]: 'Cancelada',
  [EstadoClase.NO_ASISTIO]: 'No asistió',
};

function linea(clase: string, texto: string): HTMLDivElement {
  const div = document.createElement('div');
  div.className = clase;
  div.textContent = texto;
  return div;
}

/** "Daniel Cabanillas Dulanto" → "Daniel C." (para la versión compacta de la clase). */
function nombreCorto(nombre: string): string {
  const [primero, segundo] = nombre.trim().split(/\s+/);
  return segundo ? `${primero} ${segundo[0]}.` : primero;
}

/**
 * Contenido de cada clase en el calendario. Se arman DOS versiones y el CSS (container query
 * sobre el ancho real del evento, ver .fc-event-main en styles.scss) muestra una u otra:
 * - completa: hora / "Alumno: …" / "Instructor: …" / etiqueta "Clase N de M" — cuando la clase
 *   tiene la columna del día para ella sola;
 * - compacta: hora / "Daniel C." / "Pepe" / "1/8" — cuando comparte la hora con otras clases y
 *   queda angosta. El detalle completo va en el tooltip (ver tooltipClase / eventDidMount).
 */
function renderContenidoClase(arg: EventContentArg) {
  const clase = arg.event.extendedProps['clase'] as Clase | undefined;

  const contenedor = document.createElement('div');
  contenedor.className = 'evento-clase';
  const hora = linea('evento-hora', arg.timeText);

  // La vista previa de la selección (selectMirror, al hacer clic o arrastrar sobre un hueco) también
  // pasa por acá pero no es una clase: no trae `clase`. Sin este corte, la excepción rompía el
  // render de FullCalendar y las clases nuevas no aparecían hasta recargar la página.
  if (!clase) {
    contenedor.append(hora);
    return { domNodes: [contenedor] };
  }

  const numerada = !!clase.numeroClase && !!clase.totalClases;

  const completa = document.createElement('div');
  completa.className = 'evento-completo';
  completa.append(
    linea('evento-linea', `${clase.solicitudLibre ? 'Alumno libre' : 'Alumno'}: ${clase.alumno.nombre}`),
    linea('evento-linea', `Instructor: ${clase.instructor.nombre}`),
  );
  if (numerada)
    completa.append(
      linea('evento-etiqueta', `Clase ${clase.numeroClase} de ${clase.totalClases}`),
    );

  const compacta = document.createElement('div');
  compacta.className = 'evento-compacto';
  const [inicio, fin] = [arg.event.start, arg.event.end];
  compacta.append(
    // "7–9" en vez de "7:00 - 9:00": las clases empiezan siempre en punto y no cabe más.
    linea('evento-hora', inicio && fin ? `${inicio.getHours()}–${fin.getHours()}` : arg.timeText),
    linea(
      'evento-linea',
      `${nombreCorto(clase.alumno.nombre)}${clase.solicitudLibre ? ' · libre' : ''}`,
    ),
    linea('evento-linea', clase.instructor.nombre.split(/\s+/)[0]),
  );
  if (numerada)
    compacta.append(linea('evento-etiqueta', `${clase.numeroClase}/${clase.totalClases}`));

  completa.prepend(hora);
  contenedor.append(completa, compacta);
  return { domNodes: [contenedor] };
}

/** Detalle completo al pasar el mouse — sobre todo para la versión compacta. */
function tooltipClase(c: Clase): string {
  return [
    `${c.solicitudLibre ? 'Alumno libre' : 'Alumno'}: ${c.alumno.nombre}`,
    `Instructor: ${c.instructor.nombre}`,
    `Vehículo: ${c.vehiculo?.placa ?? 'sin asignar'}`,
    `Práctica: ${TIPO_PRACTICA_LABEL[c.tipoPractica]}`,
    `Estado: ${ESTADO_CLASE_LABEL[c.estado]}`,
    ...(c.numeroClase && c.totalClases ? [`Clase ${c.numeroClase} de ${c.totalClases}`] : []),
  ].join('\n');
}

function esUltimaClase(c: Clase): boolean {
  return !!c.numeroClase && c.numeroClase === c.totalClases;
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

  // Leyenda de colores sobre el calendario — sale de las mismas constantes que pintan los eventos.
  // Las canceladas no se muestran en la grilla (ver filtro en cargarSemana), así que no van aquí.
  readonly leyenda = [
    ...[EstadoClase.PROGRAMADA, EstadoClase.COMPLETADA, EstadoClase.NO_ASISTIO].map((e) => ({
      color: COLOR_POR_ESTADO[e],
      etiqueta: ESTADO_CLASE_LABEL[e],
    })),
    { color: COLOR_ULTIMA_CLASE, etiqueta: 'Última clase del plan' },
  ];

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
      { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '05:00', endTime: '13:00' },
      { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '14:00', endTime: '22:00' },
    ],
    selectConstraint: 'businessHours',
    // No se puede seleccionar (ni abrir el formulario en) un horario que ya pasó — el backend
    // igual lo rechaza (rechazarSiEsPasado), esto solo evita ofrecerlo.
    selectAllow: (info) => info.start >= new Date(),
    events: [],
    eventContent: renderContenidoClase,
    eventDidMount: (info) => {
      const clase = info.event.extendedProps['clase'] as Clase | undefined;
      if (clase) info.el.title = tooltipClase(clase);
    },
    // Clases a la misma hora: una al lado de la otra en columnas parejas, en vez de superpuestas
    // como cartas (el default, que tapaba el texto de la de abajo).
    slotEventOverlap: false,
    // Hasta 2 clases simultáneas por día lado a lado; desde la 3ª, un enlace "+N" abre la lista
    // completa de esa hora (con 3 columnas más el enlace, cada clase queda en ~45px y ya no se lee).
    // La vista "Día" da todo el ancho para revisar un día cargado.
    eventMaxStack: 2,
    moreLinkClick: 'popover',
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
      // Las canceladas no se pintan: su horario ya quedó libre. Siguen en la base (cancelar no
      // borra — conserva el historial para reportes y la ficha del alumno).
      const events: EventInput[] = clases
        .filter((c) => c.estado !== EstadoClase.CANCELADA)
        .map((c) => ({
          id: c.id,
          title: `${c.alumno.nombre}${c.solicitudLibre ? ' (libre)' : ''} — ${c.instructor.nombre}`,
          start: c.horaInicio,
          end: c.horaFin,
          color: esUltimaClase(c) ? COLOR_ULTIMA_CLASE : COLOR_POR_ESTADO[c.estado],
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

  // Tras crear/editar/cancelar se vuelve a pedir la semana completa en vez de parchar solo esa
  // clase: la numeración "clase N de M" de las demás clases del mismo plan puede cambiar (p. ej.
  // al agendar una clase antes que otras ya programadas, o al cancelar una intermedia).
  onFormGuardado() {
    this.formAbierto.set(false);
    this.cargarSemana();
  }

  cerrarForm() {
    this.formAbierto.set(false);
  }

  cerrarDetalle() {
    this.claseSeleccionada.set(null);
  }
}
