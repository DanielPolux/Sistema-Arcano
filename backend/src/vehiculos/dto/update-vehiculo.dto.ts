import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateVehiculoDto } from './create-vehiculo.dto';
import { IsBoolean, IsOptional } from 'class-validator';

export class UpdateVehiculoDto extends PartialType(
  OmitType(CreateVehiculoDto, ['academiaId'] as const),
) {
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
