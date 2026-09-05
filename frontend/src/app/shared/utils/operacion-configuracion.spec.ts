import { OperacionConfiguracion } from './operacion-configuracion';
import { HttpErrorResponse } from '@angular/common/http';
import { defer, of, Subject } from 'rxjs';

describe('Operaciones de configuración', () => {
  it('envía una sola petición mientras está pendiente y permite reintentar tras fallar', () => {
    const estado = new OperacionConfiguracion();
    const respuesta = new Subject<void>();
    let solicitudes = 0;
    let guardados = 0;
    const peticion = defer(() => {
      solicitudes++;
      return respuesta;
    });
    estado.ejecutar(peticion, () => guardados++);
    estado.ejecutar(peticion, () => guardados++);
    expect(solicitudes).toBe(1);
    expect(estado.pendiente()).toBe(true);
    respuesta.error(
      new HttpErrorResponse({
        status: 400,
        error: { message: ['Nombre inválido', 'Revisa el correo'] },
      }),
    );
    expect(guardados).toBe(0);
    expect(estado.error()).toBe('Nombre inválido. Revisa el correo');
    expect(estado.pendiente()).toBe(false);
    estado.ejecutar(of(undefined), () => guardados++);
    expect(guardados).toBe(1);
    expect(estado.error()).toBeNull();
  });
  it('muestra un error de conexión comprensible', () => {
    const estado = new OperacionConfiguracion();
    estado.mostrarError(new HttpErrorResponse({ status: 0 }));
    expect(estado.error()).toContain('conexión');
  });
});
