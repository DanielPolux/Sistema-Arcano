import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsEnum, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateEvaluacionDto } from '../../evaluaciones/dto/create-evaluacion.dto';
import { EstadoClase } from '@prisma/client';
import { CreateClaseDto } from './create-clase.dto';

export class EvaluacionClaseDto extends OmitType(CreateEvaluacionDto, [
  'claseId',
] as const) {}

export class UpdateClaseDto extends PartialType(
  OmitType(CreateClaseDto, ['academiaId', 'alumnoLibre'] as const),
) {
  @IsOptional()
  @ValidateNested()
  @Type(() => EvaluacionClaseDto)
  evaluacion?: EvaluacionClaseDto;
  @IsOptional()
  @IsEnum(EstadoClase)
  estado?: EstadoClase;
}
