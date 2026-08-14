import { Component, OnInit, signal } from '@angular/core';
import { HorasPorInstructor, OcupacionSemanal, ReportesService } from '../../core/services/reportes.service';

function inicioDeSemana(fecha: Date): Date {
  const d = new Date(fecha);
  const dia = d.getDay();
  const diff = d.getDate() - dia + (dia === 0 ? -6 : 1); // lunes de esta semana
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

@Component({
  selector: 'app-reportes',
  imports: [],
  templateUrl: './reportes.html',
  styleUrl: './reportes.scss',
})
export class Reportes implements OnInit {
  horasInstructores = signal<HorasPorInstructor[]>([]);
  ocupacion = signal<OcupacionSemanal | null>(null);

  constructor(private service: ReportesService) {}

  ngOnInit() {
    const desde = inicioDeSemana(new Date());
    const hasta = new Date(desde);
    hasta.setDate(hasta.getDate() + 7);

    this.service.horasPorInstructor(desde, hasta).subscribe((data) => this.horasInstructores.set(data));
    this.service.ocupacionSemanal(desde, hasta).subscribe((data) => this.ocupacion.set(data));
  }
}
