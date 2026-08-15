import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AlumnosService } from '../../core/services/alumnos.service';
import { PlanesService } from '../../core/services/planes.service';
import { CatalogosService } from '../../core/services/catalogos.service';
import { Alumno, CreateAlumnoConInscripcion } from '../../core/models/alumno.model';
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
    categoriaId: '',
    planId: '',
    fechaInicio: hoyLocal(),
    monto: 0,
    formaPagoId: '',
  };
}

@Component({
  selector: 'app-alumnos',
  imports: [FormsModule, RouterLink, PageHeader],
  templateUrl: './alumnos.html',
  styleUrl: './alumnos.scss',
})
export class Alumnos implements OnInit {
  alumnos = signal<Alumno[]>([]);
  planes = signal<Plan[]>([]);
  categorias = signal<CategoriaLicencia[]>([]);
  formasPago = signal<FormaPago[]>([]);

  mostrarForm = signal(false);
  guardando = signal(false);
  error = signal<string | null>(null);

  nuevo: NuevoAlumnoForm = formVacio();

  constructor(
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
    this.nuevo = formVacio();
    this.error.set(null);
    this.mostrarForm.set(true);

    // Se cargan recién al abrir el modal, no en ngOnInit — no hace falta pedirlos si nunca se usa.
    this.planesService.listar().subscribe((data) => this.planes.set(data.filter((p) => p.activo)));
    this.catalogosService.listarCategorias().subscribe((data) => this.categorias.set(data.filter((c) => c.activo)));
    this.catalogosService.listarFormasPago().subscribe((data) => this.formasPago.set(data.filter((f) => f.activo)));
  }

  cerrarForm() {
    this.mostrarForm.set(false);
  }

  // Al elegir un plan, pre-llena el monto con el precio de lista (el admin puede ajustarlo después)
  onPlanChange() {
    const plan = this.planes().find((p) => p.id === this.nuevo.planId);
    if (plan) this.nuevo.monto = Number(plan.precio);
  }

  guardar() {
    if (!this.nuevo.nombre.trim()) {
      this.error.set('El nombre es obligatorio.');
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

    const dto: CreateAlumnoConInscripcion = {
      alumno: {
        nombre: this.nuevo.nombre,
        documentoId: this.nuevo.documentoId || undefined,
        fechaNacimiento: this.nuevo.fechaNacimiento || undefined,
        telefono: this.nuevo.telefono || undefined,
        direccion: this.nuevo.direccion || undefined,
        email: this.nuevo.email || undefined,
      },
    };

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
