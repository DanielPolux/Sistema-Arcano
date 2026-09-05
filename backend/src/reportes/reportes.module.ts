import { Module } from '@nestjs/common';
import { ReportesService } from './reportes.service';
import { ReportesController } from './reportes.controller';
import { GeneradorReportesService } from './generador-reportes.service';
import { GenerarReportesController } from './generar-reportes.controller';

@Module({
  providers: [ReportesService, GeneradorReportesService],
  controllers: [ReportesController, GenerarReportesController],
})
export class ReportesModule {}
