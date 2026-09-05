export interface Plan {
  id: string;
  nombre: string;
  descripcion?: string | null;
  horasViaPublica: number;
  horasCircuito: number;
  totalHoras: number;
  precio: string; // Prisma Decimal viaja como string en JSON
  serviciosIncluidos: string[];
  activo: boolean;
  academiaId: string;
}

export interface CreatePlan {
  nombre: string;
  descripcion?: string | null;
  horasViaPublica: number;
  horasCircuito: number;
  precio: number;
  serviciosIncluidos?: string[];
}
