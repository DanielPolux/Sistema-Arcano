import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateInscripcionDto } from './create-inscripcion.dto';
import { EstadoInscripcion } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';

export class UpdateInscripcionDto extends PartialType(
  OmitType(CreateInscripcionDto, ['academiaId'] as const),
) {
  @IsOptional()
  @IsEnum(EstadoInscripcion)
  estado?: EstadoInscripcion;
}
