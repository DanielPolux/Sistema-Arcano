import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

// Un <input> vacío en el frontend manda "", no ausente: sin este Transform,
// @IsOptional() no lo detecta como "no enviado" y @IsEmail() lo rechaza.
const vacioAUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class CreateInstructorDto {
  @IsString()
  @MinLength(2)
  nombre: string;

  @IsOptional()
  @IsString()
  telefono?: string;

  @IsOptional()
  @Transform(vacioAUndefined)
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  licencia?: string;

  @IsOptional()
  @IsString()
  academiaId?: string;
}
