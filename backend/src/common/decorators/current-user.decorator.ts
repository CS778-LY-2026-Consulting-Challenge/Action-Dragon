import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * CurrentUser Decorator
 *
 * Extracts the authenticated user from the request.
 *
 * Requires:
 * - JwtAuthGuard
 * - JwtStrategy (which attaches user to request)
 *
 * Usage:
 *   @Get('me')
 *   getMe(@CurrentUser() user) {
 *     return user;
 *   }
 *
 * Optional:
 *   @CurrentUser('email') → returns only email
 */
export const CurrentUser = createParamDecorator(
  (data: string | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    const result = data ? user?.[data] : user;
    // Support selecting specific field (optional advanced usage)
    return result;
  },
);
