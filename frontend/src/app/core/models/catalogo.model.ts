// Catálogos editables por academia (a diferencia de los estados fijos del sistema, que
// tienen lógica de negocio atada — ver la sección de referencia en la pantalla Catálogos).
export interface ItemCatalogo {
  id: string;
  nombre: string;
  orden: number;
  activo: boolean;
  academiaId: string;
}

export type CategoriaLicencia = ItemCatalogo;
export type FormaPago = ItemCatalogo;

export interface CreateItemCatalogo {
  nombre: string;
  orden?: number;
}
