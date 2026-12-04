import { Subscription, tap } from 'rxjs';
import { InscripcionesService } from '../../../core/services/inscripciones.service';
import { Inscripcion } from '../../../core/models/inscripcion.model';
import { CargaLista } from '../../../shared/utils/carga-lista';
import { inject, OnDestroy } from '@angular/core';
import { Component, EventEmitter, Input, OnInit, Output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { HorariosService } from '../../../core/services/horarios.service';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InstructoresService } from '../../../core/services/instructores.service';
import { VehiculosService } from '../../../core/services/vehiculos.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';
import {
  AlumnoLibreDatos,
  AlumnoLibreEncontrado,
  Clase,
  EstadoClase,
  TIPO_PRACTICA_LABEL,
  TipoPractica,
} from '../../../core/models/clase.model';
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

// Horas de inicio válidas para una clase — mismas que valida el backend (ver
// generarHorasInicioValidas/HORAS_INICIO_VALIDAS en horarios.service.ts): cualquier hora en punto
// entre las 05:00 y las 22:00, sin que la clase (siempre de 2h) se cruce con el refrigerio de 1 a 2pm.
const HORA_APERTURA = 5;
const HORA_CIERRE = 22;
const ALMUERZO_INICIO = 13;
const ALMUERZO_FIN = 14;
const DURACION_DEFECTO_HORAS = 2;

function generarHorasInicioValidas(): number[] {
  const horas: number[] = [];
  for (let hora = HORA_APERTURA; hora + DURACION_DEFECTO_HORAS <= HORA_CIERRE; hora++) {
    const finBloque = hora + DURACION_DEFECTO_HORAS;
    const cruzaRefrigerio = hora < ALMUERZO_FIN && finBloque > ALMUERZO_INICIO;
    if (!cruzaRefrigerio) horas.push(hora);
  }
  return horas;
}

const HORAS_INICIO_VALIDAS = generarHorasInicioValidas();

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

function formatoHora24(hora: number): string {
  return `${String(hora).padStart(2, '0')}:00`;
}

