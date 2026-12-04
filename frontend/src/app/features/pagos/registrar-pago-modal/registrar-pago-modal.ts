import { Component, EventEmitter, Input, OnInit, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { PagosService } from '../../../core/services/pagos.service';
import { CatalogosService } from '../../../core/services/catalogos.service';
import { FormaPago } from '../../../core/models/catalogo.model';
import { Pago } from '../../../core/models/pago.model';
import { descargarArchivo } from '../../../shared/utils/descargar-archivo';

/** "Hoy" en fecha local (yyyy-MM-dd) — ver nota de zona horaria en inscripciones.ts. */
function hoyLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Registrar un abono contra una inscripción — usado desde Inscripciones, la ficha del alumno y
 * la pantalla de Pagos. Un solo componente (mismo patrón que ClaseFormModal) para no repetir
 * el formulario en cada lugar que necesita cobrar.
 */
@Component({
  selector: 'app-registrar-pago-modal',
  imports: [FormsModule],
  templateUrl: './registrar-pago-modal.html',
  styleUrl: './registrar-pago-modal.scss',
})
export class RegistrarPagoModal implements OnInit {
  @Input({ required: true }) inscripcionId!: string;
  @Input() alumnoNombre = '';
  @Input() planNombre = '';
  @Input() saldoPendiente: number | null = null;

  @Output() guardado = new EventEmitter<Pago>();
  @Output() cerrado = new EventEmitter<void>();

  formasPago = signal<FormaPago[]>([]);
  guardando = signal(false);
  error = signal<string | null>(null);
  pagoRegistrado = signal<Pago | null>(null);

  monto = 0;
  fecha = hoyLocal();
  formaPagoId = '';
  notas = '';

  constructor(
    private pagosService: PagosService,
    private catalogosService: CatalogosService,
  ) {}

  ngOnInit() {
    // Prellena con el saldo pendiente — lo más común es que se pague todo lo que falta.
    this.monto = this.saldoPendiente && this.saldoPendiente > 0 ? this.saldoPendiente : 0;
    this.catalogosService.listarFormasPago().subscribe({ next: data => this.formasPago.set(data.filter(f => f.activo)), error: () => this.error.set('No se pudieron cargar las formas de pago. Cierra y vuelve a abrir el formulario.') });
  }

  cerrar() {
    if (this.guardando()) return;
    const pago = this.pagoRegistrado();
    if (pago) this.guardado.emit(pago);
    else this.cerrado.emit();
  }

  descargarComprobante() {
    const pago = this.pagoRegistrado();
    if (!pago) return;
    this.guardando.set(true);
    this.error.set(null);
    this.pagosService.comprobante(pago.id).subscribe({
      next: blob => {
        descargarArchivo(blob, `Pago-${pago.id}.pdf`);
        this.guardando.set(false);
        this.guardado.emit(pago);
      },
      error: () => {
        this.guardando.set(false);
        this.error.set('El pago ya está registrado. No se pudo descargar el PDF. Puedes reintentar la descarga o cerrar y obtenerlo desde Pagos; no registres otro abono.');
      },
    });
  }

  guardar() {
    if (this.guardando()) return;
    if (this.pagoRegistrado()) { this.descargarComprobante(); return; }
    if (this.saldoPendiente !== null && this.monto > this.saldoPendiente) { this.error.set('El monto supera el saldo pendiente.'); return; }
    if (this.monto <= 0) {
      this.error.set('El monto debe ser mayor a 0.');
      return;
    }
    if (!this.formaPagoId) {
      this.error.set('Selecciona la forma de pago.');
      return;
    }

    this.error.set(null);
    this.guardando.set(true);

    this.pagosService
      .registrar({
        inscripcionId: this.inscripcionId,
        monto: this.monto,
        formaPagoId: this.formaPagoId,
        fecha: this.fecha || undefined,
        notas: this.notas || undefined,
      })
      .subscribe({
        next: (pago) => {
          this.pagoRegistrado.set(pago);
          this.descargarComprobante();
        },
        error: (err: HttpErrorResponse) => {
          this.guardando.set(false);
          this.error.set(err.error?.message ?? 'No se pudo registrar el pago.');
        },
      });
  }
}

