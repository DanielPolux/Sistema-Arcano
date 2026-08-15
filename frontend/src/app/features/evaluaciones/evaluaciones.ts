import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { EvaluacionesService } from '../../core/services/evaluaciones.service';
import { Evaluacion, NIVEL_ESTRELLAS, NIVEL_LABEL } from '../../core/models/evaluacion.model';
import { TIPO_PRACTICA_LABEL } from '../../core/models/clase.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

@Component({
  selector: 'app-evaluaciones',
  imports: [DatePipe, PageHeader],
  templateUrl: './evaluaciones.html',
  styleUrl: './evaluaciones.scss',
})
export class Evaluaciones implements OnInit {
  readonly nivelLabel = NIVEL_LABEL;
  readonly nivelEstrellas = NIVEL_ESTRELLAS;
  readonly tipoPracticaLabel = TIPO_PRACTICA_LABEL;
  readonly estrellasMax = [1, 2, 3];

  evaluaciones = signal<Evaluacion[]>([]);

  constructor(private service: EvaluacionesService) {}

  ngOnInit() {
    this.service.listar().subscribe((data) => this.evaluaciones.set(data));
  }
}
