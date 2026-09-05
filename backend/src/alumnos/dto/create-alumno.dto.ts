import {
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

// Un <input> vacío en el frontend manda "", no ausente: sin este Transform,
// @IsOptional() no lo detecta como "no enviado" y @IsEmail()/@IsDateString() lo rechazan.
const vacioANull = ({ value }: { value: unknown }) =>
  value === '' ? null : value;

export class CreateAlumnoDto {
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
  documentoId?: string | null;

  @IsOptional()
  @Transform(vacioANull)
  @IsDateString()
  fechaNacimiento?: string | null;

  @IsOptional()
  @IsString()
  direccion?: string | null;

  @IsOptional()
  @IsString()
  observaciones?: string | null;

  // Solo SUPER_ADMIN la manda explícita (para crear alumnos en cualquier academia);
  // para ADMIN_ACADEMIA el controller la sobreescribe con la suya.
  @IsOptional()
  @IsString()
  academiaId?: string;
}
