import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';

class VenueQuery {
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @IsOptional()
  @IsUUID()
  cursor?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}

@Controller('venues')
export class VenuesController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async list(@Query() { areaId, cursor, limit }: VenueQuery) {
    const rows = await this.db.venue.findMany({
      where: { isActive: true, areaId, id: cursor ? { gt: cursor } : undefined },
      select: { id: true, areaId: true, name: true, address: true },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[limit - 1].id : null };
  }
}
