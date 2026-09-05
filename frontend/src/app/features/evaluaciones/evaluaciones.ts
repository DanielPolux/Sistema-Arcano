import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { NivelEvaluacion } from '../../core/models/evaluacion.model';
import { CargaLista } from '../../shared/utils/carga-lista';
import { map } from 'rxjs';
import { Component, OnInit, OnDestroy, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EvaluacionesService } from '../../core/services/evaluaciones.service';
import { AlumnosService } from '../../core/services/alumnos.service';
import { Evaluacion, NIVEL_ESTRELLAS, NIVEL_LABEL } from '../../core/models/evaluacion.model';
import { TIPO_PRACTICA_LABEL } from '../../core/models/clase.model';
import { Alumno } from '../../core/models/alumno.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

const MAX_SUGERENCIAS = 8;

@Component({
  selector: 'app-evaluaciones',
  imports: [DatePipe, FormsModule, PageHeader],
  templateUrl: './evaluaciones.html',
  styleUrl: './evaluaciones.scss',
})
export class Evaluaciones implements OnInit, OnDestroy {
  readonly catalogo = new CargaLista<Evaluacion>();
  readonly niveles = Object.values(NivelEvaluacion);
  readonly operacion = new OperacionConfiguracion();
  editando = signal<Evaluacion | null>(null);
  correccion = {
    nivel: NivelEvaluacion.INICIO,
    logros: '',
    porMejorar: '',
    proximaClase: '',
    observaciones: '',
  };
  filtros = { inscripcionId: '', instructorId: '', desde: '', hasta: '', nivel: '' };
  inscripciones = computed(() => [
    ...new Map(
      this.catalogo
        .datos()
        .filter((e) => !this.filtroAlumnoId() || e.clase.alumno.id === this.filtroAlumnoId())
        .filter((e) => e.clase.inscripcion)
        .map((e) => [
          e.clase.inscripcion!.id,
          { ...e.clase.inscripcion!, alumno: e.clase.alumno.nombre },
        ]),
    ).values(),
  ]);
  instructores = computed(() => [
    ...new Map(
      this.catalogo.datos().map((e) => [e.clase.instructor.id, e.clase.instructor]),
    ).values(),
  ]);
  progreso = computed(() =>
    [...this.evaluaciones()].sort((a, b) => a.clase.horaInicio.localeCompare(b.clase.horaInicio)),
  );
  abrirCorreccion(e: Evaluacion) {
    if (!e.puedeEditar) return;
    this.operacion.error.set(null);
    this.editando.set(e);
    this.correccion = {
      nivel: e.nivel,
      logros: e.logros ?? '',
      porMejorar: e.porMejorar ?? '',
      proximaClase: e.proximaClase ?? '',
      observaciones: e.observaciones ?? '',
    };
  }
  guardarCorreccion() {
    const e = this.editando();
    if (!e || this.operacion.pendiente()) return;
    this.operacion.ejecutar(
      this.service.guardar({ claseId: e.clase.id, ...this.correccion }),
      () => {
        this.editando.set(null);
        this.cargar();
      },
    );
  }
  cambios(revision: NonNullable<Evaluacion['revisiones']>[number]) {
    const etiquetas: Record<string, string> = {
      nivel: 'Nivel',
      logros: 'Logros',
      porMejorar: 'Por mejorar',
      proximaClase: 'Próxima clase',
      observaciones: 'Observaciones',
    };
    return Object.keys(etiquetas)
      .filter((k) => revision.anterior?.[k] !== revision.posterior[k])
      .map((k) => ({
        campo: etiquetas[k],
        antes: revision.anterior?.[k] || 'Sin registro',
        despues: revision.posterior[k] || 'Sin registro',
      }));
  }
  readonly nivelLabel = NIVEL_LABEL;
  readonly nivelEstrellas = NIVEL_ESTRELLAS;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly estrellasMax = [1, 2, 3];

  readonly cargaEvaluaciones = new CargaLista<Evaluacion>();
  evaluaciones = this.cargaEvaluaciones.datos;
  readonly cargaAlumnos = new CargaLista<Alumno>();
  alumnos = this.cargaAlumnos.datos;
  filtroAlumnoId = signal('');

  // Buscador predictivo de alumno (reemplaza al <select> plano — con muchos alumnos, escribir
  // y elegir de una lista corta es más rápido que desplazarse por un desplegable enorme).
  busquedaAlumno = signal('');
  mostrarSugerencias = signal(false);

  // Por DNI primero, por nombre después: si el texto matchea el documento se prioriza sobre el
  // que solo matchea el nombre, en vez de mezclarlos en el orden en que vienen de la lista.
  sugerencias = computed<Alumno[]>(() => {
    const termino = this.busquedaAlumno().trim().toLowerCase();
    if (!termino) return [];

    const porDni: Alumno[] = [];
    const porNombre: Alumno[] = [];
    for (const a of this.alumnos()) {
      if ((a.documentoId ?? '').toLowerCase().includes(termino)) {
        porDni.push(a);
      } else if (a.nombre.toLowerCase().includes(termino)) {
        porNombre.push(a);
      }
    }
    return [...porDni, ...porNombre].slice(0, MAX_SUGERENCIAS);
  });

  constructor(
    private service: EvaluacionesService,
    private alumnosService: AlumnosService,
  ) {}

  ngOnDestroy() {
    this.catalogo.destruir();
    this.cargaEvaluaciones.destruir();
    this.cargaAlumnos.destruir();
  }

  ngOnInit() {
    this.cargaAlumnos.cargar(this.alumnosService.listar());
    this.catalogo.cargar(this.service.listar());
    this.cargar();
  }

  etiquetaAlumno(a: Alumno): string {
    return a.documentoId ? `${a.nombre} — DNI ${a.documentoId}` : a.nombre;
  }

  onBusquedaInput() {
    this.mostrarSugerencias.set(true);
    this.filtroAlumnoId.set('');
    this.filtros.inscripcionId = '';
    this.cargar();
  }

  elegirAlumno(a: Alumno) {
    this.filtroAlumnoId.set(a.id);
    this.filtros.inscripcionId = '';
    this.busquedaAlumno.set(this.etiquetaAlumno(a));
    this.mostrarSugerencias.set(false);
    this.cargar();
  }

  limpiarBusqueda() {
    this.busquedaAlumno.set('');
    this.filtroAlumnoId.set('');
    this.mostrarSugerencias.set(false);
    this.cargar();
  }

  // Se retrasa el cierre para que el (click) de una sugerencia alcance a dispararse antes de que
  // el blur del input la haga desaparecer del DOM.
  onBlurBusqueda() {
    setTimeout(() => this.mostrarSugerencias.set(false), 150);
  }

  cargar() {
    if (this.filtros.desde && this.filtros.hasta && this.filtros.desde > this.filtros.hasta) {
      this.cargaEvaluaciones.fallar('La fecha inicial no puede ser posterior a la final');
      return;
    }
    const alumnoId = this.filtroAlumnoId() || undefined;
    this.cargaEvaluaciones.cargar(
      this.service.listar({
        ...Object.fromEntries(Object.entries(this.filtros).filter(([, v]) => v)),
        alumnoId,
        busqueda: alumnoId ? undefined : this.busquedaAlumno().trim(),
      }),
    );
  }
}
