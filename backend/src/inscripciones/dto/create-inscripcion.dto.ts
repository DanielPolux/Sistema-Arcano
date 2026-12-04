import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

// estadoPago/fechaPago NO van acá: PagosService los calcula solo a partir de los Pago
// registrados contra esta inscripción (ver nota en schema.prisma junto al modelo Pago).
export class CreateInscripcionDto {
  @IsString()
  alumnoId: string;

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
  @IsString()
  notas?: string;

  // Solo SUPER_ADMIN la manda explícita; para ADMIN_ACADEMIA el controller la sobreescribe.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
