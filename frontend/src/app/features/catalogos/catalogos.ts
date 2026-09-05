import { OperacionConfiguracion } from '../../shared/utils/operacion-configuracion';
import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogosService } from '../../core/services/catalogos.service';
import { CategoriaLicencia, FormaPago } from '../../core/models/catalogo.model';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface ItemForm {
  nombre: string;
  orden: number;
}

function itemVacio(): ItemForm {
  return { nombre: '', orden: 0 };
}

interface GrupoReferencia {
  titulo: string;
  nota: string;
  valores: string[];
}

// Estados fijos de los que depende la lógica de negocio (agendado, evaluaciones, reportes) —
// a diferencia de Categoría de licencia y Forma de pago, no son catálogos editables: cambiar
// o borrar uno de estos valores rompería el calendario, las evaluaciones o los reportes en
// todo el sistema. Esta sección es solo de referencia/consulta.
const REFERENCIA_SISTEMA: GrupoReferencia[] = [
  {
    titulo: 'Estado de clase',
    nota: 'Controla el calendario de Horarios y el cálculo de horas dictadas.',
    valores: ['Programada', 'Completada', 'Cancelada', 'No asistió'],
  },
  {
    titulo: 'Estado de pago',
    nota: 'Se usa en Inscripciones y en los ingresos del Dashboard.',
    valores: ['Pendiente', 'Parcial', 'Pagado'],
  },
  {
    titulo: 'Tipo de práctica',
    nota: 'Se elige al agendar una clase y al evaluarla.',
    valores: ['Vía pública', 'Circuito'],
  },
  {
    titulo: 'Nivel de evaluación',
    nota: 'Calificación del instructor al completar una clase (3 estrellas).',
    valores: ['Inicio', 'En progreso', 'Dominado'],
  },
  {
    titulo: 'Roles de usuario',
    nota: 'Define qué puede ver y hacer cada persona en el sistema.',
    valores: ['Super Admin (dueño)', 'Admin de academia', 'Instructor', 'Alumno'],
  },
];

@Component({
  selector: 'app-catalogos',
  imports: [FormsModule, PageHeader],
  templateUrl: './catalogos.html',
  styleUrl: './catalogos.scss',
})
export class Catalogos implements OnInit {
  readonly operacion = new OperacionConfiguracion();
  readonly referencia = REFERENCIA_SISTEMA;

  categorias = signal<CategoriaLicencia[]>([]);
  formasPago = signal<FormaPago[]>([]);

  mostrarFormCategoria = signal(false);
  editandoCategoriaId = signal<string | null>(null);
  formCategoria: ItemForm = itemVacio();

  mostrarFormFormaPago = signal(false);
  editandoFormaPagoId = signal<string | null>(null);
  formFormaPago: ItemForm = itemVacio();

  constructor(private catalogosService: CatalogosService) {}

  ngOnInit() {
    this.cargarCategorias();
    this.cargarFormasPago();
  }

  private cargarCategorias() {
    this.catalogosService
      .listarCategorias()
      .subscribe({
        next: (data) => this.categorias.set(data),
        error: (err: unknown) => this.operacion.mostrarError(err),
      });
  }

  private cargarFormasPago() {
    this.catalogosService
      .listarFormasPago()
      .subscribe({
        next: (data) => this.formasPago.set(data),
        error: (err: unknown) => this.operacion.mostrarError(err),
      });
  }

  // --- Categorías de licencia ---

  abrirNuevaCategoria() {
    this.editandoCategoriaId.set(null);
    this.formCategoria = itemVacio();
    this.mostrarFormCategoria.set(true);
  }

  abrirEditarCategoria(c: CategoriaLicencia) {
    this.editandoCategoriaId.set(c.id);
    this.formCategoria = { nombre: c.nombre, orden: c.orden };
    this.mostrarFormCategoria.set(true);
  }

  cancelarCategoria() {
    this.mostrarFormCategoria.set(false);
  }

  guardarCategoria() {
    if (!this.formCategoria.nombre.trim()) return;

    const id = this.editandoCategoriaId();
    const peticion = id
      ? this.catalogosService.actualizarCategoria(id, this.formCategoria)
      : this.catalogosService.crearCategoria(this.formCategoria);

    this.operacion.ejecutar(peticion, () => {
      this.mostrarFormCategoria.set(false);
      this.cargarCategorias();
    });
  }

  alternarActivoCategoria(c: CategoriaLicencia) {
    const confirmado = c.activo
      ? confirm(
          `¿Desactivar "${c.nombre}"? Ya no aparecerá disponible al registrar una inscripción nueva.`,
        )
      : true;
    if (!confirmado) return;

    const peticion = c.activo
      ? this.catalogosService.desactivarCategoria(c.id)
      : this.catalogosService.reactivarCategoria(c.id);
    this.operacion.ejecutar(peticion, () => this.cargarCategorias());
  }

  // --- Formas de pago ---

  abrirNuevaFormaPago() {
    this.editandoFormaPagoId.set(null);
    this.formFormaPago = itemVacio();
    this.mostrarFormFormaPago.set(true);
  }

  abrirEditarFormaPago(f: FormaPago) {
    this.editandoFormaPagoId.set(f.id);
    this.formFormaPago = { nombre: f.nombre, orden: f.orden };
    this.mostrarFormFormaPago.set(true);
  }

  cancelarFormaPago() {
    this.mostrarFormFormaPago.set(false);
  }

  guardarFormaPago() {
    if (!this.formFormaPago.nombre.trim()) return;

    const id = this.editandoFormaPagoId();
    const peticion = id
      ? this.catalogosService.actualizarFormaPago(id, this.formFormaPago)
      : this.catalogosService.crearFormaPago(this.formFormaPago);

    this.operacion.ejecutar(peticion, () => {
      this.mostrarFormFormaPago.set(false);
      this.cargarFormasPago();
    });
  }

  alternarActivoFormaPago(f: FormaPago) {
    const confirmado = f.activo
      ? confirm(
          `¿Desactivar "${f.nombre}"? Ya no aparecerá disponible al registrar una inscripción nueva.`,
        )
      : true;
    if (!confirmado) return;

    const peticion = f.activo
      ? this.catalogosService.desactivarFormaPago(f.id)
      : this.catalogosService.reactivarFormaPago(f.id);
    this.operacion.ejecutar(peticion, () => this.cargarFormasPago());
  }
}
