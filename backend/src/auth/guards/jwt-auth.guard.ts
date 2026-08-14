import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Valida el Bearer token JWT en cada request protegida. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
