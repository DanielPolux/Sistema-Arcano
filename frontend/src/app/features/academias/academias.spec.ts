import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Academias } from './academias';
import { environment } from '../../../environments/environment';

describe('Alta de academia y administrador', () => {
  it('envía ambos juntos, evita duplicados y limpia la contraseña al completar', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const componente = TestBed.runInInjectionContext(() => new Academias());
    const http = TestBed.inject(HttpTestingController);
    componente.nombre = ' Academia QA ';
    componente.adminNombre = ' Admin QA ';
    componente.adminEmail = 'ADMIN@EXAMPLE.COM';
    componente.adminPassword = 'ClavePrueba123';
    componente.confirmacion = 'otra';
    componente.guardar();
    http.expectNone(`${environment.apiUrl}/academias`);
    componente.confirmacion = componente.adminPassword;
    componente.guardar();
    componente.guardar();
    const peticion = http.expectOne({ method: 'POST', url: `${environment.apiUrl}/academias` });
    expect(peticion.request.body.administrador).toEqual({
      nombre: 'Admin QA',
      email: 'admin@example.com',
      password: 'ClavePrueba123',
    });
    peticion.flush({ id: 'qa', nombre: 'Academia QA' });
    expect(componente.adminPassword).toBe('');
    expect(componente.confirmacion).toBe('');
    expect(componente.mensaje).toContain('admin@example.com');
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/academias` }).flush([]);
    http.verify();
    componente.ngOnDestroy();
  });
});
