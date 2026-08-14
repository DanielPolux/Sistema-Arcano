import { NivelEvaluacion } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class CreateEvaluacionDto {
  @IsString()
  claseId: string;

  @IsEnum(NivelEvaluacion)
  nivel: NivelEvaluacion;

  @IsOptional()
  @IsString()
  observaciones?: string;
}
