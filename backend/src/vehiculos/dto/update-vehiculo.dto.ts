import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateVehiculoDto } from './create-vehiculo.dto';

export class UpdateVehiculoDto extends PartialType(OmitType(CreateVehiculoDto, ['academiaId'] as const)) {}
