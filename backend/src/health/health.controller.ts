import { Controller, Get } from '@nestjs/common';

/**
 * GET /api/health
 *
 * Used by the deployment workflow to check the API came up.
 */
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok' };
  }
}
