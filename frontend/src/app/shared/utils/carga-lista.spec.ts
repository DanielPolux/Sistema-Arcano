import { Subject, of, throwError } from 'rxjs';
import { CargaLista } from './carga-lista';

describe('Carga de listas', () => {
  it('descarta la respuesta anterior después de cambiar filtros', () => {
    const lista = new CargaLista<number>();
    const anterior = new Subject<number[]>();
    const actual = new Subject<number[]>();
    lista.cargar(anterior);
    lista.cargar(actual);
    actual.next([2]);
    anterior.next([1]);
    anterior.complete();
    expect(lista.datos()).toEqual([2]);
    expect(lista.cargando()).toBe(true);
    actual.complete();
    expect(lista.cargando()).toBe(false);
    lista.destruir();
  });
  it('permite recuperar una carga fallida sin mostrar datos obsoletos', () => {
    const lista = new CargaLista<number>();
    lista.cargar(of([1]));
    lista.cargar(throwError(() => new Error('network')));
    expect(lista.datos()).toEqual([]);
    expect(lista.error()).toBeTruthy();
    lista.cargar(of([2]));
    expect(lista.error()).toBeNull();
    expect(lista.datos()).toEqual([2]);
  });
});
