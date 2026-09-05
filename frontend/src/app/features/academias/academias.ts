import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Academia } from '../../core/models/academia.model';
import { CargaLista } from '../../shared/utils/carga-lista';
import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';

@Component({
  selector: 'app-academias',
  imports: [FormsModule],
  template: `
    <header class="page-header">
      <div>
        <h1>Academias</h1>
        <p>Administración de academias · Super Admin</p>
      </div>
    </header>
    <section class="panel">
      <h2>Nueva academia</h2>
      <p>
        Se creará una academia con sus catálogos iniciales y un administrador con acceso exclusivo a
        ella.
      </p>
      <form #form="ngForm" (ngSubmit)="form.valid && guardar()">
        <label
          >Nombre<input
            name="nombre"
            [(ngModel)]="nombre"
            required
            minlength="2"
            [disabled]="operacion.pendiente()"
        /></label>
        <label
          >Dirección<input
            name="direccion"
            [(ngModel)]="direccion"
            [disabled]="operacion.pendiente()"
        /></label>
        <label
          >Teléfono<input
            name="telefono"
            type="tel"
            [(ngModel)]="telefono"
            [disabled]="operacion.pendiente()"
        /></label>
        <h3 class="seccion-form">Administrador de la academia</h3>
        <label
          >Nombre del administrador<input
            name="adminNombre"
            [(ngModel)]="adminNombre"
            required
            minlength="2"
            [disabled]="operacion.pendiente()"
        /></label>
        <label
          >Correo de acceso<input
            name="adminEmail"
            type="email"
            email
            [(ngModel)]="adminEmail"
            required
            autocomplete="off"
            [disabled]="operacion.pendiente()"
        /></label>
        <label
          >Contraseña inicial<input
            name="adminPassword"
            type="password"
            [(ngModel)]="adminPassword"
            required
            minlength="8"
            maxlength="72"
            autocomplete="new-password"
            [disabled]="operacion.pendiente()"
          /><small>Mínimo 8 caracteres.</small></label
        >
        <label
          >Confirmar contraseña<input
            name="confirmacion"
            type="password"
            [(ngModel)]="confirmacion"
            required
            autocomplete="new-password"
            [disabled]="operacion.pendiente()"
        /></label>
        @if (confirmacion && confirmacion !== adminPassword) {
          <p role="alert" class="seccion-form">Las contraseñas no coinciden.</p>
        }
        <button
          class="btn-primary"
          type="submit"
          [disabled]="
            form.invalid ||
            nombre.trim().length < 2 ||
            adminNombre.trim().length < 2 ||
            confirmacion !== adminPassword ||
            operacion.pendiente()
          "
        >
          {{ operacion.pendiente() ? 'Creando...' : 'Crear academia y administrador' }}
        </button>
      </form>
      @if (operacion.error()) {
        <p role="alert">{{ operacion.error() }}</p>
      }
      @if (mensaje) {
        <p role="status">{{ mensaje }}</p>
      }
    </section>
    <section class="panel">
      <h2>Academias registradas</h2>
      @if (lista.error()) {
        <p role="alert">{{ lista.error() }}</p>
        <button (click)="cargar()">Reintentar</button>
      }
      <div class="tabla">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Dirección</th>
              <th>Teléfono</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            @for (academia of lista.datos(); track academia.id) {
              <tr>
                <td>{{ academia.nombre }}</td>
                <td>{{ academia.direccion || '—' }}</td>
                <td>{{ academia.telefono || '—' }}</td>
                <td>{{ academia.activo ? 'Activa' : 'Inactiva' }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4">
                  {{
                    lista.cargando()
                      ? 'Cargando academias...'
                      : lista.error()
                        ? 'Listado no disponible.'
                        : 'No hay academias registradas.'
                  }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .panel {
      background: var(--surface, white);
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 24px;
      margin-top: 24px;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 20px;
    }
    .seccion-form {
      grid-column: 1 / -1;
      margin: 12px 0 0;
    }
    form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      align-items: end;
    }
    label {
      display: grid;
      gap: 8px;
      font-size: 14px;
    }
    input {
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      min-width: 0;
    }
    button {
      padding: 11px 16px;
      cursor: pointer;
    }
    button:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .tabla {
      overflow: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 14px;
      text-align: left;
      border-bottom: 1px solid #e2e8f0;
    }
  `,
})
export class Academias implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  readonly lista = new CargaLista<Academia>();
  readonly operacion = new OperacionConfiguracion();
  nombre = '';
  direccion = '';
  telefono = '';
  mensaje = '';
  adminNombre = '';
  adminEmail = '';
  adminPassword = '';
  confirmacion = '';
  ngOnInit() {
    this.cargar();
  }
  ngOnDestroy() {
    this.lista.destruir();
  }
  cargar() {
    this.lista.cargar(this.http.get<Academia[]>(`${environment.apiUrl}/academias`));
  }
  guardar() {
    if (
      this.operacion.pendiente() ||
      this.nombre.trim().length < 2 ||
      this.adminNombre.trim().length < 2 ||
      !this.adminEmail.trim() ||
      this.adminPassword.length < 8 ||
      this.adminPassword !== this.confirmacion
    )
      return;
    this.mensaje = '';
    this.operacion.ejecutar(
      this.http.post<Academia>(`${environment.apiUrl}/academias`, {
        nombre: this.nombre.trim(),
        direccion: this.direccion.trim(),
        telefono: this.telefono.trim(),
        administrador: {
          nombre: this.adminNombre.trim(),
          email: this.adminEmail.trim().toLowerCase(),
          password: this.adminPassword,
        },
      }),
      (academia) => {
        this.nombre = '';
        this.direccion = '';
        this.telefono = '';
        this.mensaje = `Academia ${academia.nombre} creada. Su administrador puede ingresar con el correo ${this.adminEmail.trim().toLowerCase()} y la contraseña indicada.`;
        this.adminNombre = '';
        this.adminEmail = '';
        this.adminPassword = '';
        this.confirmacion = '';
        this.cargar();
      },
    );
  }
}
