import { Component, EventEmitter, Input, OnInit, Output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { HorariosService } from '../../../core/services/horarios.service';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InstructoresService } from '../../../core/services/instructores.service';
import { VehiculosService } from '../../../core/services/vehiculos.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';
import { Clase, EstadoClase, TIPO_PRACTICA_LABEL, TipoPractica } from '../../../core/models/clase.model';
import { Alumno } from '../../../core/models/alumno.model';
import { Instructor } from '../../../core/models/instructor.model';
import { Vehiculo } from '../../../core/models/vehiculo.model';
import { NIVEL_LABEL, NivelEvaluacion } from '../../../core/models/evaluacion.model';

export type ModoClaseForm = 'crear' | 'editar' | 'asistencia';

const ESTADOS_CLASE = [
  { valor: EstadoClase.PROGRAMADA, etiqueta: 'Programada' },
  { valor: EstadoClase.COMPLETADA, etiqueta: 'Completada' },
  { valor: EstadoClase.NO_ASISTIO, etiqueta: 'No asistió' },
  { valor: EstadoClase.CANCELADA, etiqueta: 'Cancelada' },
];

const TIPOS_PRACTICA = Object.values(TipoPractica);
const NIVELES_EVALUACION = Object.values(NivelEvaluacion);

// Bloques fijos de 2 horas en los que se puede agendar una clase — mismos que valida el backend
// (ver HORAS_INICIO_VALIDAS en horarios.service.ts). No hay horario libre: solo se puede elegir
// uno de estos cinco (nótese el hueco de 1 a 2pm = refrigerio).
const HORAS_INICIO_VALIDAS = [7, 9, 11, 14, 16];
const DURACION_DEFECTO_HORAS = 2;

interface OpcionSlot {
  valor: number;
  etiqueta: string;
}

interface ClaseFormData {
  alumnoId: string;
  instructorId: string;
  vehiculoId: string; // '' = sin vehículo asignado
  fecha: string; // valor de <input type="date">, yyyy-MM-dd
  horaInicio: number | ''; // una de HORAS_INICIO_VALIDAS
  tipoPractica: TipoPractica;
  notas: string;
  estado: EstadoClase;
}

function formatoHora12(hora: number): string {
  const periodo = hora < 12 ? 'am' : 'pm';
  const hora12 = hora % 12 === 0 ? 12 : hora % 12;
  return `${hora12}:00${periodo}`;
}

function etiquetaSlot(hora: number): string {
  return `${formatoHora12(hora)} - ${formatoHora12(hora + DURACION_DEFECTO_HORAS)}`;
}

/** "Hoy" en fecha local (yyyy-MM-dd) — ver nota de zona horaria en inscripciones.ts. */
function toFechaLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** El primer bloque cuyo inicio cae en o después de `referencia`, en el mismo día de `referencia`. */
function slotDesde(referencia: Date): { fecha: Date; hora: number } {
  const horaReferencia = referencia.getHours() + referencia.getMinutes() / 60;
  const hora = HORAS_INICIO_VALIDAS.find((h) => h >= horaReferencia);
  return hora !== undefined
    ? { fecha: referencia, hora }
    : { fecha: referencia, hora: HORAS_INICIO_VALIDAS[HORAS_INICIO_VALIDAS.length - 1] };
}

/** Próximo bloque disponible desde ahora — si ya pasaron todos los de hoy, el primero de mañana. */
function proximoSlotDisponible(): { fecha: Date; hora: number } {
  const ahora = new Date();
  const horaActual = ahora.getHours() + ahora.getMinutes() / 60;
  const horaHoy = HORAS_INICIO_VALIDAS.find((h) => h > horaActual);
  if (horaHoy !== undefined) return { fecha: ahora, hora: horaHoy };

  const manana = new Date(ahora);
  manana.setDate(manana.getDate() + 1);
  if (manana.getDay() === 0) manana.setDate(manana.getDate() + 1); // domingo -> lunes
  return { fecha: manana, hora: HORAS_INICIO_VALIDAS[0] };
}

/**
 * Formulario de crear/editar/marcar-asistencia de una clase, usado tanto desde el calendario
 * de Horarios ("+ Nueva clase" / click en una clase) como desde la ficha de un alumno
 * ("+ Agendar clase"), en cuyo caso el alumno viene fijo vía `alumnoFijo`.
 */
@Component({
  selector: 'app-clase-form-modal',
  imports: [DatePipe, FormsModule],
  templateUrl: './clase-form-modal.html',
  styleUrl: './clase-form-modal.scss',
})
export class ClaseFormModal implements OnInit {
  @Input() modo: ModoClaseForm = 'crear';
  @Input() clase: Clase | null = null; // presente en 'editar' y 'asistencia'
  @Input() alumnoFijo: Alumno | null = null; // fija y bloquea el alumno (desde la ficha del alumno)
  @Input() horaInicioSugerida: Date | null = null; // prellenar al crear (p. ej. clic en el calendario)

