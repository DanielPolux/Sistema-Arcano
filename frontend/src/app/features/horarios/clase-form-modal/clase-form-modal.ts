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

// Una clase siempre dura 2 horas por defecto (ver README) — se usa tanto para prellenar
// al abrir el formulario como para el auto-ajuste al cambiar la hora de inicio.
const DURACION_DEFECTO_HORAS = 2;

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

function proximaHoraRedonda(): Date {
  const d = new Date();
  d.setMinutes(d.getMinutes() < 30 ? 30 : 0, 0, 0);
  if (d.getMinutes() === 0) d.setHours(d.getHours() + 1);
  return d;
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

  // Cota mínima para el <input datetime-local> de inicio, fijada al abrir el formulario — solo
  // se aplica en modo 'crear' (ver plantilla); al editar, una clase ya pasada debe poder seguir
  // editándose mientras no se reprograme, igual que valida el backend (rechazarSiEsPasado).
  readonly minFechaHora = toDatetimeLocal(new Date());

  alumnos = signal<Alumno[]>([]);
  instructores = signal<Instructor[]>([]);
  vehiculos = signal<Vehiculo[]>([]);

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
      this.formData = {
        alumnoId: this.clase.alumno.id,
        instructorId: this.clase.instructor.id,
        vehiculoId: this.clase.vehiculo?.id ?? '',
        horaInicio: toDatetimeLocal(new Date(this.clase.horaInicio)),
        horaFin: toDatetimeLocal(new Date(this.clase.horaFin)),
        tipoPractica: this.clase.tipoPractica,
        notas: this.clase.notas ?? '',
        estado: this.clase.estado,
      };
    } else {
      const inicio = this.horaInicioSugerida ?? proximaHoraRedonda();
      this.formData = {
        ...this.formVacio(),
        alumnoId: this.alumnoFijo?.id ?? '',
        horaInicio: toDatetimeLocal(inicio),
        horaFin: toDatetimeLocal(new Date(inicio.getTime() + DURACION_DEFECTO_HORAS * 3600000)),
      };
    }
  }

  /** Al elegir la hora de inicio, se propone un turno de 2 horas; el fin se puede ajustar a mano después. */
  onHoraInicioChange() {
    const inicio = new Date(this.formData.horaInicio);
    if (isNaN(inicio.getTime())) return;
    this.formData.horaFin = toDatetimeLocal(new Date(inicio.getTime() + DURACION_DEFECTO_HORAS * 3600000));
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

    const horaInicio = new Date(this.formData.horaInicio);
    const horaFin = new Date(this.formData.horaFin);
    if (isNaN(horaInicio.getTime()) || isNaN(horaFin.getTime()) || horaInicio >= horaFin) {
      this.error.set('Revisa las fechas: la hora de inicio debe ser antes que la de fin.');
      return;
    }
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

  // true si es una clase nueva, o si el horario cambió respecto al de la clase existente —
  // ver nota en minFechaHora: no se debe bloquear guardar una clase ya pasada si no se la mueve.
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
      horaInicio: '',
      horaFin: '',
      tipoPractica: TipoPractica.VIA_PUBLICA,
      notas: '',
      estado: EstadoClase.PROGRAMADA,
    };
  }
}
