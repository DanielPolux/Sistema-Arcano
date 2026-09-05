import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { Shell } from './shell';
import { AuthService } from '../../core/services/auth.service';
import { Rol } from '../../core/models/rol.enum';

describe('Shell empresarial', () => {
  it('conserva los accesos según el rol y presenta su nombre legible', async () => {
    const usuario = signal({ nombre: 'Usuario de prueba', rol: Rol.ALUMNO });
    await TestBed.configureTestingModule({
      imports: [Shell],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { usuario, logout: () => {} } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const links = () =>
      Array.from(
        fixture.nativeElement.querySelectorAll('nav a') as NodeListOf<HTMLAnchorElement>,
      ).map((a) => a.getAttribute('href'));
    expect(links()).toEqual(['/horarios']);
    expect(fixture.componentInstance.rolNombre()).toBe('Alumno');
    usuario.set({ nombre: 'Usuario de prueba', rol: Rol.ADMIN_ACADEMIA });
    fixture.detectChanges();
    expect(links()).toContain('/pagos');
    expect(links()).toContain('/dashboard');
    expect(fixture.componentInstance.rolNombre()).toBe('Administración');
  });

  it('actualiza la ubicación y cierra el menú tras navegar', () => {
    const events = new Subject<NavigationEnd>();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { url: '/dashboard', events } },
        { provide: AuthService, useValue: { usuario: signal({ rol: Rol.INSTRUCTOR }) } },
      ],
    });
    const shell = TestBed.runInInjectionContext(() => new Shell(TestBed.inject(AuthService)));
    expect(shell.seccion()).toBe('Resumen general');
    shell.menuAbierto.set(true);
    events.next(new NavigationEnd(1, '/alumnos/123', '/alumnos/123'));
    expect(shell.seccion()).toBe('Alumnos');
    expect(shell.menuAbierto()).toBe(false);
  });
});
