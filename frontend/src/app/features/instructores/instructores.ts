import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { InstructoresService } from '../../core/services/instructores.service';
import { AuthService } from '../../core/services/auth.service';
import { Instructor } from '../../core/models/instructor.model';
import { Rol } from '../../core/models/rol.enum';
import { PageHeader } from '../../shared/components/page-header/page-header';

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

interface AccesoForm {
  email: string;
  password: string;
}

function accesoVacio(): AccesoForm {
  return { email: '', password: '' };
}

@Component({
  selector: 'app-instructores',
  imports: [FormsModule, PageHeader],
  templateUrl: './instructores.html',
  styleUrl: './instructores.scss',
})
export class Instructores implements OnInit {
  instructores = signal<Instructor[]>([]);
  mostrarForm = signal(false);
  editandoId = signal<string | null>(null);

  form: InstructorForm = instructorVacio();

  // Instructor para el que se está creando un acceso (usuario/contraseña), o null si el diálogo está cerrado.
  creandoAccesoPara = signal<Instructor | null>(null);
  accesoForm: AccesoForm = accesoVacio();
  errorAcceso = signal<string | null>(null);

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

  abrirAcceso(i: Instructor) {
    this.errorAcceso.set(null);
    this.accesoForm = accesoVacio();
    this.creandoAccesoPara.set(i);
  }

  cancelarAcceso() {
    this.creandoAccesoPara.set(null);
  }

  guardarAcceso() {
    const instructor = this.creandoAccesoPara();
    if (!instructor || !this.accesoForm.email.trim() || !this.accesoForm.password.trim()) return;

    this.errorAcceso.set(null);
    this.service.crearUsuario(instructor.id, this.accesoForm).subscribe({
      next: () => {
        this.creandoAccesoPara.set(null);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.errorAcceso.set(err.error?.message ?? 'No se pudo crear el acceso.');
      },
    });
  }

  quitarAcceso(i: Instructor) {
    if (!confirm(`¿Quitar el acceso de "${i.nombre}"? Su cuenta no se borra, solo deja de estar vinculada.`)) return;
    this.service.desvincularUsuario(i.id).subscribe(() => this.cargar());
  }
}
