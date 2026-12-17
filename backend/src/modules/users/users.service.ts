import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import type { SessionUser } from '@/modules/auth/auth.service';
import { PrismaService } from '@/prisma/prisma.service';
import type { UpdateLocationDto } from './users.dto';

const LOCATION_SELECT = { areaId: true, locationOptIn: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly db: PrismaService) {}

  async tradeStats(userId: string) {
    if (!isUUID(userId)) throw new UnauthorizedException('Sign in again');
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        _count: {
          select: {
            sentRequests: { where: { requesterNoShow: true } },
            receivedRequests: { where: { ownerNoShow: true } },
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException('Sign in again');
    return {
      userId: user.id,
      noShowCount: user._count.sentRequests + user._count.receivedRequests,
    };
  }

  async updateDisplayName(userId: string, displayName: string): Promise<SessionUser> {
    if (!isUUID(userId)) throw new UnauthorizedException('Sign in again');
    try {
      return await this.db.user.update({
        where: { id: userId },
        data: { displayName },
        select: { id: true, email: true, displayName: true, avatarUrl: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new UnauthorizedException('Sign in again');
      }
      throw error;
    }
  }

  async getLocation(userId: string) {
    const user = await this.db.user.findUnique({ where: { id: userId }, select: LOCATION_SELECT });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async updateLocation(userId: string, dto: UpdateLocationDto) {
    const current = await this.getLocation(userId);

    const areaId = dto.areaId === undefined ? current.areaId : dto.areaId;
    const locationOptIn = dto.locationOptIn ?? current.locationOptIn;

    // Matching needs both, so never store an opt-in without an area.
    if (locationOptIn && !areaId) {
      throw new BadRequestException('Choose an area before turning on location sharing.');
    }

    if (dto.areaId) {
      const exists = await this.db.area.findUnique({
        where: { id: dto.areaId },
        select: { id: true },
      });
      if (!exists) throw new BadRequestException('That area does not exist.');
    }

    return this.db.user.update({
      where: { id: userId },
      data: { areaId, locationOptIn },
      select: LOCATION_SELECT,
    });
  }
}
