import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Serialize a block change with new requests and messages involving the same two players.
export async function lockPlayerPair(tx: Prisma.TransactionClient, a: string, b: string) {
  const pair = [a, b].sort().join('/');
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pair}, 0))`;
}

export async function playerSafety(db: Prisma.TransactionClient, viewer: string, partner: string) {
  const blocks = await db.playerBlock.findMany({
    where: {
      OR: [
        { blockerId: viewer, blockedId: partner },
        { blockerId: partner, blockedId: viewer },
      ],
    },
    select: { blockerId: true },
  });
  return {
    blockedByYou: blocks.some((row) => row.blockerId === viewer),
    contactBlocked: blocks.length > 0,
  };
}

export async function requirePlayerContact(
  tx: Prisma.TransactionClient,
  viewer: string,
  partner: string,
) {
  await lockPlayerPair(tx, viewer, partner);
  if ((await playerSafety(tx, viewer, partner)).contactBlocked)
    throw new ConflictException('Contact between these players is unavailable.');
}
