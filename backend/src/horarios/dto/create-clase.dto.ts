import { OmitType } from '@nestjs/mapped-types';
import { EstadoClase, TipoPractica } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CreateEvaluacionDto } from '../../evaluaciones/dto/create-evaluacion.dto';
import { AlumnoLibreDto } from './alumno-libre.dto';

export class EvaluacionClaseDto extends OmitType(CreateEvaluacionDto, [
  'claseId',
] as const) {}

export class CreateClaseDto {
  // Obligatorio salvo para un alumno libre, que se manda en `alumnoLibre` (uno u otro, no ambos —
  // lo valida HorariosService.create).
  @ValidateIf((o: CreateClaseDto) => !o.alumnoLibre)
  @IsString()
  alumnoId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AlumnoLibreDto)
  alumnoLibre?: AlumnoLibreDto;

  @IsOptional()
  @IsString()
  inscripcionId?: string;

  @IsString()
  instructorId: string;

  @IsOptional()
  @IsString()
  vehiculoId?: string;

  // ISO 8601, ej. "2026-08-17T09:00:00"
  @IsDateString()
  horaInicio: string;

  @IsDateString()
  horaFin: string;

  @IsOptional()
  @IsEnum(TipoPractica)
  tipoPractica?: TipoPractica;

  @IsOptional()
  @IsString()
  notas?: string;

  @IsOptional()
  @IsString()
  academiaId?: string;

  // Al crear, solo para regularizar una clase pasada (COMPLETADA / NO_ASISTIO); al editar, el
  // estado normal de la clase.
  @IsOptional()
  @IsEnum(EstadoClase)
  estado?: EstadoClase;

  @IsOptional()
  @ValidateNested()
  @Type(() => EvaluacionClaseDto)
  evaluacion?: EvaluacionClaseDto;
}
