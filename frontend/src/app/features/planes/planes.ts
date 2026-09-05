import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PlanesService } from '../../core/services/planes.service';
import { Plan } from '../../core/models/plan.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface PlanForm {
  nombre: string;
  descripcion: string;
  horasViaPublica: number;
  horasCircuito: number;
  precio: number;
  serviciosTexto: string; // un servicio por línea, se separa al enviar
}

function planVacio(): PlanForm {
  return {
    nombre: '',
    descripcion: '',
    horasViaPublica: 0,
    horasCircuito: 0,
    precio: 0,
    serviciosTexto: '',
  };
}

function planAFormulario(p: Plan): PlanForm {
  return {
    nombre: p.nombre,
    descripcion: p.descripcion ?? '',
    horasViaPublica: p.horasViaPublica,
    horasCircuito: p.horasCircuito,
    precio: Number(p.precio),
    serviciosTexto: p.serviciosIncluidos.join('\n'),
  };
}

@Component({
  selector: 'app-planes',
  imports: [FormsModule, PageHeader],
  templateUrl: './planes.html',
  styleUrl: './planes.scss',
})
export class Planes implements OnInit {
  readonly operacion = new OperacionConfiguracion();
  planes = signal<Plan[]>([]);
  mostrarForm = signal(false);
  editandoId = signal<string | null>(null); // null = creando uno nuevo

  form: PlanForm = planVacio();

  constructor(private service: PlanesService) {}

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.service
      .listar()
      .subscribe({
        next: (data) => this.planes.set(data),
        error: (err: unknown) => this.operacion.mostrarError(err),
      });
  }

  formatoPrecio(precio: string): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
      Number(precio),
    );
  }

  abrirNuevo() {
    this.editandoId.set(null);
    this.form = planVacio();
    this.mostrarForm.set(true);
  }

  abrirEdicion(p: Plan) {
    this.editandoId.set(p.id);
    this.form = planAFormulario(p);
    this.mostrarForm.set(true);
  }

  cancelar() {
    this.mostrarForm.set(false);
  }

  guardar() {
    if (!this.form.nombre.trim()) return;

    const serviciosIncluidos = this.form.serviciosTexto
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const dto = {
      nombre: this.form.nombre,
      descripcion: this.form.descripcion || null,
      horasViaPublica: this.form.horasViaPublica,
      horasCircuito: this.form.horasCircuito,
      precio: this.form.precio,
      serviciosIncluidos,
    };

    const id = this.editandoId();
    const peticion = id ? this.service.actualizar(id, dto) : this.service.crear(dto);

    this.operacion.ejecutar(peticion, () => {
      this.mostrarForm.set(false);
      this.cargar();
    });
  }

  alternarActivo(p: Plan) {
    const accion = p.activo
      ? confirm(
          `¿Dejar de ofrecer "${p.nombre}"? Las inscripciones que ya lo usan no se ven afectadas.`,
        )
      : true;
    if (!accion) return;

    const peticion = p.activo ? this.service.desactivar(p.id) : this.service.reactivar(p.id);
    this.operacion.ejecutar(peticion, () => this.cargar());
  }
}
