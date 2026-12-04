import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { Rol } from '@prisma/client';

export class CreateUsuarioDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsString()
  @MinLength(2)
  nombre: string;

  @IsEnum(Rol)
  rol: Rol;

  // Requerido para todos los roles excepto SUPER_ADMIN (se valida en el service)
  @IsOptional()
  @IsString()
  academiaId?: string;
}
