import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { Evaluacion, NivelEvaluacion } from '../../core/models/evaluacion.model';
import { Evaluaciones } from './evaluaciones';
import { EvaluacionesService } from '../../core/services/evaluaciones.service';
import { AlumnosService } from '../../core/services/alumnos.service';

describe('Búsqueda de evaluaciones', () => {
  it('conserva las observaciones anteriores al corregir y evita envíos duplicados', () => {
    const respuesta=new Subject<Evaluacion>();
    const enviados: unknown[]=[];
    const service={listar:()=>of([]),guardar:(dto:unknown)=>{enviados.push(dto);return respuesta;}} as unknown as EvaluacionesService;
    const pagina=new Evaluaciones(service,{} as AlumnosService);
    const evaluacion={id:'e',nivel:NivelEvaluacion.INICIO,observaciones:'Texto anterior',puedeEditar:true,clase:{id:'c'}} as Evaluacion;
    pagina.abrirCorreccion(evaluacion);
    pagina.correccion.logros='Controla el vehículo';
    pagina.guardarCorreccion();pagina.guardarCorreccion();
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({claseId:'c',observaciones:'Texto anterior',logros:'Controla el vehículo'});
    respuesta.next(evaluacion);respuesta.complete();
    expect(pagina.editando()).toBeNull();pagina.ngOnDestroy();
  });
  it('combina los filtros y rechaza un rango de fechas invertido', () => {
    const consultas: unknown[]=[];
    const pagina=new Evaluaciones({listar:(f:unknown)=>{consultas.push(f);return of([]);}} as unknown as EvaluacionesService,{} as AlumnosService);
    pagina.filtros={inscripcionId:'plan-1',instructorId:'i',nivel:'DOMINADO',desde:'2026-09-01',hasta:'2026-09-05'};
    pagina.cargar();expect(consultas[0]).toMatchObject(pagina.filtros);
    pagina.filtros.hasta='2026-08-01';pagina.cargar();
    expect(consultas).toHaveLength(1);expect(pagina.cargaEvaluaciones.error()).toContain('fecha');pagina.ngOnDestroy();
  });
  it('filtra al escribir nombre o DNI y reemplaza una selección anterior', async () => {
    const consultas: unknown[] = [];
    await TestBed.configureTestingModule({
      imports: [Evaluaciones],
      providers: [
        {
          provide: EvaluacionesService,
          useValue: {
            listar: (filtros: unknown) => {
              consultas.push(filtros);
              return of([]);
            },
          },
        },
        { provide: AlumnosService, useValue: { listar: () => of([]) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Evaluaciones);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    for (const termino of ['Ana', '12345678']) {
      fixture.componentInstance.filtroAlumnoId.set('seleccion-anterior');
      input.value = termino;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(consultas.at(-1)).toEqual({ alumnoId: undefined, busqueda: termino });
      expect(fixture.componentInstance.filtroAlumnoId()).toBe('');
    }
    input.value = '';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(consultas.at(-1)).toEqual({ alumnoId: undefined, busqueda: '' });
    fixture.destroy();
  });
});
