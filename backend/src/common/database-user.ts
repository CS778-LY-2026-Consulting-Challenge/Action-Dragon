import { UnauthorizedException } from '@nestjs/common';
import { isUUID } from 'class-validator';

export function databaseUserId(subject: string): string {
  if (!isUUID(subject)) throw new UnauthorizedException('Database account required');
  return subject;
}
