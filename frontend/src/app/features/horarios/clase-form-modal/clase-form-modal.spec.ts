import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ClaseFormModal } from './clase-form-modal';
import { InscripcionesService } from '../../../core/services/inscripciones.service';
import { HorariosService } from '../../../core/services/horarios.service';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InstructoresService } from '../../../core/services/instructores.service';
import { VehiculosService } from '../../../core/services/vehiculos.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';

describe('Nueva clase: selecciones automáticas', () => {
  let c: ClaseFormModal;
  let http: HttpTestingController;
  const plan = (id: string, alumnoId = 'a') => ({id, alumno:{id:alumnoId}, activo:true, estado:'ACTIVA', fechaInicio:'2030-01-01', horasDisponibles:10});
  beforeEach(() => {
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting(),InscripcionesService]});
    http = TestBed.inject(HttpTestingController);
    c = TestBed.runInInjectionContext(() => new ClaseFormModal(TestBed.inject(HorariosService),TestBed.inject(AlumnosService),TestBed.inject(InstructoresService),TestBed.inject(VehiculosService),TestBed.inject(EvaluacionesService)));
    c.horaInicioSugerida = new Date(2030,0,10,9);
    c.ngOnInit();
    http.expectOne(r=>r.url.endsWith('/alumnos')).flush([{id:'a',nombre:'Ana',academiaId:'academia'},{id:'b',nombre:'Bea',academiaId:'academia'}]);
    http.expectOne(r=>r.url.endsWith('/instructores')).flush([{id:'libre',nombre:'Libre',activo:true,academiaId:'academia'},{id:'ocupado',nombre:'Ocupado',activo:true,academiaId:'academia'},{id:'inactivo',nombre:'Inactivo',activo:false,academiaId:'academia'}]);
    http.expectOne(r=>r.url.endsWith('/vehiculos')).flush([{id:'v',placa:'AAA-001',activo:true,academiaId:'academia',instructorId:'libre'}]);
    http.expectOne(r=>r.url.endsWith('/semana')).flush([]);
    http.expectOne(r=>r.url.endsWith('/bloques-libres')).flush([9,11,14]);
  });
  afterEach(()=>{c.ngOnDestroy();http.verify();});
  function horarios(clases: unknown[] = []) {
    http.expectOne(r=>r.url.endsWith('/semana')).flush(clases);
    http.expectOne(r=>r.url.endsWith('/bloques-libres')).flush([9,11,14]);
  }
  it('autocompleta el plan elegible y limpia el anterior al cambiar de alumno',()=>{
    c.formData.alumnoId='a';c.onFiltroSlotCambiado();
    http.expectOne(r=>r.url.endsWith('/inscripciones')).flush([{...plan('agotado'),horasDisponibles:0},plan('vigente')]);horarios();
    expect(c.inscripcionId).toBe('vigente');
    c.formData.alumnoId='b';c.onFiltroSlotCambiado();expect(c.inscripcionId).toBe('');
    http.expectOne(r=>r.url.endsWith('/inscripciones')).flush([plan('otro','b')]);horarios();expect(c.inscripcionId).toBe('otro');
  });
  it('descarta respuestas pendientes del alumno anterior',()=>{
    c.formData.alumnoId='a';c.onFiltroSlotCambiado();
    const anterior=http.expectOne(r=>r.url.endsWith('/inscripciones'));
    const dia=http.expectOne(r=>r.url.endsWith('/semana'));
    const slots=http.expectOne(r=>r.url.endsWith('/bloques-libres'));
    c.formData.alumnoId='b';c.onFiltroSlotCambiado();
    expect(anterior.cancelled).toBe(true);expect(dia.cancelled).toBe(true);expect(slots.cancelled).toBe(true);
    http.expectOne(r=>r.url.endsWith('/inscripciones')).flush([plan('b-plan','b')]);horarios();expect(c.inscripcionId).toBe('b-plan');
  });
  it('filtra ocupados y autocompleta el vehículo del instructor libre',()=>{
    c.onFiltroSlotCambiado();
    horarios([{id:'clase',estado:'PROGRAMADA',horaInicio:new Date(2030,0,10,8).toISOString(),horaFin:new Date(2030,0,10,10).toISOString(),instructor:{id:'ocupado'},vehiculo:null}]);
    expect(c.instructoresDisponibles().map(i=>i.id)).toEqual(['libre']);
    c.formData.instructorId='libre';c.onInstructorCambiado();expect(c.formData.vehiculoId).toBe('v');
    http.expectOne(r=>r.url.endsWith('/bloques-libres')).flush([9,11]);
  });
  it('no autocompleta un vehículo ocupado y permite el límite contiguo',()=>{
    c.onFiltroSlotCambiado();
    horarios([{id:'clase',estado:'PROGRAMADA',horaInicio:new Date(2030,0,10,7).toISOString(),horaFin:new Date(2030,0,10,9).toISOString(),instructor:{id:'ocupado'},vehiculo:{id:'v'}}, {id:'otra',estado:'PROGRAMADA',horaInicio:new Date(2030,0,10,10).toISOString(),horaFin:new Date(2030,0,10,12).toISOString(),instructor:{id:'otro'},vehiculo:{id:'v'}}]);
    expect(c.instructoresDisponibles().some(i=>i.id==='ocupado')).toBe(true);
    c.formData.instructorId='libre';c.onInstructorCambiado();expect(c.formData.vehiculoId).toBe('');
    http.expectOne(r=>r.url.endsWith('/bloques-libres')).flush([9,11]);
  });
  it('borra instructor y vehículo si al cambiar de horario quedan ocupados',()=>{
    c.formData.instructorId='libre';c.formData.vehiculoId='v';c.formData.horaInicio=11;c.onFiltroSlotCambiado();
    horarios([{id:'clase',estado:'PROGRAMADA',horaInicio:new Date(2030,0,10,11).toISOString(),horaFin:new Date(2030,0,10,13).toISOString(),instructor:{id:'libre'},vehiculo:{id:'v'}}]);
    expect(c.formData.instructorId).toBe('');expect(c.formData.vehiculoId).toBe('');
  });
});
