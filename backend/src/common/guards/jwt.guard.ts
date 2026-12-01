import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';

import { AUTH_KEY, PUBLIC_KEY } from '@/common/constants/auth.constants';

/**
 * JWT authentication guard, registered globally in app.module.ts.
 *
 * Routes are open by default. Add @Auth() to a controller or a single
 * handler to require a valid token; @Public() opts a handler back out.
 *
 *   @Auth()
 *   @Controller('items')
 *   export class ItemsController {
 *     @Get()
 *     findAll(@CurrentUser('userId') userId: string) { ... }
 *   }
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isAuthRequired = this.reflector.getAllAndOverride<boolean>(AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isAuthRequired && !isPublic) {
      return super.canActivate(context);
    }

    return true;
  }

  handleRequest(err: Error | null | undefined, user: any) {
    if (err) {
      throw err;
    }

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    return user;
  }
}
