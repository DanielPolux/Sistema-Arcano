import { Module } from '@nestjs/common';
import { AcademiasService } from './academias.service';
import { AcademiasController } from './academias.controller';
import { CatalogosModule } from '../catalogos/catalogos.module';

@Module({
  imports: [CatalogosModule],
  providers: [AcademiasService],
  controllers: [AcademiasController],
  exports: [AcademiasService],
})
export class AcademiasModule {}
