import { IsOptional, IsString, MinLength } from 'class-validator';

export class CreateAcademiaDto {
  @IsString()
  @MinLength(2)
  nombre: string;

  @IsOptional()
  @IsString()
  direccion?: string;

  @IsOptional()
  @IsString()
  telefono?: string;
}
