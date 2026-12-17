import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CreateClaseDto } from './create-clase.dto';

export { EvaluacionClaseDto } from './create-clase.dto';

export class UpdateClaseDto extends PartialType(
  OmitType(CreateClaseDto, ['academiaId', 'alumnoLibre'] as const),
) {
  // Número de clase fijado a mano (Programación). null = volver a la numeración automática.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  numeroManual?: number | null;

  // Total de clases fijado a mano ("de M"). null = el que sale de las horas del plan.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  totalManual?: number | null;

  // Texto libre para la etiqueta del calendario (solo esta clase). null = la automática.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  etiquetaManual?: string | null;
}
