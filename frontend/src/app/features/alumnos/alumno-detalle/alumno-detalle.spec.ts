import { AlumnoDetalle } from './alumno-detalle';
import { Alumno } from '../../../core/models/alumno.model';
import { Inscripcion } from '../../../core/models/inscripcion.model';
import { ActivatedRoute, Router } from '@angular/router';
import { AlumnosService } from '../../../core/services/alumnos.service';
import { InscripcionesService } from '../../../core/services/inscripciones.service';
import { HorariosService } from '../../../core/services/horarios.service';
import { EvaluacionesService } from '../../../core/services/evaluaciones.service';
import { PagosService } from '../../../core/services/pagos.service';
import { of } from 'rxjs';

describe('Ficha con varias inscripciones', () => {
  it('usa el saldo del backend y registra pagos en el plan seleccionado', () => {
    const actualizado = { horasContratadas: 16, horasRealizadas: 4, horasDisponibles: 0 } as Alumno;
    const alumnosService = { obtener: () => of(actualizado) } as unknown as AlumnosService;
    const horariosService = { semana: () => of([]) } as unknown as HorariosService;
    const ficha = new AlumnoDetalle(
      {} as ActivatedRoute,
      {} as Router,
      alumnosService,
      { listar: () => of(planes) } as unknown as InscripcionesService,
      horariosService,
      {} as EvaluacionesService,
      {} as PagosService,
    );
    const planes = [
      { id: 'primero', activo: true, saldoPendiente: 20 },
      { id: 'segundo', activo: true, saldoPendiente: 50 },
      { id: 'historico', activo: false, saldoPendiente: 10 },
    ] as Inscripcion[];
    ficha.inscripciones.set(planes);
    ficha.alumno.set({ horasContratadas: 16, horasRealizadas: 4, horasDisponibles: 12 } as Alumno);
    expect(ficha.inscripcionesActivas()).toHaveLength(2);
    expect(ficha.horasContratadas()).toBe(16);
    expect(ficha.horasDisponibles()).toBe(12);
    expect(ficha.puedeAgendar()).toBe(true);
    ficha.abrirFormPago(planes[1]);
    expect(ficha.inscripcionParaPago()?.id).toBe('segundo');
    ficha.abrirFormPago(planes[2]);
    expect(ficha.inscripcionParaPago()?.id).toBe('historico');
    ficha.onFormGuardado();
    expect(ficha.horasDisponibles()).toBe(0);
    expect(ficha.puedeAgendar()).toBe(false);
  });
});
