import { SetMetadata } from '@nestjs/common';
import { AUTH_KEY } from '@/common/constants/auth.constants';

/**
 * Marks a route as requiring authentication (JWT)
 */
export const Auth = () => SetMetadata(AUTH_KEY, true);
