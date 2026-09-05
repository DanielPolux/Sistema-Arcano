import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { JwtPayload } from '../../common/jwt-payload.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { Rol } from '@prisma/client';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET')!,
    });
  }

  // Lo que retornamos aquí es lo que Nest coloca en request.user
  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      include: { instructor: true },
    });
    if (
      !usuario?.activo ||
      (usuario.rol === Rol.INSTRUCTOR &&
        (!usuario.instructor?.activo ||
          usuario.instructor.academiaId !== usuario.academiaId))
    ) {
      throw new UnauthorizedException('El acceso ha sido revocado');
    }
    return {
      sub: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      rol: usuario.rol,
      academiaId: usuario.academiaId,
    };
  }
}
