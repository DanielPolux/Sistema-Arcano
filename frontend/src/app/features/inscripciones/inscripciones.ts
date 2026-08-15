import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { InscripcionesService } from '../../core/services/inscripciones.service';
import { AlumnosService } from '../../core/services/alumnos.service';
import { PlanesService } from '../../core/services/planes.service';
import { CatalogosService } from '../../core/services/catalogos.service';
import { ESTADO_PAGO_LABEL, EstadoPago, Inscripcion } from '../../core/models/inscripcion.model';
import { CategoriaLicencia, FormaPago } from '../../core/models/catalogo.model';
import { Alumno } from '../../core/models/alumno.model';
import { Plan } from '../../core/models/plan.model';
import { RegistrarPagoModal } from '../pagos/registrar-pago-modal/registrar-pago-modal';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface NuevaInscripcionForm {
  alumnoId: string;
  planId: string;
  categoriaId: string;
  fechaInicio: string; // yyyy-MM-dd
  monto: number;
  formaPagoId: string;
  notas: string;
}

/** "Hoy" en fecha local (yyyy-MM-dd), no en UTC — toISOString() se adelanta un día
 *  después de las ~7pm en Perú (UTC-5) y precargaría "mañana" en el formulario. */
function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formVacio(): NuevaInscripcionForm {
  return {
    alumnoId: '',
    planId: '',
    categoriaId: '',
    fechaInicio: hoyLocal(),
    monto: 0,
    formaPagoId: '',
    notas: '',
  };
}

@Component({
  selector: 'app-inscripciones',
  imports: [FormsModule, DatePipe, RegistrarPagoModal, PageHeader],
  templateUrl: './inscripciones.html',
  styleUrl: './inscripciones.scss',
})
export class Inscripciones implements OnInit {
  readonly estadosPago = Object.values(EstadoPago);
  readonly estadoPagoLabel = ESTADO_PAGO_LABEL;

  inscripciones = signal<Inscripcion[]>([]);
  alumnos = signal<Alumno[]>([]);
  planes = signal<Plan[]>([]);
  categorias = signal<CategoriaLicencia[]>([]);
  formasPago = signal<FormaPago[]>([]);

  mostrarForm = signal(false);
  guardando = signal(false);
  error = signal<string | null>(null);

  // Inscripción sobre la que se está registrando un abono (abre RegistrarPagoModal)
  inscripcionParaPago = signal<Inscripcion | null>(null);

  nuevo: NuevaInscripcionForm = formVacio();

  constructor(
    private service: InscripcionesService,
    private alumnosService: AlumnosService,
    private planesService: PlanesService,
    private catalogosService: CatalogosService,
  ) {}

  ngOnInit() {
    this.cargar();
    this.alumnosService.listar().subscribe((data) => this.alumnos.set(data));
    this.planesService.listar().subscribe((data) => this.planes.set(data));
    this.catalogosService.listarCategorias().subscribe((data) => this.categorias.set(data.filter((c) => c.activo)));
    this.catalogosService.listarFormasPago().subscribe((data) => this.formasPago.set(data.filter((f) => f.activo)));
  }

  cargar() {
    this.service.listar().subscribe((data) => this.inscripciones.set(data));
  }

  abrirForm() {
    this.nuevo = formVacio();
    this.error.set(null);
    this.mostrarForm.set(true);
  }

  // Al elegir un plan, pre-llena el monto con el precio de lista (el admin puede ajustarlo después)
  onPlanChange() {
    const plan = this.planes().find((p) => p.id === this.nuevo.planId);
    if (plan) this.nuevo.monto = Number(plan.precio);
  }

  crear() {
    if (!this.nuevo.alumnoId || !this.nuevo.planId) {
      this.error.set('Selecciona alumno y plan.');
      return;
    }
    if (!this.nuevo.categoriaId || !this.nuevo.formaPagoId) {
      this.error.set('Selecciona categoría y forma de pago.');
      return;
    }

    this.error.set(null);
    this.guardando.set(true);

    this.service
      .crear({
        alumnoId: this.nuevo.alumnoId,
        planId: this.nuevo.planId,
        categoriaId: this.nuevo.categoriaId,
        fechaInicio: this.nuevo.fechaInicio,
        monto: this.nuevo.monto,
        formaPagoId: this.nuevo.formaPagoId,
        notas: this.nuevo.notas || undefined,
      })
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.mostrarForm.set(false);
          this.cargar();
        },
        error: (err: HttpErrorResponse) => {
          this.guardando.set(false);
          this.error.set(err.error?.message ?? 'No se pudo guardar la inscripción.');
        },
      });
  }

  formatoMonto(monto: string | number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(monto));
  }

  abrirPago(inscripcion: Inscripcion) {
    this.inscripcionParaPago.set(inscripcion);
  }

  cerrarPago() {
    this.inscripcionParaPago.set(null);
  }

  onPagoGuardado() {
    this.inscripcionParaPago.set(null);
    this.cargar();
  }
}
