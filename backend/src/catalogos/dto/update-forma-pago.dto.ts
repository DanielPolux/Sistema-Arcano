import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateFormaPagoDto } from './create-forma-pago.dto';

export class UpdateFormaPagoDto extends PartialType(
  OmitType(CreateFormaPagoDto, ['academiaId'] as const),
) {
  // No va en el create (una fila nueva siempre nace activa); solo se usa para reactivar.
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
