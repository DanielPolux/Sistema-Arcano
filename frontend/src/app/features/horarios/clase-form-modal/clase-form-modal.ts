import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription, tap } from 'rxjs';
import { HorariosService } from '../../../core/services/horarios.service';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InstructoresService } from '../../../core/services/instructores.service';
import { VehiculosService } from '../../../core/services/vehiculos.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';
import { InscripcionesService } from '../../../core/services/inscripciones.service';
import { Inscripcion } from '../../../core/models/inscripcion.model';
import { CargaLista } from '../../../shared/utils/carga-lista';
import {
  Clase,
  EstadoClase,
  TIPO_PRACTICA_LABEL,
  TipoPractica,
  etiquetaClase,
  leerEtiqueta,
} from '../../../core/models/clase.model';
import { Alumno } from '../../../core/models/alumno.model';
import { Instructor } from '../../../core/models/instructor.model';
import { Vehiculo } from '../../../core/models/vehiculo.model';
import { NIVEL_LABEL, NivelEvaluacion } from '../../../core/models/evaluacion.model';
import { BuscadorAlumnoLibre } from './buscador-alumno-libre';
import {
  HORAS_INICIO_VALIDAS,
  OpcionSlot,
  construirRango,
  esHoraLegada,
  etiquetaSlot,
  slotInicial,
  toFechaLocal,
} from './horario-clase';

export type ModoClaseForm = 'crear' | 'editar' | 'asistencia';

const ESTADOS_CLASE = [
  { valor: EstadoClase.PROGRAMADA, etiqueta: 'Programada' },
  { valor: EstadoClase.COMPLETADA, etiqueta: 'Completada' },
  { valor: EstadoClase.NO_ASISTIO, etiqueta: 'No asistió' },
  { valor: EstadoClase.CANCELADA, etiqueta: 'Cancelada' },
];

const TIPOS_PRACTICA = Object.values(TipoPractica);
const NIVELES_EVALUACION = Object.values(NivelEvaluacion);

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

/**
 * Formulario de crear/editar/marcar-asistencia de una clase, usado tanto desde el calendario
 * de Horarios ("+ Nueva clase" / click en una clase) como desde la ficha de un alumno
 * ("+ Agendar clase"), en cuyo caso el alumno viene fijo vía `alumnoFijo`.
 *
 * Las reglas de horario están en horario-clase.ts y el "Alumno libre" en buscador-alumno-libre.ts.
 */
@Component({
  selector: 'app-clase-form-modal',
  imports: [DatePipe, FormsModule],
  templateUrl: './clase-form-modal.html',
  styleUrl: './clase-form-modal.scss',
})
export class ClaseFormModal implements OnInit, OnDestroy {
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

  private inscripcionesService = inject(InscripcionesService);

  guardando = signal(false);
  error = signal<string | null>(null);
  formData: ClaseFormData = this.formVacio();

  // Se muestra/guarda cuando la clase queda en estado Completada (modo 'asistencia' o 'editar', ver
  // plantilla) — prellenado en ngOnInit con la evaluación existente si ya se había registrado una.
  evaluacion = {
    nivel: NivelEvaluacion.EN_PROGRESO,
    observaciones: '',
    logros: '',
    porMejorar: '',
    proximaClase: '',
  };

  // Al crear en una fecha/hora que ya pasó se está regularizando una clase que se dictó y no se
  // registró a tiempo: se elige si quedó Completada (con evaluación) o No asistió.
  private eraRegularizacion = false;

  // Caja de texto "Etiqueta en el calendario" (solo al editar). "Clase 7 de 12" se guarda como
  // número/total (las siguientes clases del plan continúan desde ahí); otro texto, tal cual.
  etiquetaTexto = '';
  private etiquetaInicial = '';
  etiquetaAutomatica = false; // "Volver a automático": borra lo fijado a mano

  alumnos = signal<Alumno[]>([]);
  instructores = signal<Instructor[]>([]);
  vehiculos = signal<Vehiculo[]>([]);
  private catalogos = new Subscription();

