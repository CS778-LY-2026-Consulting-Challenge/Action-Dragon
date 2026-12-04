import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

//TODO (auth): login returns userId "user-a", not a UUID, so it cannot match
const DEMO_USERS_ID = 'ad000001-0000-4000-8000-000000000010';

@Injectable()
export class ItemsService {
  constructor(private readonly db: PrismaService) {}

  async list() {
    const items = await this.db.item.findMany({
      where: {
        archivedAt: null,
        collection: { userId: DEMO_USERS_ID, archivedAt: null },
      },
      include: { card: true },
      orderBy: { createdAt: 'desc' },
    });
    return { items, nextCursor: null };
  }
}
