import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { databaseUserId } from '@/common/database-user';

export function expectedViewer(subject: string, expected?: string) {
  const id = databaseUserId(subject).toLowerCase();
  if (!expected || !isUUID(expected)) throw new BadRequestException('Expected user required');
  if (id !== expected.toLowerCase()) throw new ConflictException('Account changed');
  return id;
}

export async function requireViewer(tx: Prisma.TransactionClient, id: string) {
  if (!(await tx.user.findUnique({ where: { id }, select: { id: true } })))
    throw new UnauthorizedException('Account not found');
}
