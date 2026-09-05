import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

export class CreatePlanDto {
  @IsString()
  @MinLength(2)
  nombre: string;

  @IsOptional()
  @IsString()
  descripcion?: string | null;

  @IsInt()
  @Min(0)
  horasViaPublica: number;

  @IsInt()
  @Min(0)
  horasCircuito: number;

  @IsNumber()
  @Min(0)
  precio: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serviciosIncluidos?: string[];

  // Solo SUPER_ADMIN la manda explícita; para ADMIN_ACADEMIA el controller la sobreescribe.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
