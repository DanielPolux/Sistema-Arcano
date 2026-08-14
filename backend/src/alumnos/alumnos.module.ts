import { Module } from '@nestjs/common';
import { AlumnosService } from './alumnos.service';
import { AlumnosController } from './alumnos.controller';

@Module({
  providers: [AlumnosService],
  controllers: [AlumnosController],
  exports: [AlumnosService],
})
export class AlumnosModule {}
