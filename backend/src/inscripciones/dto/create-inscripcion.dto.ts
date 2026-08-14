import { CategoriaLicencia, EstadoPago, FormaPago } from '@prisma/client';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateInscripcionDto {
  @IsString()
  alumnoId: string;

  @IsString()
  planId: string;

  @IsEnum(CategoriaLicencia)
  categoria: CategoriaLicencia;

  @IsDateString()
  fechaInicio: string;

  @IsNumber()
  @Min(0)
  monto: number;

  @IsEnum(FormaPago)
  formaPago: FormaPago;

  @IsOptional()
  @IsEnum(EstadoPago)
  estadoPago?: EstadoPago;

  @IsOptional()
  @IsDateString()
  fechaPago?: string;

  @IsOptional()
  @IsString()
  notas?: string;

  // Solo SUPER_ADMIN la manda explícita; para ADMIN_ACADEMIA el controller la sobreescribe.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
