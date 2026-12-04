import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription, finalize } from 'rxjs';

/** Cancela la consulta anterior para que una respuesta tardía no cambie el filtro actual. */
export class CargaLista<T> {
  readonly datos = signal<T[]>([]);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  private peticion?: Subscription;

  /** `alCargar` corre con los datos recién llegados (p. ej. para preseleccionar una opción). */
  cargar(peticion: Observable<T[]>, alCargar?: (datos: T[]) => void): void {
    this.peticion?.unsubscribe();
    this.error.set(null);
    this.datos.set([]);
    this.cargando.set(true);
    this.peticion = peticion.pipe(finalize(() => this.cargando.set(false))).subscribe({
      next: (datos) => {
        this.datos.set(datos);
        alCargar?.(datos);
      },
      error: (err: unknown) => {
        const mensaje = err instanceof HttpErrorResponse ? err.error?.message : null;
        this.error.set(
          Array.isArray(mensaje)
            ? mensaje.join('. ')
            : typeof mensaje === 'string'
              ? mensaje
              : 'No se pudieron cargar los datos. Comprueba la conexión y vuelve a intentar.',
        );
      },
    });
  }

  fallar(mensaje: string): void {
    this.peticion?.unsubscribe();
    this.datos.set([]);
    this.cargando.set(false);
    this.error.set(mensaje);
  }

  destruir(): void {
    this.peticion?.unsubscribe();
  }
}
