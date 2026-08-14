import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlumnosService } from '../../core/services/alumnos.service';
import { Alumno } from '../../core/models/alumno.model';

@Component({
  selector: 'app-alumnos',
  imports: [FormsModule, RouterLink],
  templateUrl: './alumnos.html',
  styleUrl: './alumnos.scss',
})
export class Alumnos implements OnInit {
  alumnos = signal<Alumno[]>([]);
  mostrarForm = signal(false);

  nuevo = { nombre: '', telefono: '', email: '', horasContratadas: 0 };

  constructor(private service: AlumnosService) {}

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.service.listar().subscribe((data) => this.alumnos.set(data));
  }

  crear() {
    if (!this.nuevo.nombre.trim()) return;
    this.service.crear(this.nuevo).subscribe(() => {
      this.nuevo = { nombre: '', telefono: '', email: '', horasContratadas: 0 };
      this.mostrarForm.set(false);
      this.cargar();
    });
  }
}
