import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';

/** Datos de un alumno LIBRE al agendarle una clase desde Horarios — ver horarios/solicitud-libre.ts. */
export class AlumnoLibreDto {
  @IsString()
  @IsNotEmpty()
  nombre: string;

  @IsString()
  @IsNotEmpty()
  telefono: string;

  // Cuántas clases pide en total. Solo se usa al abrir una solicitud nueva: si el alumno ya tiene
  // una con clases pendientes, la clase se descuenta de esa y este valor se ignora.
  @IsInt()
  @Min(1)
  @Max(20)
  clasesSolicitadas: number;
}
