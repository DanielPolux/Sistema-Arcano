export type TipoReporte =
  'cobros' | 'saldos' | 'planes' | 'asistencia' | 'progreso' | 'instructores' | 'vehiculos';
export interface ReporteGenerado {
  id: string;
  tipo: TipoReporte;
  titulo: string;
  academia: string;
  generado: string;
  generadoPor: string;
  periodo: string;
  criterio: string;
  filtros: string[];
  vence: string;
  columnas: { clave: string; titulo: string; tipo?: 'dinero' | 'numero' }[];
  filas: Record<string, string | number>[];
  totales: { etiqueta: string; valor: number; tipo?: 'dinero' | 'numero' }[];
}
