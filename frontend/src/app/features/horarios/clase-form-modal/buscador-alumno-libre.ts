import { signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { AlumnoLibreDatos, AlumnoLibreEncontrado } from '../../../core/models/clase.model';

/**
 * Estado del "Alumno libre" en el formulario de clase: persona que pide 1-2 clases sueltas sin
 * inscribirse. Se escribe nombre + celular en vez de elegirla de la lista, y la clase no descuenta
 * de un plan sino de las clases que pidió (ver backend horarios/solicitud-libre.ts). El celular la
 * identifica si vuelve: al escribirlo se busca y, si existe, se completa su nombre y se muestra si
 * le quedan clases de un pedido anterior.
 */
export class BuscadorAlumnoLibre {
  datos: AlumnoLibreDatos = BuscadorAlumnoLibre.vacio();
  readonly encontrado = signal<AlumnoLibreEncontrado | null>(null);
  readonly buscando = signal(false);

  private temporizador?: ReturnType<typeof setTimeout>;
  private peticion?: Subscription;
  private nombreAutocompletado = '';

  /**
   * @param buscar consulta el alumno libre por celular.
   * @param alCambiar se llama cuando cambia el alumno encontrado (sus clases cuentan como choque).
   */
  constructor(
    private buscar: (telefono: string) => Observable<AlumnoLibreEncontrado>,
    private alCambiar: () => void,
  ) {}

  private static vacio(): AlumnoLibreDatos {
    return { nombre: '', telefono: '', clasesSolicitadas: 1 };
  }

  /** Id del alumno libre ya registrado con ese celular, si existe. */
  alumnoId(): string | undefined {
    return this.encontrado()?.alumno?.id;
  }

  reiniciar() {
    this.cancelarBusqueda();
    this.datos = BuscadorAlumnoLibre.vacio();
    this.nombreAutocompletado = '';
    this.encontrado.set(null);
  }

  onTelefonoCambiado() {
    this.cancelarBusqueda();
    const digitos = this.datos.telefono.replace(/\D/g, '');
    if (digitos.length < 6) {
      this.limpiarEncontrado();
      return;
    }
    // Espera a que se termine de escribir en vez de consultar en cada tecla.
    this.temporizador = setTimeout(() => {
      this.buscando.set(true);
      this.peticion = this.buscar(this.datos.telefono).subscribe({
        next: (r) => {
          this.buscando.set(false);
          this.encontrado.set(r);
          // Se completa el nombre con el registrado, salvo que ya se haya escrito otro a mano.
          if (
            r.alumno &&
            (!this.datos.nombre.trim() || this.datos.nombre === this.nombreAutocompletado)
          ) {
            this.datos.nombre = r.alumno.nombre;
            this.nombreAutocompletado = r.alumno.nombre;
          }
          this.alCambiar();
        },
        // Si falla la búsqueda no se bloquea nada: el backend igual lo reconoce al guardar.
        error: () => {
          this.buscando.set(false);
          this.encontrado.set(null);
        },
      });
    }, 400);
  }

  /** Mensaje de error si faltan datos para agendar, o null si están completos. */
  validar(): string | null {
    const clases = Number(this.datos.clasesSolicitadas);
    if (!this.datos.nombre.trim()) return 'Escribe el nombre del alumno libre.';
    if (this.datos.telefono.replace(/\D/g, '').length < 6)
      return 'Escribe un número de celular válido.';
    if (!this.encontrado()?.solicitudAbierta && (!Number.isInteger(clases) || clases < 1))
      return 'Indica cuántas clases pide (al menos 1).';
    return null;
  }

  /** Datos a enviar al backend (ya validados con validar()). */
  paraEnviar(): AlumnoLibreDatos {
    return {
      nombre: this.datos.nombre.trim(),
      telefono: this.datos.telefono,
      clasesSolicitadas: Number(this.datos.clasesSolicitadas) || 1,
    };
  }

  destruir() {
    this.cancelarBusqueda();
  }

  private cancelarBusqueda() {
    clearTimeout(this.temporizador);
    this.peticion?.unsubscribe();
    this.buscando.set(false);
  }

  private limpiarEncontrado() {
    if (this.datos.nombre === this.nombreAutocompletado) this.datos.nombre = '';
    this.nombreAutocompletado = '';
    if (this.encontrado()) {
      this.encontrado.set(null);
      this.alCambiar();
    }
  }
}
