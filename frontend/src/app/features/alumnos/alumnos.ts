import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AlumnosService } from '../../core/services/alumnos.service';
import { PlanesService } from '../../core/services/planes.service';
import { CatalogosService } from '../../core/services/catalogos.service';
import {
  Alumno,
  CreateAlumno,
  CreateAlumnoConInscripcion,
  ESTADO_ALUMNO_LABEL,
  EstadoAlumno,
} from '../../core/models/alumno.model';
import { Plan } from '../../core/models/plan.model';
import { CategoriaLicencia, FormaPago } from '../../core/models/catalogo.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface NuevoAlumnoForm {
  // Datos del alumno
  nombre: string;
  documentoId: string;
  fechaNacimiento: string; // yyyy-MM-dd
  telefono: string;
  direccion: string;
  email: string;
  observaciones: string;
  // Datos del curso (sin horario ni firma — no aplican todavía en este paso)
  categoriaId: string;
  planId: string;
  fechaInicio: string; // yyyy-MM-dd
  // Datos administrativos (sin instructor asignado — se asigna por clase, no por inscripción)
  monto: number;
  formaPagoId: string;
}

/** "Hoy" en fecha local (yyyy-MM-dd) — ver nota de zona horaria en inscripciones.ts. */
function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formVacio(): NuevoAlumnoForm {
  return {
    nombre: '',
    documentoId: '',
    fechaNacimiento: '',
    telefono: '',
    direccion: '',
    email: '',
    observaciones: '',
    categoriaId: '',
    planId: '',
    fechaInicio: hoyLocal(),
    monto: 0,
    formaPagoId: '',
  };
}

/**
 * Datos del alumno para precargar el formulario al editar. `fechaNacimiento` viene del backend
 * como ISO (medianoche UTC) — se recorta a los primeros 10 caracteres en vez de pasar por `Date`
 * para no correr el riesgo de que el huso horario local la corra un día (ver nota de fechas en
 * CLAUDE.md).
 */
function alumnoAFormulario(a: Alumno): NuevoAlumnoForm {
  return {
    ...formVacio(),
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

  alumnos = signal<Alumno[]>([]);
  planes = signal<Plan[]>([]);
  categorias = signal<CategoriaLicencia[]>([]);
  formasPago = signal<FormaPago[]>([]);

  // Filtros de la lista — todo client-side: ya se trae la lista completa (con su `estado`
  // calculado) de una vez, así que no hace falta ir al backend por cada tecleo.
  busquedaNombre = signal('');
  busquedaDni = signal('');
  filtroEstado = signal<EstadoAlumno | ''>('');

  alumnosFiltrados = computed(() => {
    const nombre = this.busquedaNombre().trim().toLowerCase();
    const dni = this.busquedaDni().trim().toLowerCase();
    const estado = this.filtroEstado();

    return this.alumnos().filter((a) => {
      if (nombre && !a.nombre.toLowerCase().includes(nombre)) return false;
      if (dni && !(a.documentoId ?? '').toLowerCase().includes(dni)) return false;
      if (estado && a.estado !== estado) return false;
      return true;
    });
  });

  mostrarForm = signal(false);
  guardando = signal(false);
  error = signal<string | null>(null);
  // null = creando un alumno nuevo; con id = editando sus datos personales (el plan/inscripción
  // se edita desde Inscripciones, no desde acá).
  editandoId = signal<string | null>(null);

  // Al hacer clic en "Editar" sobre un alumno INACTIVO, se avisa primero (ver abrirEdicion) en
  // vez de ir directo al formulario de datos personales — mismo mensaje/acciones que el modal
  // de la ficha del alumno (AlumnoDetalle), pero disparado desde la lista.
  mostrarModalPlan = signal(false);
  alumnoParaPlan = signal<Alumno | null>(null);

  nuevo: NuevoAlumnoForm = formVacio();

  constructor(
    private router: Router,
    private service: AlumnosService,
    private planesService: PlanesService,
    private catalogosService: CatalogosService,
  ) {}

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.service.listar().subscribe((data) => this.alumnos.set(data));
  }

  abrirForm() {
    this.editandoId.set(null);
    this.nuevo = formVacio();
    this.error.set(null);
    this.mostrarForm.set(true);

    // Se cargan recién al abrir el modal, no en ngOnInit — no hace falta pedirlos si nunca se usa.
    this.planesService.listar().subscribe((data) => this.planes.set(data.filter((p) => p.activo)));
    this.catalogosService
      .listarCategorias()
      .subscribe((data) => this.categorias.set(data.filter((c) => c.activo)));
    this.catalogosService
      .listarFormasPago()
      .subscribe((data) => this.formasPago.set(data.filter((f) => f.activo)));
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
    this.nuevo = alumnoAFormulario(a);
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

  // Al elegir un plan, pre-llena el monto con el precio de lista (el admin puede ajustarlo después)
  onPlanChange() {
    const plan = this.planes().find((p) => p.id === this.nuevo.planId);
    if (plan) this.nuevo.monto = Number(plan.precio);
  }

  private datosAlumno(): CreateAlumno {
    return {
      nombre: this.nuevo.nombre,
      documentoId: this.nuevo.documentoId || null,
      fechaNacimiento: this.nuevo.fechaNacimiento || null,
      telefono: this.nuevo.telefono || null,
      direccion: this.nuevo.direccion || null,
      email: this.nuevo.email || null,
      observaciones: this.nuevo.observaciones || null,
    };
  }

  guardar() {
    if (!this.nuevo.nombre.trim()) {
      this.error.set('El nombre es obligatorio.');
      return;
    }

    const editId = this.editandoId();
    if (editId) {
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
      return;
    }

    // "Datos del curso"/"administrativos" son opcionales como bloque, pero si se empezó a llenar
    // uno de sus campos, hay que completarlo entero — si no, ¿con qué plan se matricularía?
    const algoDeCursoLleno = this.nuevo.planId || this.nuevo.categoriaId || this.nuevo.formaPagoId;
    const cursoCompleto = this.nuevo.planId && this.nuevo.categoriaId && this.nuevo.formaPagoId;
    if (algoDeCursoLleno && !cursoCompleto) {
      this.error.set(
        'Completa categoría, plan contratado y forma de pago para matricularlo ahora, o deja esa sección vacía para registrarlo sin plan todavía.',
      );
      return;
    }

    this.error.set(null);
    this.guardando.set(true);

    const dto: CreateAlumnoConInscripcion = { alumno: this.datosAlumno() };

    if (cursoCompleto) {
      dto.inscripcion = {
        categoriaId: this.nuevo.categoriaId,
        planId: this.nuevo.planId,
        fechaInicio: this.nuevo.fechaInicio,
        monto: this.nuevo.monto,
        formaPagoId: this.nuevo.formaPagoId,
      };
    }

    this.service.crearConInscripcion(dto).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mostrarForm.set(false);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(err.error?.message ?? 'No se pudo registrar el alumno.');
      },
    });
  }
}
