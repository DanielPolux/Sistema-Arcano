import { IsOptional, IsString, MinLength } from 'class-validator';

export class CreateVehiculoDto {
  @IsString()
  @MinLength(2)
  placa: string;

  @IsOptional()
  @IsString()
  marca?: string;

  @IsOptional()
  @IsString()
  modelo?: string;

  @IsOptional()
  @IsString()
  transmision?: string;

  @IsOptional()
  @IsString()
  instructorId?: string;

  @IsOptional()
  @IsString()
  academiaId?: string;
}
