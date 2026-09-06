import { descargarArchivo } from '../../shared/utils/descargar-archivo';
import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { CargaLista } from '../../shared/utils/carga-lista';
import { map } from 'rxjs';
import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { PagosService } from '../../core/services/pagos.service';
import { AlumnosService } from '../../core/services/alumnos.service';
import { CatalogosService } from '../../core/services/catalogos.service';
import { InscripcionesService } from '../../core/services/inscripciones.service';
import { Pago } from '../../core/models/pago.model';
import { Alumno } from '../../core/models/alumno.model';
import { FormaPago } from '../../core/models/catalogo.model';
import { Inscripcion } from '../../core/models/inscripcion.model';
import { RegistrarPagoModal } from './registrar-pago-modal/registrar-pago-modal';
import { PageHeader } from '../../shared/components/page-header/page-header';

@Component({
  selector: 'app-pagos',
  imports: [FormsModule, DatePipe, RegistrarPagoModal, PageHeader],
  templateUrl: './pagos.html',
  styleUrl: './pagos.scss',
})
export class Pagos implements OnInit, OnDestroy {
  readonly operacion = new OperacionConfiguracion();
  readonly cargaPagos = new CargaLista<Pago>();
  pagos = this.cargaPagos.datos;
  readonly cargaAlumnos = new CargaLista<Alumno>();
  alumnos = this.cargaAlumnos.datos;
  readonly cargaFormasPago = new CargaLista<FormaPago>();
  formasPago = this.cargaFormasPago.datos;

  filtroAlumnoId = signal('');
  filtroFormaPagoId = signal('');
  filtroDesde = signal('');
  filtroHasta = signal('');

  // Paso 1: elegir a cuál inscripción se le va a cobrar (solo las que tienen saldo)
  mostrarSelectorInscripcion = signal(false);
  readonly cargaInscripcionesConSaldo = new CargaLista<Inscripcion>();
  inscripcionesConSaldo = this.cargaInscripcionesConSaldo.datos;

  // Paso 2: el monto/forma de pago/fecha del abono
  inscripcionSeleccionada = signal<Inscripcion | null>(null);

  constructor(
    private pagosService: PagosService,
    private alumnosService: AlumnosService,
    private catalogosService: CatalogosService,
    private inscripcionesService: InscripcionesService,
  ) {}

  ngOnDestroy() { this.cargaPagos.destruir(); this.cargaAlumnos.destruir(); this.cargaFormasPago.destruir(); this.cargaInscripcionesConSaldo.destruir();  }

  descargarComprobante(pago: Pago) {
    this.operacion.ejecutar(this.pagosService.comprobante(pago.id), blob => descargarArchivo(blob, `Pago-${pago.id}.pdf`));
  }

  ngOnInit() {
    this.cargar();
    this.cargaAlumnos.cargar(this.alumnosService.listar());
    this.cargaFormasPago.cargar(this.catalogosService.listarFormasPago());
  }

  cargar() {
    if (this.filtroDesde() && this.filtroHasta() && this.filtroDesde() > this.filtroHasta()) {
      this.cargaPagos.fallar('Desde debe ser anterior o igual a Hasta');
      return;
    }
    this.cargaPagos.cargar(this.pagosService.listar({
      alumnoId: this.filtroAlumnoId() || undefined,
      formaPagoId: this.filtroFormaPagoId() || undefined,
      desde: this.filtroDesde() || undefined,
      hasta: this.filtroHasta() || undefined,
    }));
  }
  abrirSelectorInscripcion() {
    this.inscripcionSeleccionada.set(null);
    this.mostrarSelectorInscripcion.set(true);
    this.cargaInscripcionesConSaldo.cargar(this.inscripcionesService.listar().pipe(map(data => data.filter(i => i.saldoPendiente > 0))));
  }

  cerrarSelectorInscripcion() {
    this.mostrarSelectorInscripcion.set(false);
  }

  elegirInscripcion(inscripcion: Inscripcion) {
    this.mostrarSelectorInscripcion.set(false);
    this.inscripcionSeleccionada.set(inscripcion);
  }

  cerrarModalPago() {
    this.inscripcionSeleccionada.set(null);
  }

  onPagoGuardado() {
    this.inscripcionSeleccionada.set(null);
    this.cargar();
  }

  anular(pago: Pago) {
    if (!confirm(`¿Anular el pago de ${this.formatoMonto(pago.monto)}? Queda en el historial pero deja de contar para el saldo.`)) {
      return;
    }
    this.operacion.ejecutar(this.pagosService.anular(pago.id), () => this.cargar());
  }

  formatoMonto(monto: string | number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(monto));
  }
}



