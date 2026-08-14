import { Module } from '@nestjs/common';
import { AcademiasService } from './academias.service';
import { AcademiasController } from './academias.controller';

@Module({
  providers: [AcademiasService],
  controllers: [AcademiasController],
  exports: [AcademiasService],
})
export class AcademiasModule {}
