import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

// Un <input> vacío en el frontend manda "", no ausente: sin este Transform,
// @IsOptional() no lo detecta como "no enviado" y @IsEmail() lo rechaza.
const vacioANull = ({ value }: { value: unknown }) =>
  value === '' ? null : value;

export class CreateInstructorDto {
  @IsString()
  @MinLength(2)
  nombre: string;

  @IsOptional()
  @IsString()
  telefono?: string | null;

  @IsOptional()
  @Transform(vacioANull)
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  licencia?: string | null;

  @IsOptional()
  @IsString()
  academiaId?: string;
}
