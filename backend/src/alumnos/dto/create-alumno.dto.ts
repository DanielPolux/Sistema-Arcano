import { IsEmail, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

// Un <input> vacío en el frontend manda "", no ausente: sin este Transform,
// @IsOptional() no lo detecta como "no enviado" y @IsEmail() lo rechaza.
const vacioAUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class CreateAlumnoDto {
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
  documentoId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  horasContratadas?: number;

  // Solo SUPER_ADMIN la manda explícita (para crear alumnos en cualquier academia);
  // para ADMIN_ACADEMIA el controller la sobreescribe con la suya.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
