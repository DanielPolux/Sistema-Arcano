import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/services/auth.service';
import { Reportes } from './reportes';

describe('Reportes', () => {
  let componente: Reportes;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting(),{provide:AuthService,useValue:{usuario:signal({rol:'ADMIN_ACADEMIA'})}}]});
    componente=TestBed.runInInjectionContext(()=>new Reportes());
    http=TestBed.inject(HttpTestingController);
  });
  afterEach(()=>{componente.ngOnDestroy();http.verify();});
  it('rechaza fechas invertidas sin consultar',()=>{
    componente.desde='2030-02-01';componente.hasta='2030-01-01';componente.generar();
    expect(componente.error()).toContain('rango');
    http.expectNone(r=>r.url.includes('/generar'));
  });
  it('envía búsqueda y cancela una consulta al cambiar filtros',()=>{
    componente.desde='2030-01-01';componente.hasta='2030-01-31';componente.busqueda='  12345678  ';componente.generar();
    const solicitud=http.expectOne(r=>r.url.endsWith('/reportes/generar'));
    expect(solicitud.request.params.get('busqueda')).toBe('12345678');
    componente.invalidar();
    expect(solicitud.cancelled).toBe(true);
    expect(componente.cargando()).toBe(false);
    expect(componente.reporte()).toBeNull();
  });
  it('limpia filtros incompatibles al cambiar de reporte',()=>{
    componente.formaPagoId='pago';componente.nivel='DOMINADO';componente.estado='ACTIVA';componente.tipo='asistencia';componente.cambiarTipo();
    expect(componente.formaPagoId).toBe('');expect(componente.nivel).toBe('');expect(componente.estado).toBe('');
  });
  it('presenta errores del servidor y permite reintentar',()=>{
    componente.generar();http.expectOne(r=>r.url.endsWith('/reportes/generar')).flush({message:'Reduce el período'},{status:400,statusText:'Bad Request'});
    expect(componente.error()).toBe('Reduce el período');expect(componente.cargando()).toBe(false);
  });
});
