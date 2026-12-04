import { Module } from '@nestjs/common';
import { ProgramacionController } from './programacion.controller';
import { ProgramacionService } from './programacion.service';
import { ReportesService } from './reportes.service';
import { ReportesController } from './reportes.controller';
import { GeneradorReportesService } from './generador-reportes.service';
import { GenerarReportesController } from './generar-reportes.controller';

@Module({
  providers: [ReportesService, GeneradorReportesService, ProgramacionService],
  controllers: [
    ReportesController,
    GenerarReportesController,
    ProgramacionController,
  ],
})
export class ReportesModule {}
