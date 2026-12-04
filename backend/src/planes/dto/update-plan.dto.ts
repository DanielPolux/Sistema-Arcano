import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreatePlanDto } from './create-plan.dto';

export class UpdatePlanDto extends PartialType(
  OmitType(CreatePlanDto, ['academiaId'] as const),
) {
  // No va en CreatePlanDto (un plan nuevo siempre nace activo); solo se usa para reactivar
  // uno que se había desactivado.
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
