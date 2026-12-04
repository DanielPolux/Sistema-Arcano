import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { CargaLista } from '../../shared/utils/carga-lista';
import { Observable, map } from 'rxjs';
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
import { Alumno, CreateAlumnoConInscripcion } from '../../core/models/alumno.model';
import { Plan } from '../../core/models/plan.model';
import { RegistrarPagoModal } from '../pagos/registrar-pago-modal/registrar-pago-modal';
import { PageHeader } from '../../shared/components/page-header/page-header';

/** `existente`: se elige un alumno ya registrado. `nuevo`: se registra al alumno en el mismo paso
 *  (mismo registro combinado que "+ Nuevo alumno" en Alumnos, vía AlumnosService.crearConInscripcion). */
export type ModoAlumno = 'existente' | 'nuevo';

interface NuevaInscripcionForm {
  alumnoId: string;
  // Datos del alumno — solo se usan en modo 'nuevo'
  nombre: string;
  documentoId: string;
  fechaNacimiento: string; // yyyy-MM-dd
  telefono: string;
  direccion: string;
  email: string;
  observaciones: string;
  // Datos del curso / administrativos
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
    nombre: '',
    documentoId: '',
    fechaNacimiento: '',
    telefono: '',
    direccion: '',
    email: '',
    observaciones: '',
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
  modoAlumno = signal<ModoAlumno>('existente');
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
    // "+ Nueva inscripción" arranca registrando a un alumno nuevo (este es el único lugar donde se
    // da de alta un alumno); "Contratar otro plan" / ?alumnoId=... llegan con uno ya elegido.
    this.modoAlumno.set(alumnoIdPreseleccionado ? 'existente' : 'nuevo');
    this.error.set(null);
    this.mostrarForm.set(true);
  }

  cerrarForm() {
    if (this.guardando()) return;
    this.mostrarForm.set(false);
  }

  cambiarModo(modo: ModoAlumno) {
    this.modoAlumno.set(modo);
    this.error.set(null);
  }

  // Al elegir un plan, pre-llena el monto con el precio de lista (el admin puede ajustarlo después)
  onPlanChange() {
    const plan = this.planes().find((p) => p.id === this.nuevo.planId);
    if (plan) this.nuevo.monto = Number(plan.precio);
  }

  crear() {
    if (this.guardando()) return;
    const esNuevo = this.modoAlumno() === 'nuevo';

    if (esNuevo && !this.nuevo.nombre.trim()) {
      this.error.set('El nombre del alumno es obligatorio.');
      return;
    }
    if (!esNuevo && !this.nuevo.alumnoId) {
      this.error.set('Selecciona un alumno.');
      return;
    }
    if (!this.nuevo.planId) {
      this.error.set('Selecciona un plan.');
      return;
    }
    if (!this.nuevo.categoriaId || !this.nuevo.formaPagoId) {
      this.error.set('Selecciona categoría y forma de pago.');
      return;
    }

    this.error.set(null);
    this.guardando.set(true);

    const peticion: Observable<unknown> = esNuevo
      ? this.alumnosService.crearConInscripcion(this.dtoAlumnoNuevo())
      : this.service.crear({
          alumnoId: this.nuevo.alumnoId,
          academiaId: this.alumnos().find((a) => a.id === this.nuevo.alumnoId)?.academiaId,
          planId: this.nuevo.planId,
          categoriaId: this.nuevo.categoriaId,
          fechaInicio: this.nuevo.fechaInicio,
          monto: this.nuevo.monto,
          formaPagoId: this.nuevo.formaPagoId,
          notas: this.nuevo.notas || undefined,
        });

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.mostrarForm.set(false);
        this.cargar();
        // El alumno recién registrado tiene que aparecer en el select la próxima vez.
        if (esNuevo) this.cargaAlumnos.cargar(this.alumnosService.listar());
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(
          err.error?.message ??
            (esNuevo
              ? 'No se pudo registrar el alumno con su inscripción.'
              : 'No se pudo guardar la inscripción.'),
        );
      },
    });
  }

  /** Registro combinado alumno + inscripción — mismo payload que arma Alumnos.guardar(). */
  private dtoAlumnoNuevo(): CreateAlumnoConInscripcion {
    const f = this.nuevo;
    return {
      alumno: {
        nombre: f.nombre.trim(),
        documentoId: f.documentoId || null,
        fechaNacimiento: f.fechaNacimiento || null,
        telefono: f.telefono || null,
        direccion: f.direccion || null,
        email: f.email || null,
        observaciones: f.observaciones || null,
      },
      inscripcion: {
        planId: f.planId,
        categoriaId: f.categoriaId,
        fechaInicio: f.fechaInicio,
        monto: f.monto,
        formaPagoId: f.formaPagoId,
        notas: f.notas || undefined,
      },
    };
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
