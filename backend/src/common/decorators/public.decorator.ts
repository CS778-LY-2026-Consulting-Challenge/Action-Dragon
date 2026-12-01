import { SetMetadata } from '@nestjs/common';
import { PUBLIC_KEY } from '@/common/constants/auth.constants';

/**
 * Marks a route as public (no JWT required)
 */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
