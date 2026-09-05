import { TipoPractica } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';

export class CreateClaseDto {
  @IsString()
  alumnoId: string;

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
}
