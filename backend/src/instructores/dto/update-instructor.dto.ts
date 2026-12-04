import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateInstructorDto } from './create-instructor.dto';

export class UpdateInstructorDto extends PartialType(
  OmitType(CreateInstructorDto, ['academiaId'] as const),
) {
  // No va en CreateInstructorDto (uno nuevo siempre nace activo); solo se usa para reactivar.
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
