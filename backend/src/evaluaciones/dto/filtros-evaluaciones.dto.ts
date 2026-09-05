import { IsEnum, IsOptional, IsString, Matches } from 'class-validator';
import { NivelEvaluacion } from '@prisma/client';

export class FiltrosEvaluacionesDto {
  @IsOptional() @IsString() alumnoId?: string;
  @IsOptional() @IsString() instructorId?: string;
  @IsOptional() @IsString() inscripcionId?: string;
  @IsOptional() @IsString() academiaId?: string;
  @IsOptional() @IsString() busqueda?: string;
  @IsOptional() @IsEnum(NivelEvaluacion) nivel?: NivelEvaluacion;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) desde?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) hasta?: string;
}
