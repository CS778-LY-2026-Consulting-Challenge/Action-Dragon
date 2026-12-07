import { ConflictException } from '@nestjs/common';
import { TradeStatus } from '@prisma/client';

/** Pending Confirmation (Huanyu): which trade states permit sending. */
export function checkSendStatus(status: TradeStatus) {
  if (status !== TradeStatus.ACCEPTED) {
    throw new ConflictException('Messages can only be sent for an accepted trade');
  }
}
