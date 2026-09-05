import { IsDateString, IsOptional, IsString } from 'class-validator';

/** Cuerpo para "agendar rápido" desde la ficha del alumno: no pide instructor, se auto-asigna. */
export class AgendarRapidoDto {
  @IsString()
  alumnoId: string;

  @IsOptional()
  @IsString()
  inscripcionId?: string;

  @IsDateString()
  horaInicio: string;

  @IsDateString()
  horaFin: string;

  @IsOptional()
  @IsString()
  notas?: string;

  // Solo SUPER_ADMIN la manda explícita; para ADMIN_ACADEMIA el controller la sobreescribe.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
