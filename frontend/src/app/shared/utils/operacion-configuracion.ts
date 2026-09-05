import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, finalize } from 'rxjs';

/** Estado de una operación de configuración; evita dobles envíos y conserva el formulario al fallar. */
export class OperacionConfiguracion {
  readonly pendiente = signal(false);
  readonly error = signal<string | null>(null);

  mostrarError(err: unknown): void {
    const mensaje = err instanceof HttpErrorResponse ? err.error?.message : null;
    this.error.set(
      Array.isArray(mensaje)
        ? mensaje.join('. ')
        : typeof mensaje === 'string'
          ? mensaje
          : 'No se pudo completar la operación. Verifica la conexión e inténtalo de nuevo.',
    );
  }

  ejecutar<T>(peticion: Observable<T>, completado: (valor: T) => void): void {
    if (this.pendiente()) return;
    this.pendiente.set(true);
    this.error.set(null);
    peticion.pipe(finalize(() => this.pendiente.set(false))).subscribe({
      next: completado,
      error: (err: unknown) => this.mostrarError(err),
    });
  }
}
