import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateAlumnoDto } from './create-alumno.dto';

export class UpdateAlumnoDto extends PartialType(
  OmitType(CreateAlumnoDto, ['academiaId'] as const),
) {}