  // Planes del alumno elegido (solo al crear): la clase descuenta horas del seleccionado.
  readonly cargaInscripciones = new CargaLista<Inscripcion>();
  inscripcionId = '';
  private ultimoAlumno = '';

  // Clases del día elegido, para filtrar instructores y vehículos ocupados (solo al crear).
  clasesDia = signal<Clase[]>([]);
  cargandoRecursos = signal(false);
  errorRecursos = signal('');
  private diaConsultado = '';
  private peticionDia?: Subscription;

  // null = todavía no se consultó (o falló la consulta): no se oculta ningún bloque, el backend
  // igual valida al guardar. Una vez que responde, solo quedan seleccionables los bloques libres
  // para el alumno/instructor/vehículo ya elegidos (ver opcionesSlot).
  private slotsLibres = signal<Set<number> | null>(null);
  cargandoSlots = signal(false);
  private peticionSlots?: Subscription;

  // Alumno libre (solo al crear, y no desde la ficha de un alumno).
  esLibre = false;
  readonly alumnoLibre = new BuscadorAlumnoLibre(
    (telefono) => this.horariosService.buscarAlumnoLibre(telefono),
    () => this.actualizarSlotsLibres(),
  );

  constructor(
    private horariosService: HorariosService,
    private alumnosService: AlumnosService,
    private instructoresService: InstructoresService,
    private vehiculosService: VehiculosService,
    private evaluacionesService: EvaluacionesService,
  ) {}

  ngOnInit() {
    // En modo asistencia no se reprograma la clase, así que no hace falta cargar estos catálogos.
    if (this.modo !== 'asistencia') this.cargarCatalogos();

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
      this.etiquetaTexto = this.etiquetaInicial = etiquetaClase(this.clase) ?? '';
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
      const { fecha, hora } = slotInicial(this.horaInicioSugerida);
      this.formData = {
        ...this.formVacio(),
        alumnoId: this.alumnoFijo?.id ?? '',
        fecha: toFechaLocal(fecha),
        horaInicio: hora,
      };
    }

