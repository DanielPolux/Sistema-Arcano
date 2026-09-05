import { NivelEvaluacion } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class CreateEvaluacionDto {
  @IsOptional()
  @IsString()
  logros?: string;

  @IsOptional()
  @IsString()
  porMejorar?: string;

  @IsOptional()
  @IsString()
  proximaClase?: string;
  @IsString()
  claseId: string;

  @IsEnum(NivelEvaluacion)
  nivel: NivelEvaluacion;

  @IsOptional()
  @IsString()
  observaciones?: string;
}
