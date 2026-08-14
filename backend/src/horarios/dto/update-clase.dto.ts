import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsEnum, IsOptional } from 'class-validator';
import { EstadoClase } from '@prisma/client';
import { CreateClaseDto } from './create-clase.dto';

export class UpdateClaseDto extends PartialType(OmitType(CreateClaseDto, ['academiaId'] as const)) {
  @IsOptional()
  @IsEnum(EstadoClase)
  estado?: EstadoClase;
}
