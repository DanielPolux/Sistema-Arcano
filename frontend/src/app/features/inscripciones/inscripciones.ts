import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { InscripcionesService } from '../../core/services/inscripciones.service';
import { AlumnosService } from '../../core/services/alumnos.service';
import { PlanesService } from '../../core/services/planes.service';
import {
  CATEGORIA_LABEL,
  CategoriaLicencia,
  ESTADO_PAGO_LABEL,
  EstadoPago,
  FORMA_PAGO_LABEL,
  FormaPago,
  Inscripcion,
} from '../../core/models/inscripcion.model';
import { Alumno } from '../../core/models/alumno.model';
import { Plan } from '../../core/models/plan.model';

interface NuevaInscripcionForm {
  alumnoId: string;
  planId: string;
  categoria: CategoriaLicencia;
  fechaInicio: string; // yyyy-MM-dd
  monto: number;
  formaPago: FormaPago;
  estadoPago: EstadoPago;
  fechaPago: string;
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
    categoria: CategoriaLicencia.A_I,
    fechaInicio: hoyLocal(),
    monto: 0,
    formaPago: FormaPago.EFECTIVO,
    estadoPago: EstadoPago.PENDIENTE,
    fechaPago: '',
    notas: '',
  };
}

@Component({
  selector: 'app-inscripciones',
  imports: [FormsModule, DatePipe],
  templateUrl: './inscripciones.html',
  styleUrl: './inscripciones.scss',
})
export class Inscripciones implements OnInit {
  readonly categorias = Object.values(CategoriaLicencia);
  readonly categoriaLabel = CATEGORIA_LABEL;
  readonly formasPago = Object.values(FormaPago);
  readonly formaPagoLabel = FORMA_PAGO_LABEL;
  readonly estadosPago = Object.values(EstadoPago);
  readonly estadoPagoLabel = ESTADO_PAGO_LABEL;

  inscripciones = signal<Inscripcion[]>([]);
  alumnos = signal<Alumno[]>([]);
  planes = signal<Plan[]>([]);

  mostrarForm = signal(false);
  guardando = signal(false);
  error = signal<string | null>(null);

  nuevo: NuevaInscripcionForm = formVacio();

  constructor(
    private service: InscripcionesService,
    private alumnosService: AlumnosService,
    private planesService: PlanesService,
  ) {}

  ngOnInit() {
    this.cargar();
    this.alumnosService.listar().subscribe((data) => this.alumnos.set(data));
    this.planesService.listar().subscribe((data) => this.planes.set(data));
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

    this.error.set(null);
    this.guardando.set(true);

    this.service
      .crear({
        alumnoId: this.nuevo.alumnoId,
        planId: this.nuevo.planId,
        categoria: this.nuevo.categoria,
        fechaInicio: this.nuevo.fechaInicio,
        monto: this.nuevo.monto,
        formaPago: this.nuevo.formaPago,
        estadoPago: this.nuevo.estadoPago,
        fechaPago: this.nuevo.fechaPago || undefined,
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

  formatoMonto(monto: string): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(monto));
  }
}
