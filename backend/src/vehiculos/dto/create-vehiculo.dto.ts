import { IsOptional, IsString, MinLength } from 'class-validator';

export class CreateVehiculoDto {
  @IsString()
  @MinLength(2)
  placa: string;

  @IsOptional()
  @IsString()
  marca?: string | null;

  @IsOptional()
  @IsString()
  modelo?: string | null;

  @IsOptional()
  @IsString()
  transmision?: string | null;

  @IsOptional()
  @IsString()
  instructorId?: string | null;

  @IsOptional()
  @IsString()
  academiaId?: string;
}
