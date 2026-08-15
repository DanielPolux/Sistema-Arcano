import { Type } from 'class-transformer';
import { IsOptional, ValidateNested } from 'class-validator';
import { CreateAlumnoDto } from './create-alumno.dto';
import { DatosInscripcionAlumnoDto } from './datos-inscripcion-alumno.dto';

/**
 * Registro combinado: crea el Alumno y, si se completó plan/categoría/monto/forma de pago, su
 * primera Inscripcion en la misma operación (transaccional). La sección de inscripción queda
 * opcional a propósito — sigue siendo válido registrar solo a la persona y matricularla después
 * desde Inscripciones, como ya se podía hacer.
 */
export class CreateAlumnoConInscripcionDto {
  @ValidateNested()
  @Type(() => CreateAlumnoDto)
  alumno: CreateAlumnoDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => DatosInscripcionAlumnoDto)
  inscripcion?: DatosInscripcionAlumnoDto;
}
