import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AlumnosService } from '../../core/services/alumnos.service';
import {
  Alumno,
  CreateAlumno,
  ESTADO_ALUMNO_LABEL,
  EstadoAlumno,
  TIPO_ALUMNO_LABEL,
  TipoAlumno,
} from '../../core/models/alumno.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

/** Datos personales editables del alumno. El alta de alumnos ya no se hace acá: se registra
 *  desde Inscripciones ("+ Nueva inscripción" → "Alumno nuevo"), junto con su primer plan. */
interface AlumnoForm {
  nombre: string;
  documentoId: string;
  fechaNacimiento: string; // yyyy-MM-dd
  telefono: string;
  direccion: string;
  email: string;
  observaciones: string;
}

/**
 * Datos del alumno para precargar el formulario al editar. `fechaNacimiento` viene del backend
 * como ISO (medianoche UTC) — se recorta a los primeros 10 caracteres en vez de pasar por `Date`
 * para no correr el riesgo de que el huso horario local la corra un día (ver nota de fechas en
 * CLAUDE.md).
 */
function alumnoAFormulario(a: Alumno): AlumnoForm {
  return {
    nombre: a.nombre,
    documentoId: a.documentoId ?? '',
    fechaNacimiento: a.fechaNacimiento ? a.fechaNacimiento.slice(0, 10) : '',
    telefono: a.telefono ?? '',
    direccion: a.direccion ?? '',
    email: a.email ?? '',
    observaciones: a.observaciones ?? '',
  };
}

@Component({
  selector: 'app-alumnos',
  imports: [FormsModule, RouterLink, PageHeader],
  templateUrl: './alumnos.html',
  styleUrl: './alumnos.scss',
})
export class Alumnos implements OnInit {
  readonly estadoLabel = ESTADO_ALUMNO_LABEL;
  readonly estados: EstadoAlumno[] = ['ACTIVO', 'INACTIVO'];
  readonly tipoLabel = TIPO_ALUMNO_LABEL;
  readonly tipos: TipoAlumno[] = ['REGULAR', 'LIBRE'];

  alumnos = signal<Alumno[]>([]);

  // Filtros de la lista — todo client-side: ya se trae la lista completa (con su `estado`
  // calculado) de una vez, así que no hace falta ir al backend por cada tecleo.
  busquedaNombre = signal('');
  busquedaDni = signal('');
  filtroEstado = signal<EstadoAlumno | ''>('');
  filtroTipo = signal<TipoAlumno | ''>('');

  alumnosFiltrados = computed(() => {
    const nombre = this.busquedaNombre().trim().toLowerCase();
    const dni = this.busquedaDni().trim().toLowerCase();
    const estado = this.filtroEstado();
    const tipo = this.filtroTipo();

    return this.alumnos().filter((a) => {
      if (nombre && !a.nombre.toLowerCase().includes(nombre)) return false;
      if (dni && !(a.documentoId ?? '').toLowerCase().includes(dni)) return false;
      if (estado && a.estado !== estado) return false;
      if (tipo && a.tipo !== tipo) return false;
      return true;
    });
  });

  mostrarForm = signal(false);
  guardando = signal(false);
  error = signal<string | null>(null);
  // Alumno cuyos datos personales se están editando (el plan/inscripción se maneja desde
  // Inscripciones, no desde acá).
  editandoId = signal<string | null>(null);

  // Al hacer clic en "Editar" sobre un alumno INACTIVO, se avisa primero (ver abrirEdicion) en
  // vez de ir directo al formulario de datos personales — mismo mensaje/acciones que el modal
  // de la ficha del alumno (AlumnoDetalle), pero disparado desde la lista.
  mostrarModalPlan = signal(false);
  alumnoParaPlan = signal<Alumno | null>(null);

  form: AlumnoForm = {
    nombre: '',
    documentoId: '',
    fechaNacimiento: '',
    telefono: '',
    direccion: '',
    email: '',
    observaciones: '',
  };

  constructor(
    private router: Router,
    private service: AlumnosService,
  ) {}

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.service.listar().subscribe((data) => this.alumnos.set(data));
  }

  // Solo edita los datos personales del alumno — el plan/inscripción no se toca acá (ver Inscripciones).
  // Si el alumno está INACTIVO, primero se pregunta si se le quiere registrar un plan (ver
  // mostrarModalPlan) — "Ahora no" continúa igual hacia el formulario de edición de siempre.
  abrirEdicion(a: Alumno) {
    if (a.estado === 'INACTIVO') {
      this.alumnoParaPlan.set(a);
      this.mostrarModalPlan.set(true);
      return;
    }
    this.abrirFormEdicion(a);
  }

  private abrirFormEdicion(a: Alumno) {
    this.editandoId.set(a.id);
    this.form = alumnoAFormulario(a);
    this.error.set(null);
    this.mostrarForm.set(true);
  }

  cerrarForm() {
    this.mostrarForm.set(false);
  }

  // "Ahora no": descarta el aviso y sigue con lo que el admin ya había pedido (editar sus datos).
  cerrarModalPlan() {
    const a = this.alumnoParaPlan();
    this.mostrarModalPlan.set(false);
    this.alumnoParaPlan.set(null);
    if (a) this.abrirFormEdicion(a);
  }

  // Manda a Inscripciones con el alumno ya elegido — ahí ya sabe abrir el formulario solo (ver
  // Inscripciones.ngOnInit, que lee este mismo query param; mismo flujo que AlumnoDetalle.irAAgregarPlan).
  irAAgregarPlan() {
    const a = this.alumnoParaPlan();
    this.mostrarModalPlan.set(false);
    this.alumnoParaPlan.set(null);
    if (a) this.router.navigate(['/inscripciones'], { queryParams: { alumnoId: a.id } });
  }

  private datosAlumno(): CreateAlumno {
    return {
      nombre: this.form.nombre,
      documentoId: this.form.documentoId || null,
      fechaNacimiento: this.form.fechaNacimiento || null,
      telefono: this.form.telefono || null,
      direccion: this.form.direccion || null,
      email: this.form.email || null,
      observaciones: this.form.observaciones || null,
    };
  }

  guardar() {
    const editId = this.editandoId();
    if (!editId) return;
    if (!this.form.nombre.trim()) {
      this.error.set('El nombre es obligatorio.');
      return;
    }

    this.error.set(null);
    this.guardando.set(true);
    this.service.actualizar(editId, this.datosAlumno()).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mostrarForm.set(false);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(err.error?.message ?? 'No se pudo actualizar el alumno.');
      },
    });
  }
}
