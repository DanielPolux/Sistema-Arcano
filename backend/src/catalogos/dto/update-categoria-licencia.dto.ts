import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateCategoriaLicenciaDto } from './create-categoria-licencia.dto';

export class UpdateCategoriaLicenciaDto extends PartialType(
  OmitType(CreateCategoriaLicenciaDto, ['academiaId'] as const),
) {
  // No va en el create (una fila nueva siempre nace activa); solo se usa para reactivar.
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
