import { Module } from '@nestjs/common';
import { InstructoresService } from './instructores.service';
import { InstructoresController } from './instructores.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [InstructoresService],
  controllers: [InstructoresController],
  exports: [InstructoresService],
})
export class InstructoresModule {}
