import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { VehiculosService } from '../../core/services/vehiculos.service';
import { InstructoresService } from '../../core/services/instructores.service';
import { AuthService } from '../../core/services/auth.service';
import { Vehiculo } from '../../core/models/vehiculo.model';
import { Instructor } from '../../core/models/instructor.model';
import { Rol } from '../../core/models/rol.enum';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface VehiculoForm {
  placa: string;
  marca: string;
  modelo: string;
  transmision: string;
  instructorId: string; // '' = sin asignar
}

function vehiculoVacio(): VehiculoForm {
  return { placa: '', marca: '', modelo: '', transmision: '', instructorId: '' };
}

function vehiculoAFormulario(v: Vehiculo): VehiculoForm {
  return {
    placa: v.placa,
    marca: v.marca ?? '',
    modelo: v.modelo ?? '',
    transmision: v.transmision ?? '',
    instructorId: v.instructorId ?? '',
  };
}

@Component({
  selector: 'app-vehiculos',
  imports: [FormsModule, PageHeader],
  templateUrl: './vehiculos.html',
  styleUrl: './vehiculos.scss',
})
export class Vehiculos implements OnInit {
  readonly operacion = new OperacionConfiguracion();
  vehiculos = signal<Vehiculo[]>([]);
  instructores = signal<Instructor[]>([]);
  mostrarForm = signal(false);
  editandoId = signal<string | null>(null);

  form: VehiculoForm = vehiculoVacio();

  constructor(
    private service: VehiculosService,
    private instructoresService: InstructoresService,
    public auth: AuthService,
  ) {}

  // Editar/desactivar es cosa de administración; el backend ya lo exige, esto solo evita
  // mostrarle botones inútiles a un instructor que entra a ver la flota.
  puedeGestionar(): boolean {
    const rol = this.auth.usuario()?.rol;
    return rol === Rol.SUPER_ADMIN || rol === Rol.ADMIN_ACADEMIA;
  }

  ngOnInit() {
    this.cargar();
    this.instructoresService
      .listar()
      .subscribe({
        next: (data) => this.instructores.set(data),
        error: (err: unknown) => this.operacion.mostrarError(err),
      });
  }

  cargar() {
    this.service
      .listar()
      .subscribe({
        next: (data) => this.vehiculos.set(data),
        error: (err: unknown) => this.operacion.mostrarError(err),
      });
  }

  marcaModelo(v: Vehiculo): string {
    return [v.marca, v.modelo].filter((x) => x).join(' ') || '—';
  }

  transmisionLabel(t?: string | null): string {
    if (t === 'automatico') return 'Automático';
    if (t === 'manual') return 'Manual';
    return '—';
  }

  abrirNuevo() {
    this.editandoId.set(null);
    this.form = vehiculoVacio();
    this.mostrarForm.set(true);
  }

  abrirEdicion(v: Vehiculo) {
    this.editandoId.set(v.id);
    this.form = vehiculoAFormulario(v);
    this.mostrarForm.set(true);
  }

  cancelar() {
    this.mostrarForm.set(false);
  }

  guardar() {
    if (!this.form.placa.trim()) return;

    const dto = {
      placa: this.form.placa,
      marca: this.form.marca || null,
      modelo: this.form.modelo || null,
      transmision: this.form.transmision || null,
      instructorId: this.form.instructorId || null,
    };

    const id = this.editandoId();
    const peticion = id ? this.service.actualizar(id, dto) : this.service.crear(dto);

    this.operacion.ejecutar(peticion, () => {
      this.mostrarForm.set(false);
      this.cargar();
    });
  }

  alternarActivo(v: Vehiculo) {
    const confirmado = v.activo
      ? confirm(
          `¿Desactivar el vehículo "${v.placa}"? Ya no aparecerá disponible para asignarlo a nuevas clases.`,
        )
      : true;
    if (!confirmado) return;

    const peticion = v.activo ? this.service.desactivar(v.id) : this.service.reactivar(v.id);
    this.operacion.ejecutar(peticion, () => this.cargar());
  }
}