    this.onFiltroSlotCambiado();
  }

  ngOnDestroy() {
    this.cargaInscripciones.destruir();
    this.peticionSlots?.unsubscribe();
    this.peticionDia?.unsubscribe();
    this.catalogos.unsubscribe();
    this.alumnoLibre.destruir();
  }

  private cargarCatalogos() {
    const cargar = <T>(fuente: Observable<T[]>, nombre: string, alCargar: (datos: T[]) => void) =>
      this.catalogos.add(
        fuente.subscribe({
          next: alCargar,
          error: () =>
            this.error.set(
              `No se pudieron cargar los ${nombre}. Cierra y vuelve a abrir el formulario.`,
            ),
        }),
      );
    cargar(this.alumnosService.listar(), 'alumnos', (d) => this.alumnos.set(d));
    cargar(this.instructoresService.listar(), 'instructores', (d) => this.instructores.set(d));
    cargar(this.vehiculosService.listar(), 'vehículos', (d) => {
      this.vehiculos.set(d);
      this.autocompletarVehiculo();
    });
  }

  // --- Alumno ------------------------------------------------------------------------------------

  // En la lista para elegir solo van los alumnos inscritos: a un alumno libre se lo agenda con el
  // check (por su celular), ya que no tiene plan del cual descontar la clase.
  alumnosSeleccionables() {
    return this.modo === 'crear' ? this.alumnos().filter((a) => a.tipo !== 'LIBRE') : this.alumnos();
  }

  onLibreToggle() {
    this.error.set(null);
    this.formData.alumnoId = '';
    this.inscripcionId = '';
    this.ultimoAlumno = '';
    this.alumnoLibre.reiniciar();
    this.actualizarSlotsLibres();
  }

  /** Alumno cuyas clases cuentan como choque al filtrar horarios libres. */
  private alumnoIdParaSlots(): string | undefined {
    if (this.esLibre) return this.alumnoLibre.alumnoId();
    return this.formData.alumnoId || undefined;
  }

  private academiaAlumno() {
    return (
      this.alumnoFijo?.academiaId ??
      this.alumnos().find((a) => a.id === this.formData.alumnoId)?.academiaId
    );
  }

  // --- Plan contratado ---------------------------------------------------------------------------

  reintentarPlanes() {
    this.ultimoAlumno = '';
    this.onFiltroSlotCambiado();
  }

  inscripcionesDisponibles() {
    return this.cargaInscripciones.datos().filter((i) => this.planElegible(i));
  }

  private planElegible(i: Inscripcion) {
    return (
      i.activo &&
      i.estado === 'ACTIVA' &&
      i.horasDisponibles >= 2 &&
      (!this.formData.fecha || i.fechaInicio.slice(0, 10) <= this.formData.fecha)
    );
  }

  private autocompletarPlan(planes: Inscripcion[]) {
    const disponibles = planes
      .filter((i) => this.planElegible(i))
      .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || a.id.localeCompare(b.id));
    if (!disponibles.some((i) => i.id === this.inscripcionId))
      this.inscripcionId = disponibles[0]?.id ?? '';
  }

  // --- Fecha y horario ---------------------------------------------------------------------------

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
    const conLegado = esHoraLegada(actual)
      ? [...base, { valor: actual, etiqueta: `${etiquetaSlot(actual)} (horario anterior)` }].sort(
          (a, b) => a.valor - b.valor,
        )
      : base;

    const libres = this.slotsLibres();
    if (libres === null) return conLegado;
    const mantener = this.mantenerHorarioActual();
    return conLegado.filter((o) => (mantener && o.valor === actual) || libres.has(o.valor));
  }

  // El horario elegido se conserva aunque bloquesLibres no lo devuelva si es legado o si es el que
  // la clase ya tenía sin moverlo: una clase ya pasada debe poder reabrirse y corregirse.
  private mantenerHorarioActual(): boolean {
    return esHoraLegada(this.formData.horaInicio) || this.esHorarioActualSinMover();
  }

  // true si formData.fecha/horaInicio siguen siendo exactamente el horario que la clase ya tenía
  // (sin importar si alumno/instructor/vehículo cambiaron).
  private esHorarioActualSinMover(): boolean {
    const rango = this.rangoElegido();
    return !!this.clase && !!rango && rango.horaInicio.getTime() === new Date(this.clase.horaInicio).getTime();
  }

  /** Inicio/fin según la fecha y hora elegidas, o null si falta alguna. */
  private rangoElegido(): { horaInicio: Date; horaFin: Date } | null {
    if (!this.formData.fecha || this.formData.horaInicio === '') return null;
    return construirRango(this.formData.fecha, this.formData.horaInicio);
  }

  // Completada / No asistió solo se pueden marcar cuando la clase ya empezó — mismo criterio que
  // HorariosService.update en el backend. Una clase que ya tenía ese estado (dato legado) se deja
  // tal cual mientras no se mueva su horario.
  estadoBloqueado(valor: EstadoClase): boolean {
    if (valor !== EstadoClase.COMPLETADA && valor !== EstadoClase.NO_ASISTIO) return false;
    if (this.clase?.estado === valor && this.esHorarioActualSinMover()) return false;
    const rango = this.rangoElegido();
    return !!rango && rango.horaInicio.getTime() > Date.now();
  }

  puedeEditarEtiqueta(): boolean {
    return this.modo === 'editar' && !!this.clase;
  }

  tieneEtiquetaManual(): boolean {
    return !!this.clase?.numeroManual || !!this.clase?.totalManual || !!this.clase?.etiquetaManual;
  }

  volverEtiquetaAutomatica() {
    this.etiquetaAutomatica = true;
  }

  /** Campos de etiqueta a enviar (vacío si no cambió), o null si el texto es inválido. */
  private cambiosEtiqueta(): {
    numeroManual?: number | null;
    totalManual?: number | null;
    etiquetaManual?: string | null;
  } | null {
    const clase = this.clase;
    if (!this.puedeEditarEtiqueta() || !clase) return {};
    if (this.etiquetaAutomatica)
      return { numeroManual: null, totalManual: null, etiquetaManual: null };
    const texto = this.etiquetaTexto.trim();
    if (texto === this.etiquetaInicial.trim()) return {};
    if (texto.length > 60) return null;
    // Vacía: se quita solo el texto libre y vuelve a mostrarse "Clase N de M".
    if (!texto) return { etiquetaManual: null };
    const numeros = leerEtiqueta(texto);
    // "N de M" en una clase con plan: se guarda como número/total para que las siguientes sigan.
    if (numeros && clase.numeroClase && clase.totalClases)
      return {
        etiquetaManual: null,
        ...(numeros.numero !== clase.numeroClase ? { numeroManual: numeros.numero } : {}),
        ...(numeros.total !== clase.totalClases ? { totalManual: numeros.total } : {}),
      };
    return { etiquetaManual: texto };
  }

  /** true si se está creando una clase en un horario que ya empezó (regularización). */
  esRegularizacion(): boolean {
    const rango = this.rangoElegido();
    return this.modo === 'crear' && !!rango && rango.horaInicio.getTime() <= Date.now();
  }

  /** Estados que se ofrecen: al regularizar no tiene sentido crear una clase ya cancelada. */
  estadosDisponibles() {
    return this.modo === 'crear'
      ? this.estadosClase.filter((e) => e.valor !== EstadoClase.CANCELADA)
      : this.estadosClase;
  }

  // Se llama al abrir el formulario y cada vez que cambian fecha/alumno/instructor/vehículo (ver
  // (ngModelChange) en la plantilla) — vuelve a consultar cuáles horas siguen libres.
  onFiltroSlotCambiado() {
    // Al pasar a un horario ya pasado se propone "Completada"; al volver al futuro, "Programada".
    const regularizacion = this.esRegularizacion();
    if (this.modo === 'crear' && regularizacion !== this.eraRegularizacion) {
      this.eraRegularizacion = regularizacion;
      this.formData.estado = regularizacion ? EstadoClase.COMPLETADA : EstadoClase.PROGRAMADA;
    }
    if (this.modo === 'crear' && !this.esLibre && this.formData.alumnoId !== this.ultimoAlumno) {
      this.ultimoAlumno = this.formData.alumnoId;
      this.inscripcionId = '';
      if (this.ultimoAlumno)
        this.cargaInscripciones.cargar(
          this.inscripcionesService
            .listar(this.ultimoAlumno)
            .pipe(tap((planes) => this.autocompletarPlan(planes))),
        );
      else this.cargaInscripciones.fallar('Selecciona un alumno');
    }
    if (this.modo === 'crear') {
      this.autocompletarPlan(this.cargaInscripciones.datos());
      this.actualizarRecursos();
    }
    this.actualizarSlotsLibres();
  }

  private actualizarSlotsLibres() {
    if (this.modo === 'asistencia' || !this.formData.fecha) return;

    const [anio, mes, dia] = this.formData.fecha.split('-').map(Number);
    const fecha = new Date(anio, mes - 1, dia);
    const filtrarPorRecursos = this.modo !== 'crear';

    this.peticionSlots?.unsubscribe();
    this.cargandoSlots.set(true);
    this.peticionSlots = this.horariosService
      .bloquesLibres(
        fecha,
        {
          alumnoId: this.alumnoIdParaSlots(),
          instructorId: filtrarPorRecursos ? this.formData.instructorId || undefined : undefined,
          vehiculoId: filtrarPorRecursos ? this.formData.vehiculoId || undefined : undefined,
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
          const actual = this.formData.horaInicio;
          if (actual !== '' && !this.mantenerHorarioActual() && !libres.has(actual)) {
            this.formData.horaInicio = '';
            if (this.modo === 'crear') {
              this.formData.instructorId = '';
              this.formData.vehiculoId = '';
            }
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

  // --- Instructor y vehículo ---------------------------------------------------------------------

  actualizarRecursos() {
    this.peticionDia?.unsubscribe();
    this.diaConsultado = '';
    this.clasesDia.set([]);
    this.errorRecursos.set('');
    if (!this.rangoElegido()) {
      this.cargandoRecursos.set(false);
      return;
    }
    const fecha = this.formData.fecha;
    const { horaInicio: desde } = construirRango(fecha, 0);
    const hasta = new Date(desde);
    hasta.setDate(hasta.getDate() + 1);
    this.cargandoRecursos.set(true);
    this.peticionDia = this.horariosService.semana(desde, hasta).subscribe({
      next: (clases) => {
        this.clasesDia.set(clases);
        this.diaConsultado = fecha;
        this.cargandoRecursos.set(false);
        this.reconciliarRecursos();
      },
      error: () => {
        this.cargandoRecursos.set(false);
        this.errorRecursos.set('No se pudo comprobar la disponibilidad. Reintenta antes de guardar.');
      },
    });
  }

  instructoresDisponibles() {
    if (this.modo !== 'crear') return this.instructores();
    if (!this.recursosAlDia()) return [];
    const academia = this.academiaAlumno();
    return this.instructores().filter(
      (i) => i.activo && (!academia || i.academiaId === academia) && !this.ocupado(i.id, 'instructor'),
    );
  }

  vehiculosDisponibles() {
    if (this.modo !== 'crear') return this.vehiculos();
    if (!this.recursosAlDia()) return [];
    const academia = this.academiaAlumno();
    return this.vehiculos().filter(
      (v) => v.activo && (!academia || v.academiaId === academia) && !this.ocupado(v.id, 'vehiculo'),
    );
  }

  /** Ya se tienen las clases del día elegido para saber quién está ocupado. */
  private recursosAlDia(): boolean {
    return !this.cargandoRecursos() && !this.errorRecursos() && this.diaConsultado === this.formData.fecha;
  }

  private ocupado(id: string, tipo: 'instructor' | 'vehiculo') {
    const rango = this.rangoElegido();
    if (!rango) return true;
    return this.clasesDia().some(
      (c) =>
        c.id !== this.clase?.id &&
        c.estado !== EstadoClase.CANCELADA &&
        c[tipo]?.id === id &&
        new Date(c.horaInicio) < rango.horaFin &&
        new Date(c.horaFin) > rango.horaInicio,
    );
  }

  onInstructorCambiado() {
    if (this.modo === 'crear') {
      this.formData.vehiculoId = '';
      this.autocompletarVehiculo();
    }
    this.actualizarSlotsLibres();
  }

  onVehiculoCambiado() {
    this.actualizarSlotsLibres();
  }

  private autocompletarVehiculo() {
    if (this.modo !== 'crear' || !this.formData.instructorId || this.formData.vehiculoId) return;
    this.formData.vehiculoId =
      this.vehiculosDisponibles()
        .filter((v) => (v.instructorId ?? v.instructor?.id) === this.formData.instructorId)
        .sort((a, b) => a.placa.localeCompare(b.placa))[0]?.id ?? '';
  }

  private reconciliarRecursos() {
    if (
      this.formData.instructorId &&
      !this.instructoresDisponibles().some((i) => i.id === this.formData.instructorId)
    ) {
      this.formData.instructorId = '';
      this.formData.vehiculoId = '';
    }
    if (
      this.formData.vehiculoId &&
      !this.vehiculosDisponibles().some((v) => v.id === this.formData.vehiculoId)
    )
      this.formData.vehiculoId = '';
    this.autocompletarVehiculo();
  }

  /** true si el instructor/vehículo elegidos no están confirmados como libres. */
  private recursosSinConfirmar(): boolean {
    return (
      this.cargandoSlots() ||
      this.cargandoRecursos() ||
      !!this.errorRecursos() ||
      !this.instructoresDisponibles().some((i) => i.id === this.formData.instructorId) ||
      (!!this.formData.vehiculoId &&
        !this.vehiculosDisponibles().some((v) => v.id === this.formData.vehiculoId))
    );
  }

  // --- Guardar -----------------------------------------------------------------------------------

  guardar() {
    if (this.guardando()) return;
    this.error.set(null);

    if (this.modo === 'asistencia' && this.clase) {
      this.enviar(
        this.horariosService.actualizar(this.clase.id, {
          estado: this.formData.estado,
          notas: this.formData.notas,
          evaluacion: this.evaluacionSiCompletada(),
        }),
      );
      return;
    }

    const rango = this.rangoElegido();
    if (!rango) {
      this.error.set('Selecciona la fecha y el horario de la clase.');
      return;
    }
    const { horaInicio, horaFin } = rango;
    if (this.estadoBloqueado(this.formData.estado)) {
      this.error.set('Una clase que todavía no empieza solo puede quedar como Programada.');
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
    if (this.modo === 'crear' && this.recursosSinConfirmar()) {
      this.error.set('Comprueba la disponibilidad y selecciona un instructor y vehículo libres.');
      return;
    }
    if (this.modo === 'crear' && !this.inscripcionId) {
      this.error.set('Selecciona el plan contratado para esta clase.');
      return;
    }
    const etiqueta = this.cambiosEtiqueta();
    if (!etiqueta) {
      this.error.set('La etiqueta puede tener como máximo 60 caracteres.');
      return;
    }
    const payload = {
      ...(this.modo === 'crear' ? { academiaId: this.academiaAlumno() } : {}),
      inscripcionId: this.inscripcionId || undefined,
      alumnoId: this.formData.alumnoId,
      ...this.datosHorario(horaInicio, horaFin),
    };

    this.enviar(
      this.modo === 'crear'
        ? this.horariosService.crear({ ...payload, ...this.estadoRegularizacion() })
        : this.horariosService.actualizar(this.clase!.id, {
            ...payload,
            ...etiqueta,
            estado: this.formData.estado,
            evaluacion: this.evaluacionSiCompletada(),
          }),
    );
  }

  private guardarLibre(horaInicio: Date, horaFin: Date) {
    const invalido = this.alumnoLibre.validar();
    if (invalido) {
      this.error.set(invalido);
      return;
    }
    // Mismo chequeo de disponibilidad que una clase normal (ver guardar()).
    if (this.recursosSinConfirmar()) {
      this.error.set('Comprueba la disponibilidad y selecciona un instructor y vehículo libres.');
      return;
    }

    this.enviar(
      this.horariosService.crear({
        // Un alumno libre nuevo aún no existe: la academia sale del instructor elegido (solo
        // importa para SUPER_ADMIN; a un ADMIN_ACADEMIA el backend le fija la suya).
        academiaId: this.instructores().find((i) => i.id === this.formData.instructorId)?.academiaId,
        alumnoLibre: this.alumnoLibre.paraEnviar(),
        ...this.datosHorario(horaInicio, horaFin),
        ...this.estadoRegularizacion(),
      }),
    );
  }

  /** Campos comunes a crear y editar: instructor, vehículo, horario, práctica y notas. */
  private datosHorario(horaInicio: Date, horaFin: Date) {
    return {
      instructorId: this.formData.instructorId,
      vehiculoId: this.formData.vehiculoId || undefined,
      horaInicio: horaInicio.toISOString(),
      horaFin: horaFin.toISOString(),
      tipoPractica: this.formData.tipoPractica,
      notas: this.formData.notas || undefined,
    };
  }

  /** Al crear: estado y evaluación solo se mandan si se regulariza una clase ya pasada. */
  private estadoRegularizacion() {
    if (!this.esRegularizacion() || this.formData.estado === EstadoClase.PROGRAMADA) return {};
    return { estado: this.formData.estado, evaluacion: this.evaluacionSiCompletada() };
  }

  private evaluacionSiCompletada() {
    return this.formData.estado === EstadoClase.COMPLETADA ? this.evaluacion : undefined;
  }

  cancelarClase() {
    if (!this.clase) return;
    if (!confirm('¿Cancelar esta clase? El horario quedará libre.')) return;
    this.enviar(this.horariosService.eliminar(this.clase.id));
  }

  cerrar() {
    this.cerrado.emit();
  }

  private enviar(peticion: Observable<Clase>) {
    this.guardando.set(true);
    peticion.subscribe({
      next: (clase) => {
        this.guardando.set(false);
        this.guardado.emit(clase);
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(err.error?.message ?? 'No se pudo guardar la clase.');
      },
    });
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
