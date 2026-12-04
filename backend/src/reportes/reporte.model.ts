export interface ColumnaReporte {
  clave: string;
  titulo: string;
  tipo?: 'dinero' | 'numero';
  ancho?: number;
}
export interface ReporteGenerado {
  id: string;
  tipo: string;
  titulo: string;
  academia: string;
  generado: string;
  generadoPor: string;
  periodo: string;
  criterio: string;
  filtros: string[];
  columnas: ColumnaReporte[];
  filas: Record<string, string | number>[];
  totales: { etiqueta: string; valor: number; tipo?: 'dinero' | 'numero' }[];
  vence: string;
}
