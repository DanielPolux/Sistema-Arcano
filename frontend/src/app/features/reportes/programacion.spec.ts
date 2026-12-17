import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from '../../core/services/auth.service';
import { mananaPeru, Programacion } from './programacion';

describe('Programación diaria', () => {
  let c: Programacion;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { usuario: signal({ rol: 'ADMIN_ACADEMIA' }) } },
      ],
    });
    c = TestBed.runInInjectionContext(() => new Programacion());
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    c.ngOnDestroy();
    http.verify();
  });
  it('selecciona mañana en Perú incluso antes de medianoche UTC y en cambio de año', () => {
    expect(mananaPeru(new Date('2030-01-01T04:59:00Z'))).toBe('2030-01-01');
    expect(mananaPeru(new Date('2030-01-01T05:00:00Z'))).toBe('2030-01-02');
  });
  it('cancela la consulta y elimina la vista anterior al cambiar la fecha', () => {
    c.generar();
    const req = http.expectOne((r) => r.url.endsWith('/programacion'));
    c.invalidar();
    expect(req.cancelled).toBe(true);
    expect(c.dato()).toBeNull();
    expect(c.cargando()).toBe(false);
  });
  it('numera las horas del plan por fila y no invade la siguiente', () => {
    c.generar();
    http
      .expectOne((r) => r.url.endsWith('/programacion'))
      .flush({
        id: 'r',
        academia: 'Academia',
        fecha: c.fecha,
        generado: new Date().toISOString(),
        instructores: [{ id: 'i', nombre: 'Jorge' }],
        clases: [
          {
            id: 'c',
            instructorId: 'i',
            alumno: 'Ángela',
            inicio: '05:00',
            fin: '07:00',
            numero: 3,
            total: 5,
            practica: 'Circuito',
            vehiculo: 'ABC-123',
          },
        ],
      });
    expect(c.etiqueta(c.clases('i', 5)[0], 5)).toBe('(05)');
    expect(c.etiqueta(c.clases('i', 6)[0], 6)).toBe('(06)');
    const primera = { ...c.clases('i', 5)[0], numero: 1 };
    expect(c.etiqueta(primera, 5)).toBe('(01)');
    expect(c.etiqueta(primera, 6)).toBe('(02)');
    const quinta = { ...primera, numero: 5 };
    expect(c.etiqueta(quinta, 5)).toBe('(09)');
    expect(c.etiqueta(quinta, 6)).toBe('(10)');
    expect(c.clases('i', 7)).toEqual([]);
    expect(c.hora(5)).toBe('05:00');
    expect(c.horas.at(-1)).toBe(22); // última fila 22:00–23:00
  });
});
