import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AcademiasModule } from './academias/academias.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { AlumnosModule } from './alumnos/alumnos.module';
import { InstructoresModule } from './instructores/instructores.module';
import { VehiculosModule } from './vehiculos/vehiculos.module';
import { HorariosModule } from './horarios/horarios.module';
import { ReportesModule } from './reportes/reportes.module';
import { PlanesModule } from './planes/planes.module';
import { InscripcionesModule } from './inscripciones/inscripciones.module';
import { EvaluacionesModule } from './evaluaciones/evaluaciones.module';
import { CatalogosModule } from './catalogos/catalogos.module';
import { PagosModule } from './pagos/pagos.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    AcademiasModule,
    UsuariosModule,
    AlumnosModule,
    InstructoresModule,
    VehiculosModule,
    HorariosModule,
    ReportesModule,
    PlanesModule,
    InscripcionesModule,
    EvaluacionesModule,
    CatalogosModule,
    PagosModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