function etiquetaSlot(hora: number): string {
  return `${formatoHora24(hora)} - ${formatoHora24(hora + DURACION_DEFECTO_HORAS)}`;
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
export class ClaseFormModal implements OnInit, OnDestroy {
  private inscripcionesService = inject(InscripcionesService);
  readonly cargaInscripciones = new CargaLista<Inscripcion>();
  inscripcionId = '';
  private ultimoAlumno = '';
  private peticionSlots?: Subscription;
  private peticionDia?: Subscription;
  private catalogos = new Subscription();
  clasesDia = signal<Clase[]>([]);
  cargandoRecursos = signal(false);
  errorRecursos = signal('');
  private diaConsultado = '';

  ngOnDestroy() {
    this.cargaInscripciones.destruir();
    this.peticionSlots?.unsubscribe();
    this.peticionDia?.unsubscribe();
    this.catalogos.unsubscribe();
    clearTimeout(this.temporizadorBusquedaLibre);
  }

  // --- Alumno libre (solo al crear, y no desde la ficha de un alumno) ---------------------------
  // Persona que pide 1-2 clases sueltas sin inscribirse: se escribe nombre + celular en vez de
  // elegirla de la lista, y la clase no descuenta de un plan sino de las clases que pidió (ver
  // backend horarios/solicitud-libre.ts). El celular la identifica si vuelve.
  esLibre = false;
  libre: AlumnoLibreDatos = { nombre: '', telefono: '', clasesSolicitadas: 1 };
  // Resultado de buscar el celular: si ya existe ese alumno libre, y si le quedan clases por
  // agendar de un pedido anterior (en ese caso esta clase se descuenta de ahí).
  libreEncontrado = signal<AlumnoLibreEncontrado | null>(null);
  buscandoLibre = signal(false);
  private temporizadorBusquedaLibre?: ReturnType<typeof setTimeout>;
  private nombreAutocompletado = '';

  // En la lista para elegir solo van los alumnos inscritos: a un alumno libre se lo agenda con el
  // check (por su celular), ya que no tiene plan del cual descontar la clase.
  alumnosSeleccionables() {
    return this.modo === 'crear'
      ? this.alumnos().filter((a) => a.tipo !== 'LIBRE')
      : this.alumnos();
  }

  onLibreToggle() {
    this.error.set(null);
    this.formData.alumnoId = '';
    this.inscripcionId = '';
    this.ultimoAlumno = '';
    this.libre = { nombre: '', telefono: '', clasesSolicitadas: 1 };
    this.libreEncontrado.set(null);
    this.actualizarSlotsLibres();
  }

  onTelefonoLibreCambiado() {
    clearTimeout(this.temporizadorBusquedaLibre);
    const digitos = this.libre.telefono.replace(/\D/g, '');
    if (digitos.length < 6) {
      this.limpiarLibreEncontrado();
      return;
    }
    // Espera a que se termine de escribir en vez de consultar en cada tecla.
    this.temporizadorBusquedaLibre = setTimeout(() => {
      this.buscandoLibre.set(true);
      this.horariosService.buscarAlumnoLibre(this.libre.telefono).subscribe({
        next: (r) => {
          this.buscandoLibre.set(false);
          this.libreEncontrado.set(r);
          // Se completa el nombre con el registrado, salvo que ya se haya escrito otro a mano.
          if (r.alumno && (!this.libre.nombre.trim() || this.libre.nombre === this.nombreAutocompletado)) {
            this.libre.nombre = r.alumno.nombre;
            this.nombreAutocompletado = r.alumno.nombre;
          }
          this.actualizarSlotsLibres();
        },
        // Si falla la búsqueda no se bloquea nada: el backend igual lo reconoce al guardar.
        error: () => {
          this.buscandoLibre.set(false);
          this.libreEncontrado.set(null);
        },
      });
    }, 400);
  }

  private limpiarLibreEncontrado() {
    if (this.libre.nombre === this.nombreAutocompletado) this.libre.nombre = '';
    this.nombreAutocompletado = '';
    if (this.libreEncontrado()) {
      this.libreEncontrado.set(null);
      this.actualizarSlotsLibres();
    }
  }

  /** Alumno cuyas clases cuentan como choque al filtrar horarios libres. */
  private alumnoIdParaSlots(): string | undefined {
    if (this.esLibre) return this.libreEncontrado()?.alumno?.id;
    return this.formData.alumnoId || undefined;
  }
  reintentarPlanes() {
    this.ultimoAlumno = '';
    this.onFiltroSlotCambiado();
  }
  inscripcionesDisponibles() {
    return this.cargaInscripciones.datos().filter((i) => this.planElegible(i));
  }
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

  // Se muestra/guarda cuando la clase queda en estado Completada (modo 'asistencia' o 'editar', ver
  // plantilla) — prellenado en ngOnInit con la evaluación existente si ya se había registrado una.
  evaluacion = {
    nivel: NivelEvaluacion.EN_PROGRESO,
    observaciones: '',
    logros: '',
    porMejorar: '',
    proximaClase: '',
  };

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
      this.catalogos.add(this.alumnosService.listar().subscribe({ next: data => this.alumnos.set(data), error: () => this.error.set('No se pudieron cargar los alumnos. Cierra y vuelve a abrir el formulario.') }));
      this.catalogos.add(this.instructoresService.listar().subscribe({ next: data => { this.instructores.set(data); }, error: () => this.error.set('No se pudieron cargar los instructores. Cierra y vuelve a abrir el formulario.') }));
      this.catalogos.add(this.vehiculosService.listar().subscribe({ next: data => { this.vehiculos.set(data); this.autocompletarVehiculo(); }, error: () => this.error.set('No se pudieron cargar los vehículos. Cierra y vuelve a abrir el formulario.') }));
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
      // Ya tenía una evaluación (p. ej. se reabre para corregir el nivel): se precarga en vez de
      // dejar los valores por defecto, que la pisarían sin querer al tocar "Guardar".
      if (this.clase.evaluacion) {
        this.evaluacion = {
          nivel: this.clase.evaluacion.nivel,
          observaciones: this.clase.evaluacion.observaciones ?? '',
          logros: this.clase.evaluacion.logros ?? '',
          porMejorar: this.clase.evaluacion.porMejorar ?? '',
          proximaClase: this.clase.evaluacion.proximaClase ?? '',
        };
      }
    } else {
      // Una sugerida en el pasado (o sin bloques libres ya ese día) cae al próximo bloque disponible.
      const sugerido = this.horaInicioSugerida ? slotDesde(this.horaInicioSugerida) : null;
      const { fecha, hora } =
        sugerido && new Date(sugerido.fecha).setHours(sugerido.hora, 0, 0, 0) > Date.now()
          ? sugerido
          : proximoSlotDisponible();
      this.formData = {
        ...this.formVacio(),
        alumnoId: this.alumnoFijo?.id ?? '',
        fecha: toFechaLocal(fecha),
        horaInicio: hora,
      };
    }

    this.onFiltroSlotCambiado();
  }

  // Horas seleccionables en el <select>. Si la clase que se está editando tiene un horario
  // "legado" (de antes de las reglas actuales de horario laboral, ej. 8:30am o antes de las 05:00)
  // se agrega como opción extra para no perder el valor actual — no se ofrece para clases nuevas,
  // y como bloquesLibres solo conoce las horas en punto de HORAS_INICIO_VALIDAS, el legado se
  // mantiene siempre (nunca podría salir "libre"). Las horas válidas, en cambio, se filtran
  // estrictamente por disponibilidad real: una ya ocupada por el alumno/instructor/vehículo
  // elegidos no debe quedar seleccionable — salvo que sea el horario que la clase ya tenía sin
  // moverlo (ver esHorarioActualSinMover): bloquesLibres también descarta las horas que ya pasaron
  // (para no ofrecerlas al crear una clase nueva), y una clase ya pasada debe seguir editable
  // mientras no se la reprograme, igual que el backend (rechazarSiEsPasado se salta si no se mueve).
  get opcionesSlot(): OpcionSlot[] {
    const base = HORAS_INICIO_VALIDAS.map((valor) => ({ valor, etiqueta: etiquetaSlot(valor) }));
    const actual = this.formData.horaInicio;
    const esLegado = actual !== '' && !HORAS_INICIO_VALIDAS.includes(actual);
    const conLegado = esLegado
      ? [...base, { valor: actual, etiqueta: `${etiquetaSlot(actual)} (horario anterior)` }].sort(
          (a, b) => a.valor - b.valor,
        )
      : base;

    const libres = this.slotsLibres();
    if (libres === null) return conLegado;
    const mantenerActual = esLegado || this.esHorarioActualSinMover();
    return conLegado.filter((o) => (mantenerActual && o.valor === actual) || libres.has(o.valor));
  }

  // true si formData.fecha/horaInicio siguen siendo exactamente el horario que la clase ya tenía
  // (sin importar si alumno/instructor/vehículo cambiaron) — ver seEstaMoviendoElHorario, misma
  // comparación que usa guardar() para no bloquear el "ya pasó" cuando no se reprograma.
  private esHorarioActualSinMover(): boolean {
    if (!this.clase || !this.formData.fecha || this.formData.horaInicio === '') return false;
    const { horaInicio } = this.construirRango(this.formData.fecha, this.formData.horaInicio);
    return horaInicio.getTime() === new Date(this.clase.horaInicio).getTime();
  }

  // Se llama al abrir el formulario y cada vez que cambian fecha/alumno/instructor/vehículo (ver
  // (ngModelChange) en la plantilla) — vuelve a consultar cuáles horas siguen libres.
  onFiltroSlotCambiado() {
    // Al crear no se acepta una fecha anterior a hoy aunque se escriba a mano (el `min` del
    // <input type="date"> solo limita el selector): vuelve a hoy.
    if (this.modo === 'crear' && this.formData.fecha && this.formData.fecha < this.minFecha) {
      this.formData.fecha = this.minFecha;
      this.error.set('No se pueden programar clases en una fecha que ya pasó.');
    }
    if (this.modo === 'crear' && !this.esLibre && this.formData.alumnoId !== this.ultimoAlumno) {
      this.ultimoAlumno = this.formData.alumnoId;
      this.inscripcionId = '';
      if (this.ultimoAlumno)
        this.cargaInscripciones.cargar(this.inscripcionesService.listar(this.ultimoAlumno).pipe(tap(planes => this.autocompletarPlan(planes))));
      else this.cargaInscripciones.fallar('Selecciona un alumno');
    }
    if (this.modo === 'crear') {
      this.autocompletarPlan(this.cargaInscripciones.datos());
      this.actualizarRecursos();
    }
    this.actualizarSlotsLibres();
  }

  private planElegible(i: Inscripcion) {
    return i.activo && i.estado === 'ACTIVA' && i.horasDisponibles >= 2 &&
      (!this.formData.fecha || i.fechaInicio.slice(0, 10) <= this.formData.fecha);
  }

  private autocompletarPlan(planes: Inscripcion[]) {
    const disponibles = planes.filter(i => this.planElegible(i)).sort((a,b) => a.fechaInicio.localeCompare(b.fechaInicio) || a.id.localeCompare(b.id));
    if (!disponibles.some(i => i.id === this.inscripcionId)) this.inscripcionId = disponibles[0]?.id ?? '';
  }

  private academiaAlumno() {
    return this.alumnoFijo?.academiaId ?? this.alumnos().find(a => a.id === this.formData.alumnoId)?.academiaId;
  }

  // Completada / No asistió solo se pueden marcar cuando la clase ya empezó — mismo criterio que
  // HorariosService.update en el backend. Una clase que ya tenía ese estado (dato legado) se deja
  // tal cual mientras no se mueva su horario.
  estadoBloqueado(valor: EstadoClase): boolean {
    if (valor !== EstadoClase.COMPLETADA && valor !== EstadoClase.NO_ASISTIO) return false;
    if (this.clase?.estado === valor && this.esHorarioActualSinMover()) return false;
    if (!this.formData.fecha || this.formData.horaInicio === '') return false;
    const { horaInicio } = this.construirRango(this.formData.fecha, this.formData.horaInicio);
    return horaInicio.getTime() > Date.now();
  }

  private ocupado(id: string, tipo: 'instructor' | 'vehiculo') {
    if (!this.formData.fecha || this.formData.horaInicio === '') return true;
    const { horaInicio, horaFin } = this.construirRango(this.formData.fecha, this.formData.horaInicio);
    return this.clasesDia().some(c => c.id !== this.clase?.id && c.estado !== EstadoClase.CANCELADA &&
      c[tipo]?.id === id && new Date(c.horaInicio) < horaFin && new Date(c.horaFin) > horaInicio);
  }

  instructoresDisponibles() {
    if (this.modo !== 'crear') return this.instructores();
    if (this.cargandoRecursos() || this.errorRecursos() || this.diaConsultado !== this.formData.fecha) return [];
    const academia = this.academiaAlumno();
    return this.instructores().filter(i => i.activo && (!academia || i.academiaId === academia) && !this.ocupado(i.id, 'instructor'));
  }

  vehiculosDisponibles() {
    if (this.modo !== 'crear') return this.vehiculos();
    if (this.cargandoRecursos() || this.errorRecursos() || this.diaConsultado !== this.formData.fecha) return [];
    const academia = this.academiaAlumno();
    return this.vehiculos().filter(v => v.activo && (!academia || v.academiaId === academia) && !this.ocupado(v.id, 'vehiculo'));
  }

  onInstructorCambiado() {
    if (this.modo === 'crear') { this.formData.vehiculoId = ''; this.autocompletarVehiculo(); }
    this.actualizarSlotsLibres();
  }

  onVehiculoCambiado() { this.actualizarSlotsLibres(); }

  private autocompletarVehiculo() {
    if (this.modo !== 'crear' || !this.formData.instructorId || this.formData.vehiculoId) return;
    this.formData.vehiculoId = this.vehiculosDisponibles()
      .filter(v => (v.instructorId ?? v.instructor?.id) === this.formData.instructorId)
      .sort((a,b) => a.placa.localeCompare(b.placa))[0]?.id ?? '';
  }

  private reconciliarRecursos() {
    if (this.formData.instructorId && !this.instructoresDisponibles().some(i => i.id === this.formData.instructorId)) {
      this.formData.instructorId = ''; this.formData.vehiculoId = '';
    }
    if (this.formData.vehiculoId && !this.vehiculosDisponibles().some(v => v.id === this.formData.vehiculoId)) this.formData.vehiculoId = '';
    this.autocompletarVehiculo();
  }

  actualizarRecursos() {
    this.peticionDia?.unsubscribe();
    this.diaConsultado = '';
    this.clasesDia.set([]);
    this.errorRecursos.set('');
    if (!this.formData.fecha || this.formData.horaInicio === '') { this.cargandoRecursos.set(false); return; }
    const fecha = this.formData.fecha;
    const { horaInicio: desde } = this.construirRango(fecha, 0);
    const hasta = new Date(desde); hasta.setDate(hasta.getDate() + 1);
    this.cargandoRecursos.set(true);
    this.peticionDia = this.horariosService.semana(desde, hasta).subscribe({
      next: clases => { this.clasesDia.set(clases); this.diaConsultado = fecha; this.cargandoRecursos.set(false); this.reconciliarRecursos(); },
      error: () => { this.cargandoRecursos.set(false); this.errorRecursos.set('No se pudo comprobar la disponibilidad. Reintenta antes de guardar.'); },
    });
  }

  private actualizarSlotsLibres() {
    if (this.modo === 'asistencia' || !this.formData.fecha) return;

    const [anio, mes, dia] = this.formData.fecha.split('-').map(Number);
    const fecha = new Date(anio, mes - 1, dia);

    this.peticionSlots?.unsubscribe();
    this.cargandoSlots.set(true);
    this.peticionSlots = this.horariosService
      .bloquesLibres(
        fecha,
        {
          alumnoId: this.alumnoIdParaSlots(),
          instructorId: this.modo === 'crear' ? undefined : this.formData.instructorId || undefined,
          vehiculoId: this.modo === 'crear' ? undefined : this.formData.vehiculoId || undefined,
        },
        this.clase?.id,
      )
      .subscribe({
        next: (bloques) => {
          const libres = new Set(bloques);
          this.slotsLibres.set(libres);
          this.cargandoSlots.set(false);

          // El bloque que tenía elegido dejó de estar libre (p. ej. se cambió a un instructor que
          // ya tiene clase ahí): se limpia en vez de dejarlo seleccionado pero oculto del <select>,
          // que confundiría al mostrar "Selecciona un horario" con un valor inválido por debajo.
          // Excepto si es el horario que la clase ya tenía sin moverlo (ver esHorarioActualSinMover):
          // bloquesLibres descarta las horas ya pasadas, y no por eso una clase pasada deja de ser
          // editable — si no, jamás se podría reabrir/corregir una clase ya dictada.
          const actual = this.formData.horaInicio;
          const esLegado = actual !== '' && !HORAS_INICIO_VALIDAS.includes(actual);
          const mantenerActual = esLegado || this.esHorarioActualSinMover();
          if (actual !== '' && !mantenerActual && !libres.has(actual)) {
            this.formData.horaInicio = '';
            if (this.modo === 'crear') { this.formData.instructorId = ''; this.formData.vehiculoId = ''; }
          }
        },
        // Si falla la consulta no se bloquea el formulario: se muestran todas las horas válidas y
        // el backend igual valida al guardar (ver validarSinTraslape).
        error: () => {
          this.slotsLibres.set(null);
          this.cargandoSlots.set(false);
        },
      });
  }

  guardar() {
    if (this.guardando()) return;
    this.error.set(null);

    if (this.modo === 'asistencia' && this.clase) {
      this.guardando.set(true);
      this.horariosService
        .actualizar(this.clase.id, {
          estado: this.formData.estado,
          notas: this.formData.notas,
          evaluacion: this.formData.estado === EstadoClase.COMPLETADA ? this.evaluacion : undefined,
        })
        .subscribe({
          next: (clase) => this.exito(clase),
          error: (err: HttpErrorResponse) => this.fallo(err),
        });
      return;
    }

    if (!this.formData.fecha || this.formData.horaInicio === '') {
      this.error.set('Selecciona la fecha y el horario de la clase.');
      return;
    }
    const { horaInicio, horaFin } = this.construirRango(
      this.formData.fecha,
      this.formData.horaInicio,
    );
    if (horaInicio < new Date() && this.seEstaMoviendoElHorario(horaInicio, horaFin)) {
      this.error.set('No se pueden programar clases en una fecha u hora que ya pasó.');
      return;
    }
    if (this.modo === 'crear' && this.esLibre) {
      this.guardarLibre(horaInicio, horaFin);
      return;
    }

    if (!this.formData.alumnoId || !this.formData.instructorId) {
      this.error.set('Selecciona alumno e instructor.');
      return;
    }

    if (this.modo === 'crear' && (this.cargandoSlots() || this.cargandoRecursos() || this.errorRecursos() || !this.instructoresDisponibles().some(i => i.id === this.formData.instructorId) || (this.formData.vehiculoId && !this.vehiculosDisponibles().some(v => v.id === this.formData.vehiculoId)))) {
      this.error.set('Comprueba la disponibilidad y selecciona un instructor y vehículo libres.'); return;
    }
    if (this.modo === 'crear' && !this.inscripcionId) {
      this.error.set('Selecciona el plan contratado para esta clase.');
      return;
    }
    const payload = {
      ...(this.modo === 'crear'
        ? {
            academiaId:
              this.alumnoFijo?.academiaId ??
              this.alumnos().find((a) => a.id === this.formData.alumnoId)?.academiaId,
          }
        : {}),
      inscripcionId: this.inscripcionId || undefined,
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
      this.horariosService
        .crear(payload)
        .subscribe({ next: (clase) => this.exito(clase), error: (err) => this.fallo(err) });
    } else {
      this.horariosService
        .actualizar(this.clase!.id, {
          ...payload,
          estado: this.formData.estado,
          evaluacion: this.formData.estado === EstadoClase.COMPLETADA ? this.evaluacion : undefined,
        })
        .subscribe({ next: (clase) => this.exito(clase), error: (err) => this.fallo(err) });
    }
  }

  private guardarLibre(horaInicio: Date, horaFin: Date) {
    const nombre = this.libre.nombre.trim();
    const clases = Number(this.libre.clasesSolicitadas);
    if (!nombre) {
      this.error.set('Escribe el nombre del alumno libre.');
      return;
    }
    if (this.libre.telefono.replace(/\D/g, '').length < 6) {
      this.error.set('Escribe un número de celular válido.');
      return;
    }
    if (!this.libreEncontrado()?.solicitudAbierta && (!Number.isInteger(clases) || clases < 1)) {
      this.error.set('Indica cuántas clases pide (al menos 1).');
      return;
    }
    // Mismo chequeo de disponibilidad que una clase normal (ver guardar()).
    if (
      this.cargandoSlots() ||
      this.cargandoRecursos() ||
      this.errorRecursos() ||
      !this.instructoresDisponibles().some((i) => i.id === this.formData.instructorId) ||
      (this.formData.vehiculoId &&
        !this.vehiculosDisponibles().some((v) => v.id === this.formData.vehiculoId))
    ) {
      this.error.set('Comprueba la disponibilidad y selecciona un instructor y vehículo libres.');
      return;
    }

    this.guardando.set(true);
    this.horariosService
      .crear({
        // Un alumno libre nuevo aún no existe: la academia sale del instructor elegido (solo
        // importa para SUPER_ADMIN; a un ADMIN_ACADEMIA el backend le fija la suya).
        academiaId: this.instructores().find((i) => i.id === this.formData.instructorId)
          ?.academiaId,
        alumnoLibre: { nombre, telefono: this.libre.telefono, clasesSolicitadas: clases || 1 },
        instructorId: this.formData.instructorId,
        vehiculoId: this.formData.vehiculoId || undefined,
        horaInicio: horaInicio.toISOString(),
        horaFin: horaFin.toISOString(),
        tipoPractica: this.formData.tipoPractica,
        notas: this.formData.notas || undefined,
      })
      .subscribe({ next: (clase) => this.exito(clase), error: (err) => this.fallo(err) });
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
    return (
      horaInicio.getTime() !== new Date(this.clase.horaInicio).getTime() ||
      horaFin.getTime() !== new Date(this.clase.horaFin).getTime()
    );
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
