import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateAcademiaDto } from './create-academia.dto';

export class UpdateAcademiaDto extends PartialType(
  OmitType(CreateAcademiaDto, ['administrador'] as const),
) {}
