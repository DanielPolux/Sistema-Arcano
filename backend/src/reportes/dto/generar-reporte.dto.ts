import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export const TIPOS_REPORTE = [
  'cobros',
  'saldos',
  'planes',
  'asistencia',
  'progreso',
  'instructores',
  'vehiculos',
] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];
export class GenerarReporteDto {
  @IsIn(TIPOS_REPORTE) tipo: TipoReporte;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) desde: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) hasta: string;
  @IsOptional() @IsString() academiaId?: string;
  @IsOptional() @IsString() @MaxLength(100) busqueda?: string;
  @IsOptional() @IsString() instructorId?: string;
  @IsOptional() @IsString() vehiculoId?: string;
  @IsOptional() @IsString() formaPagoId?: string;
  @IsOptional() @IsString() inscripcionId?: string;
  @IsOptional()
  @IsIn([
    'ACTIVA',
    'FINALIZADA',
    'CANCELADA',
    'PROGRAMADA',
    'COMPLETADA',
    'NO_ASISTIO',
  ])
  estado?: string;
  @IsOptional() @IsIn(['INICIO', 'EN_PROGRESO', 'DOMINADO']) nivel?: string;
}
