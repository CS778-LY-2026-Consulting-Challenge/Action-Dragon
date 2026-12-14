import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import type { AreaQuery } from './areas.dto';

// Area centres are public, so these fields are safe to return.
// `city` is included because area names are only unique within a city.
const AREA_SELECT = { id: true, name: true, city: true, latitude: true, longitude: true } as const;

@Injectable()
export class AreasService {
  constructor(private readonly db: PrismaService) {}

  // Matches the search text against the area name or the city name.
  search({ q, limit }: AreaQuery) {
    return this.db.area.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { city: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      select: AREA_SELECT,
      orderBy: [{ city: 'asc' }, { name: 'asc' }],
      take: limit,
    });
  }

  async get(id: string) {
    const area = await this.db.area.findUnique({ where: { id }, select: AREA_SELECT });
    if (!area) throw new NotFoundException('Area not found.');
    return area;
  }
}
