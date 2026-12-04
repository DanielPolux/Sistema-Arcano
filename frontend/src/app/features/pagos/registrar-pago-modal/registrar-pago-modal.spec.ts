import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { RegistrarPagoModal } from './registrar-pago-modal';
import { PagosService } from '../../../core/services/pagos.service';
import { CatalogosService } from '../../../core/services/catalogos.service';

describe('Pago con comprobante', () => {
  it('conserva el pago cuando falla el PDF y el reintento no vuelve a cobrar', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const c = new RegistrarPagoModal(
      TestBed.inject(PagosService),
      TestBed.inject(CatalogosService),
    );
    c.inscripcionId = 'insc';
    c.monto = 50;
    c.formaPagoId = 'forma';
    c.guardar();
    http
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/pagos'))
      .flush({ id: 'p', monto: 50 });
    http
      .expectOne((r) => r.url.endsWith('/p/comprobante'))
      .flush(new Blob(['fallo']), { status: 500, statusText: 'Error' });
    expect(c.pagoRegistrado()?.id).toBe('p');
    expect(c.error()).toContain('ya está registrado');
    c.guardar();
    http.expectNone((r) => r.method === 'POST');
    http
      .expectOne((r) => r.url.endsWith('/p/comprobante'))
      .flush(new Blob(['fallo']), { status: 500, statusText: 'Error' });
    let cerrado = false;
    c.guardado.subscribe(() => (cerrado = true));
    c.cerrar();
    expect(cerrado).toBe(true);
    http.verify();
  });
});
