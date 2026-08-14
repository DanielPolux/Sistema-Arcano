import { Module } from '@nestjs/common';
import { CategoriasLicenciaService } from './categorias-licencia.service';
import { CategoriasLicenciaController } from './categorias-licencia.controller';
import { FormasPagoService } from './formas-pago.service';
import { FormasPagoController } from './formas-pago.controller';

@Module({
  providers: [CategoriasLicenciaService, FormasPagoService],
  controllers: [CategoriasLicenciaController, FormasPagoController],
  exports: [CategoriasLicenciaService, FormasPagoService],
})
export class CatalogosModule {}
