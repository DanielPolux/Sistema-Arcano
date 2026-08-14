import { Module } from '@nestjs/common';
import { InstructoresService } from './instructores.service';
import { InstructoresController } from './instructores.controller';

@Module({
  providers: [InstructoresService],
  controllers: [InstructoresController],
  exports: [InstructoresService],
})
export class InstructoresModule {}