  // Emite la clase ya creada/actualizada/cancelada, para que quien la use pueda pintarla
  // de inmediato sin tener que volver a pedir todo el rango al backend.
  @Output() guardado = new EventEmitter<Clase>();
  @Output() cerrado = new EventEmitter<void>();

  readonly EstadoClase = EstadoClase;
  readonly estadosClase = ESTADOS_CLASE;
  readonly tiposPractica = TIPOS_PRACTICA;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly nivelesEvaluacion = NIVELES_EVALUACION;
  readonly nivelLabel = NIVEL_LABEL;

  // Solo se usa en modo 'asistencia', al marcar una clase como Completada
  evaluacion = { nivel: NivelEvaluacion.EN_PROGRESO, observaciones: '' };

  guardando = signal(false);
  error = signal<string | null>(null);
  formData: ClaseFormData = this.formVacio();

  // Cota mínima para el <input type="date">, fijada al abrir el formulario — solo se aplica en
  // modo 'crear' (ver plantilla); al editar, una clase ya pasada debe poder seguir editándose
  // mientras no se reprograme, igual que valida el backend (rechazarSiEsPasado).
  readonly minFecha = toFechaLocal(new Date());

  alumnos = signal<Alumno[]>([]);
  instructores = signal<Instructor[]>([]);
  vehiculos = signal<Vehiculo[]>([]);

  // null = todavía no se consultó (o falló la consulta): no se oculta ningún bloque, el backend
  // igual valida al guardar. Una vez que responde, solo quedan seleccionables los bloques libres
  // para el alumno/instructor/vehículo ya elegidos (ver opcionesSlot).
  private slotsLibres = signal<Set<number> | null>(null);
  cargandoSlots = signal(false);

  constructor(
    private horariosService: HorariosService,
    private alumnosService: AlumnosService,
    private instructoresService: InstructoresService,
    private vehiculosService: VehiculosService,
    private evaluacionesService: EvaluacionesService,
  ) {}

  ngOnInit() {
    // En modo asistencia no se reprograma la clase, así que no hace falta cargar estos catálogos.
    if (this.modo !== 'asistencia') {
      this.alumnosService.listar().subscribe((data) => this.alumnos.set(data));
      this.instructoresService.listar().subscribe((data) => this.instructores.set(data));
      this.vehiculosService.listar().subscribe((data) => this.vehiculos.set(data));
    }

    if (this.clase) {
      const inicio = new Date(this.clase.horaInicio);
      this.formData = {
        alumnoId: this.clase.alumno.id,
        instructorId: this.clase.instructor.id,
        vehiculoId: this.clase.vehiculo?.id ?? '',
        fecha: toFechaLocal(inicio),
        horaInicio: inicio.getHours(),
        tipoPractica: this.clase.tipoPractica,
        notas: this.clase.notas ?? '',
        estado: this.clase.estado,
      };
    } else {
      const { fecha, hora } = this.horaInicioSugerida ? slotDesde(this.horaInicioSugerida) : proximoSlotDisponible();
      this.formData = {
        ...this.formVacio(),
        alumnoId: this.alumnoFijo?.id ?? '',
        fecha: toFechaLocal(fecha),
        horaInicio: hora,
      };
    }

    this.actualizarSlotsLibres();
  }

  // Bloques seleccionables en el <select>. Si la clase que se está editando tiene un horario
  // "legado" (de antes de que existieran los bloques fijos, ej. 8am) se agrega como opción extra
  // para no perder el valor actual — no se ofrece para clases nuevas. Los que ya están ocupados
  // por el alumno/instructor/vehículo elegidos (ver actualizarSlotsLibres) se excluyen, salvo el
  // que ya está seleccionado (para no hacerlo desaparecer solo por haber cambiado otro campo).
  get opcionesSlot(): OpcionSlot[] {
    const base = HORAS_INICIO_VALIDAS.map((valor) => ({ valor, etiqueta: etiquetaSlot(valor) }));
    const actual = this.formData.horaInicio;
    const conLegado =
      actual === '' || HORAS_INICIO_VALIDAS.includes(actual)
        ? base
        : [...base, { valor: actual, etiqueta: `${etiquetaSlot(actual)} (horario anterior)` }].sort((a, b) => a.valor - b.valor);

    const libres = this.slotsLibres();
    if (libres === null) return conLegado;
    return conLegado.filter((o) => libres.has(o.valor) || o.valor === actual);
  }

  // Se llama al abrir el formulario y cada vez que cambian fecha/alumno/instructor/vehículo (ver
  // (ngModelChange) en la plantilla) — vuelve a consultar cuáles de los 5 bloques siguen libres.
  onFiltroSlotCambiado() {
    this.actualizarSlotsLibres();
  }

