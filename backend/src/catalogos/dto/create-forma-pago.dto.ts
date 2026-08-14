import { IsInt, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateFormaPagoDto {
  @IsString()
  @MinLength(1)
  nombre: string;

  @IsOptional()
  @IsInt()
  orden?: number;

  // Solo SUPER_ADMIN la manda explícita; para ADMIN_ACADEMIA el controller la sobreescribe.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
