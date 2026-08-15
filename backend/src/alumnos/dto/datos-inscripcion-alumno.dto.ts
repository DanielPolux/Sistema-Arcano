import { EstadoPago } from '@prisma/client';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';

/** Igual que CreateInscripcionDto pero sin alumnoId/academiaId — van implícitos: el alumno se
 * crea en la misma llamada y la academia sale del usuario autenticado. */
export class DatosInscripcionAlumnoDto {
  @IsString()
  planId: string;

  @IsString()
  categoriaId: string;

  @IsDateString()
  fechaInicio: string;

  @IsNumber()
  @Min(0)
  monto: number;

  @IsString()
  formaPagoId: string;

  @IsOptional()
  @IsEnum(EstadoPago)
  estadoPago?: EstadoPago;

  @IsOptional()
  @IsDateString()
  fechaPago?: string;

  @IsOptional()
  @IsString()
  notas?: string;
}
