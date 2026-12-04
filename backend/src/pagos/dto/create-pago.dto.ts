import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreatePagoDto {
  @IsString()
  inscripcionId: string;

  @IsNumber()
  @Min(0.01)
  monto: number;

  @IsString()
  formaPagoId: string;

  @IsOptional()
  @IsDateString()
  fecha?: string;

  @IsOptional()
  @IsString()
  notas?: string;

  // Solo SUPER_ADMIN la manda explícita; para ADMIN_ACADEMIA el controller la sobreescribe.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
