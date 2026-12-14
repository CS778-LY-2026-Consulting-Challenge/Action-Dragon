import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import type { AreaQuery } from './areas.dto';

// Area centres are public, so these four fields are safe to return.
const AREA_SELECT = { id: true, name: true, latitude: true, longitude: true } as const;

@Injectable()
export class AreasService {
  constructor(private readonly db: PrismaService) {}

  search({ q, limit }: AreaQuery) {
    return this.db.area.findMany({
      where: q ? { name: { contains: q, mode: 'insensitive' } } : undefined,
      select: AREA_SELECT,
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  async get(id: string) {
    const area = await this.db.area.findUnique({ where: { id }, select: AREA_SELECT });
    if (!area) throw new NotFoundException('Area not found.');
    return area;
  }
}
