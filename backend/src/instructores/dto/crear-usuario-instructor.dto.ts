import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

/** Crea el login (Usuario con rol INSTRUCTOR) para un Instructor ya existente y lo vincula. */
export class CrearUsuarioInstructorDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  // Si no se manda, se usa el nombre del instructor
  @IsOptional()
  @IsString()
  nombre?: string;
}
