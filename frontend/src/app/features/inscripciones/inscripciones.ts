import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { CargaLista } from '../../shared/utils/carga-lista';
import { map } from 'rxjs';
import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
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
export class Inscripciones implements OnInit, OnDestroy {
  readonly operacionEstado = new OperacionConfiguracion();
  cambiarEstado(i: Inscripcion, estado: Inscripcion['estado']) {
    this.operacionEstado.ejecutar(this.service.actualizar(i.id, { estado }), () => this.cargar());
  }
  readonly estadosPago = Object.values(EstadoPago);
  readonly estadoPagoLabel = ESTADO_PAGO_LABEL;

  readonly cargaInscripciones = new CargaLista<Inscripcion>();
  inscripciones = this.cargaInscripciones.datos;
  readonly cargaAlumnos = new CargaLista<Alumno>();
  alumnos = this.cargaAlumnos.datos;
  readonly cargaPlanes = new CargaLista<Plan>();
  planes = this.cargaPlanes.datos;
  readonly cargaCategorias = new CargaLista<CategoriaLicencia>();
  categorias = this.cargaCategorias.datos;
  readonly cargaFormasPago = new CargaLista<FormaPago>();
  formasPago = this.cargaFormasPago.datos;

  mostrarForm = signal(false);
  guardando = signal(false);
  error = signal<string | null>(null);

  // Inscripción sobre la que se está registrando un abono (abre RegistrarPagoModal)
  inscripcionParaPago = signal<Inscripcion | null>(null);

  nuevo: NuevaInscripcionForm = formVacio();

  constructor(
    private route: ActivatedRoute,
    private service: InscripcionesService,
    private alumnosService: AlumnosService,
    private planesService: PlanesService,
    private catalogosService: CatalogosService,
  ) {}

  ngOnDestroy() {
    this.cargaInscripciones.destruir();
    this.cargaAlumnos.destruir();
    this.cargaPlanes.destruir();
    this.cargaCategorias.destruir();
    this.cargaFormasPago.destruir();
  }

  ngOnInit() {
    this.cargar();
    this.cargaAlumnos.cargar(this.alumnosService.listar());
    this.cargaPlanes.cargar(
      this.planesService.listar().pipe(map((data) => data.filter((p) => p.activo))),
    );
    this.cargaCategorias.cargar(
      this.catalogosService.listarCategorias().pipe(map((data) => data.filter((c) => c.activo))),
    );
    this.cargaFormasPago.cargar(
      this.catalogosService.listarFormasPago().pipe(map((data) => data.filter((f) => f.activo))),
    );

    // Se llega acá con ?alumnoId=... desde el modal "Alumno inactivo" de la ficha del alumno
    // (ver AlumnoDetalle.irAAgregarPlan) — abre el formulario directo con ese alumno ya elegido.
    const alumnoId = this.route.snapshot.queryParamMap.get('alumnoId');
    if (alumnoId) this.abrirForm(alumnoId);
  }

  cargar() {
    this.cargaInscripciones.cargar(this.service.listar());
  }

  abrirForm(alumnoIdPreseleccionado?: string) {
    this.nuevo = { ...formVacio(), alumnoId: alumnoIdPreseleccionado ?? '' };
    this.error.set(null);
    this.mostrarForm.set(true);
  }

  // Al elegir un plan, pre-llena el monto con el precio de lista (el admin puede ajustarlo después)
  onPlanChange() {
    const plan = this.planes().find((p) => p.id === this.nuevo.planId);
    if (plan) this.nuevo.monto = Number(plan.precio);
  }

  crear() {
    if (this.guardando()) return;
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
        academiaId: this.alumnos().find(a => a.id === this.nuevo.alumnoId)?.academiaId,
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
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
      Number(monto),
    );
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
