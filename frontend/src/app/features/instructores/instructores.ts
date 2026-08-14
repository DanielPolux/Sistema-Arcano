import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InstructoresService } from '../../core/services/instructores.service';
import { AuthService } from '../../core/services/auth.service';
import { Instructor } from '../../core/models/instructor.model';
import { Rol } from '../../core/models/rol.enum';

interface InstructorForm {
  nombre: string;
  telefono: string;
  email: string;
  licencia: string;
}

function instructorVacio(): InstructorForm {
  return { nombre: '', telefono: '', email: '', licencia: '' };
}

function instructorAFormulario(i: Instructor): InstructorForm {
  return { nombre: i.nombre, telefono: i.telefono ?? '', email: i.email ?? '', licencia: i.licencia ?? '' };
}

@Component({
  selector: 'app-instructores',
  imports: [FormsModule],
  templateUrl: './instructores.html',
  styleUrl: './instructores.scss',
})
export class Instructores implements OnInit {
  instructores = signal<Instructor[]>([]);
  mostrarForm = signal(false);
  editandoId = signal<string | null>(null);

  form: InstructorForm = instructorVacio();

  constructor(
    private service: InstructoresService,
    public auth: AuthService,
  ) {}

  // Editar/desactivar es cosa de administración; el backend ya lo exige, esto solo evita
  // mostrarle botones inútiles a un instructor que entra a ver a sus colegas.
  puedeGestionar(): boolean {
    const rol = this.auth.usuario()?.rol;
    return rol === Rol.SUPER_ADMIN || rol === Rol.ADMIN_ACADEMIA;
  }

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.service.listar().subscribe((data) => this.instructores.set(data));
  }

  abrirNuevo() {
    this.editandoId.set(null);
    this.form = instructorVacio();
    this.mostrarForm.set(true);
  }

  abrirEdicion(i: Instructor) {
    this.editandoId.set(i.id);
    this.form = instructorAFormulario(i);
    this.mostrarForm.set(true);
  }

  cancelar() {
    this.mostrarForm.set(false);
  }

  guardar() {
    if (!this.form.nombre.trim()) return;

    const id = this.editandoId();
    const peticion = id ? this.service.actualizar(id, this.form) : this.service.crear(this.form);

    peticion.subscribe(() => {
      this.mostrarForm.set(false);
      this.cargar();
    });
  }

  alternarActivo(i: Instructor) {
    const confirmado = i.activo
      ? confirm(`¿Desactivar a "${i.nombre}"? Ya no aparecerá disponible para asignarlo a nuevas clases.`)
      : true;
    if (!confirmado) return;

    const peticion = i.activo ? this.service.desactivar(i.id) : this.service.reactivar(i.id);
    peticion.subscribe(() => this.cargar());
  }
}
