import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateInscripcionDto } from './create-inscripcion.dto';

export class UpdateInscripcionDto extends PartialType(OmitType(CreateInscripcionDto, ['academiaId'] as const)) {}
