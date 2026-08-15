import { Component, OnInit, signal } from '@angular/core';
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
export class Pagos implements OnInit {
  pagos = signal<Pago[]>([]);
  alumnos = signal<Alumno[]>([]);
  formasPago = signal<FormaPago[]>([]);

  filtroAlumnoId = signal('');
  filtroFormaPagoId = signal('');
  filtroDesde = signal('');
  filtroHasta = signal('');

  // Paso 1: elegir a cuál inscripción se le va a cobrar (solo las que tienen saldo)
  mostrarSelectorInscripcion = signal(false);
  inscripcionesConSaldo = signal<Inscripcion[]>([]);

  // Paso 2: el monto/forma de pago/fecha del abono
  inscripcionSeleccionada = signal<Inscripcion | null>(null);

  constructor(
    private pagosService: PagosService,
    private alumnosService: AlumnosService,
    private catalogosService: CatalogosService,
    private inscripcionesService: InscripcionesService,
  ) {}

  ngOnInit() {
    this.cargar();
    this.alumnosService.listar().subscribe((data) => this.alumnos.set(data));
    this.catalogosService.listarFormasPago().subscribe((data) => this.formasPago.set(data));
  }

  cargar() {
    this.pagosService
      .listar({
        alumnoId: this.filtroAlumnoId() || undefined,
        formaPagoId: this.filtroFormaPagoId() || undefined,
        desde: this.filtroDesde() || undefined,
        hasta: this.filtroHasta() || undefined,
      })
      .subscribe((data) => this.pagos.set(data));
  }

  abrirSelectorInscripcion() {
    this.inscripcionSeleccionada.set(null);
    this.mostrarSelectorInscripcion.set(true);
    this.inscripcionesService
      .listar()
      .subscribe((data) => this.inscripcionesConSaldo.set(data.filter((i) => i.activo && i.saldoPendiente > 0)));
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
    this.pagosService.anular(pago.id).subscribe(() => this.cargar());
  }

  formatoMonto(monto: string | number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(Number(monto));
  }
}