  private actualizarSlotsLibres() {
    if (this.modo === 'asistencia' || !this.formData.fecha) return;

    const [anio, mes, dia] = this.formData.fecha.split('-').map(Number);
    const fecha = new Date(anio, mes - 1, dia);

    this.cargandoSlots.set(true);
    this.horariosService
      .bloquesLibres(
        fecha,
        {
          alumnoId: this.formData.alumnoId || undefined,
          instructorId: this.formData.instructorId || undefined,
          vehiculoId: this.formData.vehiculoId || undefined,
        },
        this.clase?.id,
      )
      .subscribe({
        next: (bloques) => {
          this.slotsLibres.set(new Set(bloques));
          this.cargandoSlots.set(false);
        },
        // Si falla la consulta no se bloquea el formulario: se muestran los 5 bloques y el
        // backend igual valida al guardar (ver validarSinTraslape).
        error: () => {
          this.slotsLibres.set(null);
          this.cargandoSlots.set(false);
        },
      });
  }

  guardar() {
    this.error.set(null);

    if (this.modo === 'asistencia' && this.clase) {
      const claseId = this.clase.id;
      this.guardando.set(true);
      this.horariosService.actualizar(claseId, { estado: this.formData.estado, notas: this.formData.notas }).subscribe({
        next: (clase) => {
          // La evaluación solo tiene sentido si la clase efectivamente se dictó
          if (this.formData.estado === EstadoClase.COMPLETADA) {
            this.evaluacionesService.guardar({ claseId, ...this.evaluacion }).subscribe({
              next: () => this.exito(clase),
              // La clase ya se guardó bien; que falle solo la evaluación no debe verse como error total
              error: () => this.exito(clase),
            });
          } else {
            this.exito(clase);
          }
        },
        error: (err: HttpErrorResponse) => this.fallo(err),
      });
      return;
    }

    if (!this.formData.fecha || this.formData.horaInicio === '') {
      this.error.set('Selecciona la fecha y el horario de la clase.');
      return;
    }
    const { horaInicio, horaFin } = this.construirRango(this.formData.fecha, this.formData.horaInicio);
    if (horaInicio < new Date() && this.seEstaMoviendoElHorario(horaInicio, horaFin)) {
      this.error.set('No se pueden programar clases en una fecha u hora que ya pasó.');
      return;
    }
    if (!this.formData.alumnoId || !this.formData.instructorId) {
      this.error.set('Selecciona alumno e instructor.');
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

    this.guardando.set(true);

    if (this.modo === 'crear') {
      this.horariosService.crear(payload).subscribe({ next: (clase) => this.exito(clase), error: (err) => this.fallo(err) });
    } else {
      this.horariosService
        .actualizar(this.clase!.id, { ...payload, estado: this.formData.estado })
        .subscribe({ next: (clase) => this.exito(clase), error: (err) => this.fallo(err) });
    }
  }

  /** Combina la fecha (yyyy-MM-dd) y la hora del bloque elegido en los Date de inicio/fin (+2h). */
  private construirRango(fecha: string, hora: number): { horaInicio: Date; horaFin: Date } {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    const horaInicio = new Date(anio, mes - 1, dia, hora, 0, 0, 0);
    const horaFin = new Date(horaInicio.getTime() + DURACION_DEFECTO_HORAS * 3600000);
    return { horaInicio, horaFin };
  }

  // true si es una clase nueva, o si el horario cambió respecto al de la clase existente —
  // ver nota en minFecha: no se debe bloquear guardar una clase ya pasada si no se la mueve.
  private seEstaMoviendoElHorario(horaInicio: Date, horaFin: Date): boolean {
    if (!this.clase) return true;
    return horaInicio.getTime() !== new Date(this.clase.horaInicio).getTime() || horaFin.getTime() !== new Date(this.clase.horaFin).getTime();
  }

  cancelarClase() {
    if (!this.clase) return;
    if (!confirm('¿Cancelar esta clase? El horario quedará libre.')) return;

    this.guardando.set(true);
    this.horariosService
      .eliminar(this.clase.id)
      .subscribe({ next: (clase) => this.exito(clase), error: (err) => this.fallo(err) });
  }

  cerrar() {
    this.cerrado.emit();
  }

  private exito(clase: Clase) {
    this.guardando.set(false);
    this.guardado.emit(clase);
  }

  private fallo(err: HttpErrorResponse) {
    this.guardando.set(false);
    this.error.set(err.error?.message ?? 'No se pudo guardar la clase.');
  }

  private formVacio(): ClaseFormData {
    return {
      alumnoId: '',
      instructorId: '',
      vehiculoId: '',
      fecha: '',
      horaInicio: '',
      tipoPractica: TipoPractica.VIA_PUBLICA,
      notas: '',
      estado: EstadoClase.PROGRAMADA,
    };
  }
}
