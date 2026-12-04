import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { Rol } from './core/models/rol.enum';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
  },
  {
    path: '',
    loadComponent: () => import('./shared/layout/shell').then((m) => m.Shell),
    canActivate: [authGuard],
    children: [
      { path: 'programacion', loadComponent: () => import('./features/reportes/programacion').then(m => m.Programacion), canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])] },
      {
        path: 'reportes',
        loadComponent: () => import('./features/reportes/reportes').then(m => m.Reportes),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'academias',
        loadComponent: () => import('./features/academias/academias').then(m => m.Academias),
        canActivate: [roleGuard([Rol.SUPER_ADMIN])],
      },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'horarios',
        loadComponent: () => import('./features/horarios/horarios').then((m) => m.Horarios),
      },
      {
        path: 'alumnos',
        loadComponent: () => import('./features/alumnos/alumnos').then((m) => m.Alumnos),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR])],
      },
      {
        // El agendado rápido requiere permisos de administración, así que la ficha completa
        // (con el botón de agendar) queda restringida a ADMIN_ACADEMIA, a diferencia del listado.
        path: 'alumnos/:id',
        loadComponent: () => import('./features/alumnos/alumno-detalle/alumno-detalle').then((m) => m.AlumnoDetalle),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'instructores',
        loadComponent: () => import('./features/instructores/instructores').then((m) => m.Instructores),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR])],
      },
      {
        path: 'vehiculos',
        loadComponent: () => import('./features/vehiculos/vehiculos').then((m) => m.Vehiculos),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR])],
      },
      {
        path: 'planes',
        loadComponent: () => import('./features/planes/planes').then((m) => m.Planes),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'catalogos',
        loadComponent: () => import('./features/catalogos/catalogos').then((m) => m.Catalogos),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'inscripciones',
        loadComponent: () => import('./features/inscripciones/inscripciones').then((m) => m.Inscripciones),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'pagos',
        loadComponent: () => import('./features/pagos/pagos').then((m) => m.Pagos),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA])],
      },
      {
        path: 'evaluaciones',
        loadComponent: () => import('./features/evaluaciones/evaluaciones').then((m) => m.Evaluaciones),
        canActivate: [roleGuard([Rol.ADMIN_ACADEMIA, Rol.INSTRUCTOR])],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
