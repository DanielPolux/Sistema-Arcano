import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { Rol } from '../../core/models/rol.enum';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  readonly Rol = Rol;
  readonly anioActual = new Date().getFullYear();
  readonly menuAbierto = signal(false);
  private readonly router = inject(Router);
  private readonly ruta = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => {
        this.menuAbierto.set(false);
        return event.urlAfterRedirects;
      }),
    ),
    { initialValue: this.router.url },
  );
  readonly seccion = computed(() => {
    const labels: Record<string, string> = {
      dashboard: 'Resumen general',
      horarios: 'Horarios',
      alumnos: 'Alumnos',
      evaluaciones: 'Evaluaciones',
      inscripciones: 'Inscripciones',
      pagos: 'Pagos',
      vehiculos: 'Vehículos',
      instructores: 'Instructores',
      planes: 'Planes',
      catalogos: 'Catálogos',
      reportes: 'Reportes',
      programacion: 'Programación diaria',
      academias: 'Academias',
    };
    return labels[this.ruta().split('/')[1]?.split('?')[0]] ?? 'Gestión académica';
  });
  readonly rolNombre = computed(
    () =>
      ({
        SUPER_ADMIN: 'Superadministrador',
        ADMIN_ACADEMIA: 'Administración',
        INSTRUCTOR: 'Instructor',
        ALUMNO: 'Alumno',
      })[this.auth.usuario()?.rol ?? Rol.ALUMNO],
  );
  constructor(public auth: AuthService) {}
  logout() {
    this.auth.logout();
  }
}
